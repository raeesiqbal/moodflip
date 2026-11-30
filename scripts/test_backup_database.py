"""Offline checks for the backup gates; no database or R2 access is used."""

import contextlib
import io
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import backup_database as backup


VALID_ENV = {
    "SUPABASE_DB_URL": "postgresql://postgres.project:encoded%40password@aws-0-test.pooler.supabase.com:5432/postgres",
    "R2_ACCESS_KEY_ID": "test-key",
    "R2_SECRET_ACCESS_KEY": "test-secret",
    "R2_ENDPOINT_URL": "https://account.r2.cloudflarestorage.com",
}


class BackupChecks(unittest.TestCase):
    @staticmethod
    def archive_listing() -> str:
        lines = [f"1; 0 0 TABLE DATA {schema} {table} postgres" for schema, table in backup.REQUIRED_TABLES]
        lines += [
            "2; 0 0 POLICY public profiles users_can_view postgres",
            "3; 0 0 FUNCTION public save_mood_lift_atomic postgres",
            "4; 0 0 TRIGGER auth users moodflip_auth_user_created postgres",
        ]
        return "\n".join(lines)

    def test_accepts_session_pooler_and_rejects_transaction_pooler_or_disabled_ssl(self):
        with mock.patch.dict(os.environ, VALID_ENV, clear=True):
            backup.validate_configuration()
            os.environ["SUPABASE_DB_URL"] = VALID_ENV["SUPABASE_DB_URL"].replace(":5432/", ":6543/")
            with self.assertRaises(backup.BackupError):
                backup.validate_configuration()
            os.environ["SUPABASE_DB_URL"] = VALID_ENV["SUPABASE_DB_URL"] + "?sslmode=disable"
            with self.assertRaises(backup.BackupError):
                backup.validate_configuration()
            os.environ["SUPABASE_DB_URL"] = VALID_ENV["SUPABASE_DB_URL"].replace("%40", "@")
            with self.assertRaises(backup.BackupError):
                backup.validate_configuration()

    def test_archive_gate_requires_all_application_and_auth_data(self):
        lines = self.archive_listing().splitlines()
        backup.verify_archive_listing("\n".join(lines))
        with self.assertRaisesRegex(backup.BackupError, "auth.users"):
            backup.verify_archive_listing("\n".join(line for line in lines if "auth users" not in line))

    def test_failed_export_never_reaches_upload_and_cleans_temp_directory(self):
        with tempfile.TemporaryDirectory() as runner_temp:
            with mock.patch.dict(os.environ, {**VALID_ENV, "RUNNER_TEMP": runner_temp}, clear=True), \
                    mock.patch.object(backup, "postgres_command", return_value=["postgres"]), \
                    mock.patch.object(backup, "aws_command") as aws_command, \
                    mock.patch.object(backup, "run_stage", side_effect=["170011", backup.BackupError("export failed")]):
                with self.assertRaisesRegex(backup.BackupError, "export failed"):
                    backup.main()
                aws_command.assert_not_called()
            self.assertEqual(list(Path(runner_temp).iterdir()), [])

    def test_size_mismatch_fails_and_does_not_notify_monitoring(self):
        with tempfile.TemporaryDirectory() as runner_temp:
            backup_dir = None

            def postgres_command(_script, directory):
                nonlocal backup_dir
                backup_dir = directory
                return ["postgres"]

            def run_stage(stage, _args, *, env):
                if stage == "PostgreSQL version check":
                    return "170011"
                if stage == "PostgreSQL export (public, auth, storage)":
                    (backup_dir / env["BACKUP_FILENAME"]).write_bytes(b"PGDMP-test")
                    return ""
                if stage == "pg_restore archive inspection":
                    return self.archive_listing()
                if stage == "R2 upload":
                    return ""
                if stage == "R2 object verification":
                    return "1"  # Local file is larger.
                self.fail(f"Unexpected stage: {stage}")

            with mock.patch.dict(os.environ, {
                    **VALID_ENV, "RUNNER_TEMP": runner_temp,
                    "BACKUP_HEALTHCHECK_URL": "https://monitor.example/secret-token",
                }, clear=True), \
                    mock.patch.object(backup, "postgres_command", side_effect=postgres_command), \
                    mock.patch.object(backup, "aws_command", return_value=["aws"]), \
                    mock.patch.object(backup, "run_stage", side_effect=run_stage), \
                    mock.patch.object(backup, "send_optional_healthcheck") as healthcheck:
                with contextlib.redirect_stdout(io.StringIO()):
                    with self.assertRaisesRegex(backup.BackupError, "size does not match"):
                        backup.main()
                healthcheck.assert_not_called()
            self.assertEqual(list(Path(runner_temp).iterdir()), [])

    def test_optional_monitoring_skips_or_warns_without_leaking_url(self):
        output = io.StringIO()
        with mock.patch.object(backup.urllib.request, "urlopen") as urlopen, contextlib.redirect_stdout(output):
            backup.send_optional_healthcheck("")
            urlopen.assert_not_called()
        self.assertIn("skipping", output.getvalue())

        output = io.StringIO()
        with mock.patch.object(backup.urllib.request, "urlopen", side_effect=backup.urllib.error.URLError("unavailable")), \
                contextlib.redirect_stdout(output):
            backup.send_optional_healthcheck("https://monitor.example/secret-token")
        self.assertIn("::warning::", output.getvalue())
        self.assertNotIn("secret-token", output.getvalue())

    def test_stage_failure_does_not_print_command_or_stderr(self):
        result = subprocess.CompletedProcess(
            ["secret-command"], 2, "",
            'psql: connection to "private-host" failed: FATAL: password authentication failed for user "private-user"',
        )
        with mock.patch.object(backup.subprocess, "run", return_value=result):
            with self.assertRaises(backup.BackupError) as caught:
                backup.run_stage("PostgreSQL version check", ["secret-command"], env={})
        self.assertNotIn("secret", str(caught.exception))
        self.assertNotIn("private-host", str(caught.exception))
        self.assertNotIn("private-user", str(caught.exception))
        self.assertIn("database rejected the password", str(caught.exception))

    def test_unknown_connection_error_uses_safe_generic_hint(self):
        hint = backup.safe_failure_hint("PostgreSQL version check", "sensitive unknown error from secret host")
        self.assertIn("Session pooler URL", hint)
        self.assertNotIn("secret", hint)

    def test_r2_commands_use_runner_aws_cli_and_keep_credentials_out_of_arguments(self):
        with mock.patch.dict(os.environ, VALID_ENV, clear=True):
            upload = backup.aws_command("s3", "cp", "/tmp/report.dump", "s3://moodflip-db-backups/test.dump")
            verify = backup.aws_command("s3api", "head-object", "--bucket", backup.BUCKET)
        self.assertEqual(upload[0], "aws")
        self.assertIn("s3", upload)
        self.assertIn("head-object", verify)
        self.assertNotIn(VALID_ENV["R2_ACCESS_KEY_ID"], " ".join(upload + verify))
        self.assertNotIn(VALID_ENV["R2_SECRET_ACCESS_KEY"], " ".join(upload + verify))

    def test_r2_error_classification_does_not_reveal_provider_output(self):
        result = subprocess.CompletedProcess(["aws"], 255, "", "AccessDenied at https://private-endpoint")
        with mock.patch.object(backup.subprocess, "run", return_value=result):
            with self.assertRaises(backup.BackupError) as caught:
                backup.run_stage("R2 upload", ["aws"], env={})
        self.assertIn("bucket-scoped token permissions", str(caught.exception))
        self.assertNotIn("private-endpoint", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
