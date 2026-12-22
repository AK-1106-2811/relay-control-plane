# Operating Relay

## Private staging

Use a separate GitHub App, database and web service. Never copy customer data or classroom credentials. Start Node 24 with `npm ci --include=dev && npm run build` and `node server/staging.js`. Set `MODE=staging`, `NODE_ENV=production`, `RELAY_OWNER_ID` (numeric GitHub user ID), `DATABASE_URL` (use `sslmode=verify-full`), and an independent random 32-byte `RELAY_MASTER_KEY` encoded as 64 hex characters. Keep secrets in the service's protected environment. The key decrypts the saved GitHub App registration and must survive redeployments. Use one trusted proxy and set `ORIGIN` to the exact HTTPS origin unless Render supplies it. Disable auto-deploy. The staging server rejects model and payment configuration.

Visit `/setup`, register a private [GitHub App](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) as the configured owner and install it only on an isolated test repository. Sign in and select local checks. Verify reservation, rejection, review, release, retry, removal and reinstallation. Only the owner can sign in here. Use a separately approved multi-user environment for team acceptance tests. [Render free instances](https://render.com/docs/free) can sleep and share a monthly pool of hours. A sleeping service can delay webhooks. Do not rely on it for production enforcement.

## Sign-in checks

Use a test account on a trusted host. Check the GitHub App callback against the exact HTTPS origin and `/auth/callback`. Exclude OAuth query strings, cookies and authorization headers from proxy logs and error reports. Do not paste a callback URL into a ticket. A deployment switching to PKCE requires anyone halfway through sign-in to restart it.

1. Sign in with two separate browser profiles. Sign out of one. The second should still open the workspace. Sign in again and choose **Sign out everywhere**. Both profiles should return to sign-in on their next authenticated request. Confirm an unrelated account and an agent still work.
2. With a disposable user, revoke personal authorization in GitHub. Check delivery of `github_app_authorization` with action `revoked`. Confirm the user loses access on the next request and the installation remains connected. A failed delivery delays this protection. Check webhook failures and redeliver the event. Sessions expire after 15 minutes.
3. If the browser reports a dangerous site, stop sign-in and return to safety. Preserve the origin, path and time without query parameters. Check the deployed commit, service owner and redirect configuration. Review [Google Search Console security findings](https://support.google.com/webmasters/answer/9044101) for the verified property. Address any reported issues and follow Google's review process. Resume only after the warning clears. Passing application tests alone cannot establish browser safety.

## Upgrading agent keys

The schema adds a nullable expiry and a key version. Existing keys start at version one with no deadline. Upgrade all API servers and workers before creating temporary keys. Older processes ignore deadlines. Before rolling back to an older version, stop agent traffic and revoke temporary agents with the current version. Check the active agent list before reopening access.

Test with a disposable agent. Reserve files, replace the key and confirm the old key receives HTTP 401. Confirm the new key sees the same branch and that the deadline did not move later. Check the agent's last contact after restarting its adapter. An expired key must receive HTTP 401 even if the cleanup task has not run yet. For a suspected compromise, revoke the agent and review its recent reservations, open branches and GitHub access.

Restoring an old backup can restore a previously replaced key. Keep agent traffic closed until you reconcile replacements, revocations and repository removals since the backup. Replace any keys whose history you cannot verify. See [the agent guide](AGENTS-GUIDE.md#temporary-agents-and-key-replacement).

## Upgrading team reviews

Back up the database and deploy the same revision to all workers before enabling independent review. Run **Recheck all** for each connected project. Earlier versions recorded a reviewer's login without a GitHub account ID. Relay requests another review for those ordinary branches and forks, even if their commits have not changed. Confirm a different reviewer can submit a new decision. Existing reserved work keeps its previous review policy unless an administrator opts in.

Before rolling back to a version without independent review or change requests, pause merges in GitHub. Older workers do not enforce these policies. Verify the intended reviewer requirements in GitHub and check every pending request before resuming merges.

## Production signals

Run `server/index.js` in live mode with the settings in the README. Remote [PostgreSQL connections](https://node-postgres.com/features/ssl) require `sslmode=verify-full`. Keep the previous release and its compatible settings available before rollout. Start with a single canary instance.

- Use `GET /livez` for process liveness. Use `GET /readyz` or `/healthz` for database readiness. A failed or slow database check returns 503. Staging exposes liveness before registration and the full checks after setup.
- For metrics, set a dedicated random base64url `METRICS_TOKEN` of 32 to 256 characters and send it as a bearer token over HTTPS to `GET /metrics`. Missing or invalid authorization returns 404. Keep the endpoint private. Request and server-error counters are per instance. Queue and subscription gauges cover the database and should be aggregated with max across replicas.
- Investigate if `relay_oldest_due_seconds` exceeds 300 for five minutes, if abandoned jobs persist, if retries rise or if `relay_stale_subscriptions` is positive. Check database connectivity, GitHub deliveries, check permissions, provider status and quotas. Match the response's X-Request-Id to failed request logs. Never include tokens, headers or code in tickets.
- Alert on a positive `relay_stale_repositories` for five minutes. It counts connected repositories without a successful sync for 45 minutes since their last success or initial connection. Check worker availability even if the queue looks empty. `relay_waiting_agents` counts unexpired waiting requests on active repositories. Check long waits against the current reservation and pause settings.
- During shutdown the live service stops accepting work and waits for current handlers before closing PostgreSQL. Allow at least 30 seconds. The process exits after 25 seconds if necessary. A new worker can reclaim an unfinished job after its 150-second claim expires.

## Restore and rollback

1. Before an upgrade, take a managed snapshot or a [custom format backup](https://www.postgresql.org/docs/current/app-pgdump.html) using `pg_dump -Fc -f relay.dump` with a protected database profile. Encrypt backups, restrict access, store them away from the service and record the commit and time. Keep registration encryption keys separately.
2. Restore to an empty isolated database using `pg_restore --exit-on-error --no-owner --no-privileges --dbname=relay_restore relay.dump`. Keep external traffic disabled. Verify counts, the latest job revisions, policies and tenant boundaries. CI repeats a disposable restore using synthetic work. Record restore time and data loss in an actual recovery exercise.
3. If rollout fails, stop the new workers, revert the build and check readiness on the prior release. Use the existing database only if the schema remains compatible. A database rollback can discard newer changes. Reconcile post-backup writes and obtain approval before a cutover.
4. Before reopening restored data, invalidate sessions, reconcile agent revocations, removed installations, subscriptions and usage with current records. Recheck open changes and missed webhook deliveries. Confirm recovery on a test repository before enabling enforcement. Configure off-site backup schedules, retention and alert destinations before onboarding paying teams.

## Removing a repository and handling deletion requests

Removing a repository, suspending the installation or uninstalling the app ends its current workspace. Signed GitHub events disable access, revoke agent keys, release reservations, invalidate affected sessions and stop queued work in a single transaction. Monitor GitHub delivery failures. If a replacement installation connects before the removal arrives, Relay separates the previous installation during connection. After a suspension or removal, sign in again, reconnect, choose a review policy and create new keys. Reinstalling the app does not restore old rules or approvals.

At disconnect, Relay moves the remaining activity, agent names, reservation history, PR reports, review notes, rules, pauses and failure counts into `workspace_history`. Archives are private to database operators. Keep them until a verified owner requests deletion. The live dashboard, workers and agent APIs never read archives. Live event retention still applies up to the time of disconnection. Sessions, pending requests, model caches and key hashes are excluded. Usage counters retain their normal expiry. Billing records stay separate so payers can still manage subscriptions.

For an owner request, verify the requester controlled the repository at the time of removal. Check the GitHub repository ID, prior installation ID and disconnection date against the request. A new owner's access alone is insufficient. A database operator can inspect counts without viewing private history.

```sql
SELECT archive_id, disconnected_at, kind, count(*)
FROM workspace_history WHERE repo = $1 AND installation = $2
GROUP BY archive_id, disconnected_at, kind ORDER BY disconnected_at, kind;
```

After confirming the archive IDs and scope with the owner, delete only those rows in a transaction using the three bound parameters below. Compare the affected count to the inventory before committing. Roll back any mismatch. Verify a zero result for the requested archive and record only the request identifier, scope, time and count in the operator log. Track deletion requests separately from backups and apply them again before reopening a restored database. Disclose backup expiry and operator contact details to teams before launch.

```sql
DELETE FROM workspace_history
WHERE repo = $1 AND installation = $2 AND archive_id = $3;
```
