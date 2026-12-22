# Operating Relay

## Private staging

Use a separate GitHub App, database and web service. Never copy customer data or classroom credentials. Start Node 24 with `npm ci --include=dev && npm run build` and `node server/staging.js`. Set `MODE=staging`, `NODE_ENV=production`, `RELAY_OWNER_ID` (numeric GitHub user ID), `DATABASE_URL` (use `sslmode=verify-full`), and an independent random 32-byte `RELAY_MASTER_KEY` encoded as 64 hex characters. Keep secrets in the service's protected environment. The key decrypts the saved GitHub App registration and must survive redeployments. Use one trusted proxy and set `ORIGIN` to the exact HTTPS origin unless Render supplies it. Disable auto-deploy. The staging server rejects model and payment configuration.

Visit `/setup`, register a private [GitHub App](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) as the configured owner and install it only on an isolated test repository. Sign in and select local checks. Verify reservation, rejection, review, release, retry, removal and reinstallation. Only the owner can sign in here. Use a separately approved multi-user environment for team acceptance tests. [Render free instances](https://render.com/docs/free) can sleep and share a monthly pool of hours. A sleeping service can delay webhooks. Do not rely on it for production enforcement.

## Production signals

Run `server/index.js` in live mode with the settings in the README. Remote [PostgreSQL connections](https://node-postgres.com/features/ssl) require `sslmode=verify-full`. Keep the previous release and its compatible settings available before rollout. Start with a single canary instance.

- Use `GET /livez` for process liveness. Use `GET /readyz` or `/healthz` for database readiness. A failed or slow database check returns 503. Staging exposes liveness before registration and the full checks after setup.
- For metrics, set a dedicated random base64url `METRICS_TOKEN` of 32 to 256 characters and send it as a bearer token over HTTPS to `GET /metrics`. Missing or invalid authorization returns 404. Keep the endpoint private. Request and server-error counters are per instance. Queue and subscription gauges cover the database and should be aggregated with max across replicas.
- Investigate if `relay_oldest_due_seconds` exceeds 300 for five minutes, if abandoned jobs persist, if retries rise or if `relay_stale_subscriptions` is positive. Check database connectivity, GitHub deliveries, check permissions, provider status and quotas. Match the response's X-Request-Id to failed request logs. Never include tokens, headers or code in tickets.
- During shutdown the live service stops accepting work and waits for current handlers before closing PostgreSQL. Allow at least 30 seconds. The process exits after 25 seconds if necessary. A new worker can reclaim an unfinished job after its 150-second claim expires.

## Restore and rollback

1. Before an upgrade, take a managed snapshot or a [custom format backup](https://www.postgresql.org/docs/current/app-pgdump.html) using `pg_dump -Fc -f relay.dump` with a protected database profile. Encrypt backups, restrict access, store them away from the service and record the commit and time. Keep registration encryption keys separately.
2. Restore to an empty isolated database using `pg_restore --exit-on-error --no-owner --no-privileges --dbname=relay_restore relay.dump`. Keep external traffic disabled. Verify counts, the latest job revisions, policies and tenant boundaries. CI repeats a disposable restore using synthetic work. Record restore time and data loss in an actual recovery exercise.
3. If rollout fails, stop the new workers, revert the build and check readiness on the prior release. Use the existing database only if the schema remains compatible. A database rollback can discard newer changes. Reconcile post-backup writes and obtain approval before a cutover.
4. Before reopening restored data, invalidate sessions, reconcile agent revocations, removed installations, subscriptions and usage with current records. Recheck open changes and missed webhook deliveries. Confirm recovery on a test repository before enabling enforcement. Configure off-site backup schedules, retention and alert destinations before onboarding paying teams.
