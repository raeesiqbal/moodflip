"""Back up the MoodFlip PostgreSQL schemas to a private Cloudflare R2 bucket.

Runs only on GitHub Actions. The database URL and R2 credentials stay in environment
variables, and no secret or connection string is written to logs or the repository.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path


BUCKET = "moodflip-db-backups"
POSTGRES_IMAGE = "postgres:17"
REQUIRED_TABLES = (
    ("public", "profiles"),
    ("public", "checkins"),
    ("public", "purchases"),
    ("public", "reports"),
    ("public", "payment_webhook_events"),
    ("auth", "users"),
    ("storage", "objects"),
)


class BackupError(Exception):
    """A backup stage failed without exposing its credential-bearing command."""


def required_environment(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise BackupError(f"Missing GitHub Actions secret: {name}")
    return value


def validate_configuration() -> None:
    db_url = required_environment("SUPABASE_DB_URL")
    required_environment("R2_ACCESS_KEY_ID")
    required_environment("R2_SECRET_ACCESS_KEY")
    r2_endpoint = required_environment("R2_ENDPOINT_URL")

    try:
        db = urllib.parse.urlsplit(db_url)
        query = urllib.parse.parse_qs(db.query, keep_blank_values=True)
        valid_db = (
            db.scheme in ("postgres", "postgresql")
            and db.hostname is not None
            and db.hostname.endswith(".pooler.supabase.com")
            and db.port == 5432  # Session pooler, not the transaction pooler.
            and db.username is not None
            and db.username.startswith("postgres.")
            and bool(db.password)
            and db.netloc.count("@") == 1
            and db.path == "/postgres"
            and not db.fragment
            and not re.search(r"%(?![0-9a-fA-F]{2})", db_url)
            and all(value in ("require", "verify-ca", "verify-full")
                    for value in query.get("sslmode", []))
        )
        endpoint = urllib.parse.urlsplit(r2_endpoint)
        valid_endpoint = (
            endpoint.scheme == "https"
            and endpoint.hostname is not None
            and endpoint.hostname.endswith(".r2.cloudflarestorage.com")
            and not endpoint.username
            and not endpoint.password
            and endpoint.path in ("", "/")
            and not endpoint.query
            and not endpoint.fragment
        )
    except ValueError as error:
        raise BackupError("Invalid database or R2 endpoint URL format") from error

    if not valid_db:
        raise BackupError(
            "SUPABASE_DB_URL must be a password-bearing Supabase Session pooler "
            "URI on port 5432 with SSL required"
        )
    if not valid_endpoint:
        raise BackupError("R2_ENDPOINT_URL must be the HTTPS R2 S3 API endpoint")


def run_stage(stage: str, args: list[str], *, env: dict[str, str]) -> str:
    # Never log args or raw stderr: they may include provider connection details.
    try:
        result = subprocess.run(args, env=env, text=True, capture_output=True, check=False)
    except OSError as error:
        raise BackupError(f"{stage} could not start; check that its command is available on the runner") from error
    if result.returncode:
        hint = safe_failure_hint(stage, result.stderr, result.returncode)
        raise BackupError(f"{stage} failed (exit code {result.returncode}; {hint})")
    return result.stdout.strip()


def safe_failure_hint(stage: str, stderr: str, exit_code: int | None = None) -> str:
    """Classify provider errors without copying hostnames, URLs, or secrets to logs."""
    message = stderr.casefold()
    if exit_code == 125 and stage.startswith("PostgreSQL"):
        return "PostgreSQL client container could not start"
    if stage.startswith("R2"):
        if "accessdenied" in message or "forbidden" in message:
            return "R2 denied access; check the bucket-scoped token permissions"
        if "invalidaccesskeyid" in message or "signaturedoesnotmatch" in message:
            return "R2 rejected the access key or signature"
        if "nosuchbucket" in message:
            return "R2 backup bucket was not found"
        if "could not connect to the endpoint url" in message or "connection timed out" in message:
            return "R2 endpoint could not be reached"
        return "check the R2 endpoint, credentials, bucket permissions, and service availability"
    if "password authentication failed" in message or "sasl authentication failed" in message:
        return "database rejected the password or pooler username"
    if "tenant or user not found" in message or "user not found" in message:
        return "Session pooler user or project reference was not recognized"
    if "could not translate host name" in message or "name or service not known" in message:
        return "Session pooler hostname could not be resolved"
    if "connection timed out" in message or "timeout expired" in message or "network is unreachable" in message:
        return "Session pooler could not be reached; check network restrictions"
    if "no pg_hba.conf entry" in message:
        return "database connection was denied; check network restrictions and SSL settings"
    if "connection refused" in message:
        return "Session pooler refused the connection"
    if "invalid uri" in message or "invalid connection option" in message:
        return "database connection URI is malformed"
    if "permission denied" in message:
        return "database role lacks permission for this operation"
    if "cannot connect to the docker daemon" in message or "pull access denied" in message:
        return "container runtime or image is unavailable"
    if stage == "PostgreSQL version check":
        return "check the Session pooler URL, encoded password, and Supabase network restrictions"
    return "check credentials, permissions, and service availability"


def postgres_command(script: str, backup_dir: Path) -> list[str]:
    return [
        "docker", "run", "--rm", "--user", f"{os.getuid()}:{os.getgid()}",
        "--mount", f"type=bind,source={backup_dir},target=/backup",
        "--env", "SUPABASE_DB_URL", "--env", "PGSSLMODE",
        "--env", "BACKUP_FILENAME", POSTGRES_IMAGE,
        "sh", "-c", script,
    ]


def aws_command(*args: str) -> list[str]:
    # Ubuntu GitHub-hosted runners include AWS CLI v2. Keep R2 uploads out of a
    # second Docker image; Docker exit 125 otherwise masks the actual R2 error.
    return ["aws", "--no-cli-pager", "--endpoint-url", required_environment("R2_ENDPOINT_URL"), *args]


def verify_archive_listing(listing: str) -> None:
    if not listing.strip():
        raise BackupError("pg_restore could not read the custom archive listing")
    for schema, table in REQUIRED_TABLES:
        pattern = rf"(?m)^\d+;\s+\d+\s+\d+\s+TABLE DATA\s+{re.escape(schema)}\s+{re.escape(table)}\s+"
        if not re.search(pattern, listing):
            raise BackupError(f"Archive is missing required table data: {schema}.{table}")
    for object_type, schema in (("POLICY", "public"), ("FUNCTION", "public"), ("TRIGGER", "auth")):
        if not re.search(rf"(?m)^\d+;\s+\d+\s+\d+\s+{object_type}\s+{schema}\s+", listing):
            raise BackupError(f"Archive is missing expected {schema} {object_type.lower()} definitions")


def send_optional_healthcheck(url: str) -> None:
    if not url:
        print("Backup healthcheck is not configured; skipping notification.")
        return
    try:
        request = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(request, timeout=15) as response:
            if not 200 <= response.status < 300:
                raise BackupError("Monitoring service returned a non-success status")
        print("Backup healthcheck notified successfully.")
    except (BackupError, ValueError, urllib.error.URLError, TimeoutError):
        # The backup has already succeeded. Monitoring is optional and separate.
        print("::warning::Backup uploaded and verified, but monitoring notification failed.")


def main() -> None:
    validate_configuration()
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    filename = f"moodflip-{stamp}.dump"
    object_key = f"database/{now:%Y/%m/%d}/{filename}"
    command_env = os.environ.copy()
    command_env.update({
        "PGSSLMODE": "require",
        "AWS_ACCESS_KEY_ID": required_environment("R2_ACCESS_KEY_ID"),
        "AWS_SECRET_ACCESS_KEY": required_environment("R2_SECRET_ACCESS_KEY"),
        "AWS_DEFAULT_REGION": "auto",
        "AWS_EC2_METADATA_DISABLED": "true",
        "BACKUP_FILENAME": filename,
        "OBJECT_KEY": object_key,
    })

    with tempfile.TemporaryDirectory(prefix="moodflip-db-backup-", dir=os.environ.get("RUNNER_TEMP")) as temp:
        backup_dir = Path(temp)
        dump_path = backup_dir / filename

        version = run_stage(
            "PostgreSQL version check",
            postgres_command('psql "$SUPABASE_DB_URL" --no-psqlrc --tuples-only --no-align --command="SHOW server_version_num"', backup_dir),
            env=command_env,
        )
        if not version.isdigit() or int(version) // 10000 != 17:
            raise BackupError("Supabase PostgreSQL major version is no longer 17; update the pg_dump image")

        run_stage(
            "PostgreSQL export (public, auth, storage)",
            postgres_command(
                'pg_dump --dbname="$SUPABASE_DB_URL" --format=custom --compress=6 '
                '--no-owner --no-acl --schema=public --schema=auth --schema=storage '
                '--file="/backup/$BACKUP_FILENAME"',
                backup_dir,
            ),
            env=command_env,
        )
        if not dump_path.is_file() or dump_path.stat().st_size == 0:
            raise BackupError("PostgreSQL export produced no archive")
        dump_path.chmod(0o600)
        local_size = dump_path.stat().st_size

        listing = run_stage(
            "pg_restore archive inspection",
            postgres_command('pg_restore --list "/backup/$BACKUP_FILENAME"', backup_dir),
            env=command_env,
        )
        verify_archive_listing(listing)
        print(f"PostgreSQL archive validated: {local_size} bytes; application and managed schema entries present.", flush=True)

        run_stage(
            "R2 upload",
            aws_command("s3", "cp", str(dump_path), f"s3://{BUCKET}/{object_key}",
                        "--only-show-errors", "--no-progress"),
            env=command_env,
        )
        remote_size_text = run_stage(
            "R2 object verification",
            aws_command("s3api", "head-object", "--bucket", BUCKET, "--key", object_key,
                        "--query", "ContentLength", "--output", "text"),
            env=command_env,
        )
        if not remote_size_text.isdigit() or int(remote_size_text) != local_size:
            raise BackupError("R2 object size does not match the local archive")

        print(f"Backup uploaded and verified: {BUCKET}/{object_key} ({local_size} bytes).")

    send_optional_healthcheck(os.environ.get("BACKUP_HEALTHCHECK_URL", "").strip())


if __name__ == "__main__":
    try:
        main()
    except BackupError as error:
        print(f"::error::{error}", file=sys.stderr)
        sys.exit(1)
