# MoodFlip database backups

The [GitHub Actions workflow](../.github/workflows/database-backup.yml) runs at **02:17 UTC every day** (**07:17 Pakistan time**), matching the Healthchecks.io schedule, and can also be started with **Actions → Supabase database backup → Run workflow** on the default branch. It runs on a GitHub-hosted runner, independently of MoodFlip's website and Cloudflare Worker. Runs do not overlap. It does not delete or age out existing R2 objects.

## GitHub Actions secrets

Add these under **Repository Settings → Secrets and variables → Actions → New repository secret**. Do not put them in `.env`, Worker runtime variables, `NEXT_PUBLIC_` variables, or source control.

| Secret | Value |
| --- | --- |
| `SUPABASE_DB_URL` | **Session pooler** URI from the Supabase project **Connect** panel, using the database password. It should resemble `postgresql://postgres.<project-ref>:<encoded-password>@<region>.pooler.supabase.com:5432/postgres`. Do not use the transaction pooler on port 6543. |
| `R2_ACCESS_KEY_ID` | Access Key ID for the Cloudflare R2 S3 API token. |
| `R2_SECRET_ACCESS_KEY` | Matching R2 Secret Access Key. |
| `R2_ENDPOINT_URL` | R2 **S3 API endpoint** from Cloudflare, for example `https://<account-id>.r2.cloudflarestorage.com`; use the jurisdiction-specific endpoint if the bucket requires one. This is not a public bucket URL. |
| `BACKUP_HEALTHCHECK_URL` | Optional HTTPS monitoring ping URL. Leave the secret absent until a monitoring service is ready. |

Percent-encode reserved characters in the database password before placing it in the URI (for example, `@` becomes `%40`, `/` becomes `%2F`, `%` becomes `%25`). The workflow validates the Session pooler hostname and port, rejects an explicit weak `sslmode`, and sets `PGSSLMODE=require` for the PostgreSQL client. The repository's Supabase configuration specifies PostgreSQL major version 17; the workflow checks the live server major version before using the PostgreSQL 17 client image.

The existing private bucket is **`moodflip-db-backups`**. Scope the R2 API token to this bucket with **Object Read & Write** permission: upload requires write and `HeadObject` verification requires read. Bucket administration, public access, and account-wide permissions are unnecessary. See [Cloudflare's R2 token guidance](https://developers.cloudflare.com/r2/api/tokens/).

## What a successful run means

The workflow dumps the `public`, `auth`, and `storage` PostgreSQL schemas into a UTC-named custom archive at `database/YYYY/MM/DD/moodflip-YYYYMMDDTHHMMSSZ.dump`. This includes the MoodFlip tables, Supabase Auth database records, Storage **metadata**, and schema definitions such as functions, triggers, and RLS policies where the Session pooler account can read them. The script requires archive entries for the application's five current tables, `auth.users`, `storage.objects`, public policies/functions, and the Auth user trigger. A permission failure or missing entry fails the job before upload; it never silently falls back to a smaller dump. The PostgreSQL 17 client runs in a container; the R2 upload and object check use the GitHub runner's AWS CLI v2.

Before upload, the script checks that the archive is nonempty and that `pg_restore --list` can read it. After upload, it checks the R2 object's existence and byte length with `HeadObject`. **These checks do not prove the archive can be fully restored.** A successful run prints the object key and size, not secrets. Local temporary files are removed on normal completion and on workflow failure. If the optional healthcheck is configured but fails, the job emits a separate warning after the backup has succeeded.

The dump intentionally selects only `public`, `auth`, and `storage`. It does **not** include other Supabase-managed schemas such as `realtime`, `extensions`, `graphql_public`, or `supabase_migrations` migration history. `--no-owner --no-acl` omits ownership and grants for portability, so permissions must be recreated from the project migrations and Supabase configuration. Supabase-managed `auth` and `storage` objects have special owners and may already exist in a new Supabase project; a blind full restore into such a project can conflict with them. The archive is a logical database backup, **not a complete Supabase project recovery image**. It does not contain Supabase Storage file bytes, R2 objects, deployment secrets, Auth provider settings, Edge Functions, or external-service configuration. See [Supabase's backup and restore guidance](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

## First run and recovery rehearsal

1. Add the four required GitHub secrets. Leave `BACKUP_HEALTHCHECK_URL` unset if monitoring is not ready.
2. On the repository's **Actions** tab, select **Supabase database backup**, choose **Run workflow** on the default branch, and open the run log. Confirm the archive check, R2 object key, matching byte count, and green job result.
3. Confirm the object is in the private `moodflip-db-backups` bucket under `database/YYYY/MM/DD/`. Do not enable public bucket access.
4. Rehearse recovery in a **disposable, non-production PostgreSQL 17 environment** with the required Supabase extensions and platform schemas. Never point a restore command at production.

If the first run stops at **PostgreSQL version check**, no dump or R2 upload occurred. The job now reports a safe error category without showing the connection string. Recheck the `SUPABASE_DB_URL` secret against the Supabase **Connect → Session pooler** URI, its `postgres.<project-ref>` user, the current database password with reserved characters percent-encoded, and any Supabase network restrictions. Replace the GitHub secret if needed; do not paste it into workflow logs or support messages.

With a local AWS CLI configured using R2 credentials, download and inspect a selected archive (replace the example object key):

```bash
export AWS_DEFAULT_REGION=auto
aws --endpoint-url "$R2_ENDPOINT_URL" s3 cp \
  's3://moodflip-db-backups/database/YYYY/MM/DD/moodflip-YYYYMMDDTHHMMSSZ.dump' \
  ./moodflip-restore-test.dump
pg_restore --list ./moodflip-restore-test.dump > archive-list.txt
```

Only after setting `ISOLATED_DB_URL` to an isolated test database, attempt a restore and inspect the resulting tables:

```bash
PGSSLMODE=require pg_restore --dbname="$ISOLATED_DB_URL" \
  --no-owner --no-acl --exit-on-error ./moodflip-restore-test.dump
PGSSLMODE=require psql "$ISOLATED_DB_URL" -c 'select count(*) from public.profiles;'
PGSSLMODE=require psql "$ISOLATED_DB_URL" -c 'select count(*) from auth.users;'
PGSSLMODE=require psql "$ISOLATED_DB_URL" -c 'select count(*) from public.purchases;'
```

The target must be empty or prepared to handle existing Supabase-managed schemas and data. A restore error is a **failed rehearsal**, not a success to ignore. For a fresh Supabase project, follow Supabase's migration guide to reconcile its pre-existing `auth`/`storage` objects, roles, extensions, and migration history, then verify row counts, foreign keys, sign-in, and application behavior in that test project. Keep the downloaded archive private and remove local copies after the rehearsal.

To enable monitoring later, create a healthcheck ping URL with your chosen service and add it as `BACKUP_HEALTHCHECK_URL`. The workflow calls it only after export, upload, and size verification. It does not assume any provider-specific failure URL.
