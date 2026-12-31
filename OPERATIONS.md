# Operating Relay

## Hosted MCP pilot

The hosted connection is opt-in. Keep `RELAY_HOSTED_MCP=false` until an approved rollout. The flag is effective only in live mode outside the practice service. Existing API keys and the local adapter work independently. No new external identity service is required.

1. Confirm the correct release, backup and canonical HTTPS origin. Apply the additive schema at startup. Use the matching build of the recovery inventory tool for each backup. Never log authorization headers, cookies, request bodies, query strings or local return URLs at a proxy. Route the original Host through to RELAY.
2. On an approved isolated host, enable `RELAY_HOSTED_MCP=true` and restart. Check `/readyz`, then confirm an anonymous request to `/mcp` returns 401 and advertises the host's protected resource metadata. The SDK serves discovery, registration, authorization, token and revocation endpoints. Use public clients with local HTTP callbacks. For Cursor and Antigravity the selected app also permits its exact vendor return addresses. See the [Cursor documentation](https://cursor.com/docs/context/mcp) and [Antigravity documentation](https://antigravity.google/docs/build-mcp-servers/). Do not add arbitrary HTTPS destinations. The OAuth proof check uses S256. Keep the dashboard session cookie on the RELAY origin.
3. Follow the [guided connection](AGENTS-GUIDE.md#guided-connection) with a test repository. Confirm the correct client name in each checkout. Verify each intended client, an independent administrator, denial, an expired setup, reconnect, a contested file, revocation and a real GitHub check. Verify each tool is confined to its repository. Confirm the client stops on missing permission or a timeout. No managed-run tools are advertised over this endpoint.
4. Measure requests and failures, including after an idle period, before enabling wider access. The MCP route allows 120 requests per agent and 1,200 per IP per minute. SDK registration also has a separate per-process limit. Honor retry delays. The dashboard retries its initial session lookup and the downloaded adapter retries temporary read failures. Neither can control native client timeouts. Use always-on hosting if cold starts interrupt work.
5. For rollback, switch the flag off and restart all instances. Confirm metadata and tool routes are unavailable, then check ordinary agent status. This stops hosted access without deleting stored grants or active reservations. Revoke affected agents before re-enabling after an incident. After a database restore reconcile grants, revocations and GitHub removals before allowing traffic. Never assume an older backup includes the latest access changes.

Token values are stored as digests. Codes last 90 seconds, access tokens last up to 15 minutes and the agent deadline is 30 days. Refresh rotates both tokens. Reuse of a consumed refresh token invalidates that connection. A dashboard sign-out ends pending setup and leaves approved workers running. Revoking the agent releases work. Client logout alone may only invalidate the connection. Use agent revocation to remove a worker.

**Public launch checks.** Confirm Search Console clearance and a fresh warning-free GitHub sign-in, installation and return. Use private test repositories without sensitive material. Check required GitHub branch rules, contact and removal instructions, an independent onboarding run and actual recovery after an idle period. Record build IDs and results before inviting the public. Deployment, publishing and merging are separate decisions.

## Private staging

Use a separate GitHub App, database and web service. Never copy customer data or classroom credentials. Start Node 24 with `npm ci --include=dev && npm run build` and `node server/staging.js`. Set `MODE=staging`, `NODE_ENV=production`, `RELAY_OWNER_ID` (numeric GitHub user ID), `DATABASE_URL` (use `sslmode=verify-full`), and an independent random 32-byte `RELAY_MASTER_KEY` encoded as 64 hex characters. Keep secrets in the service's protected environment. The key decrypts the saved GitHub App registration and must survive redeployments. Use one trusted proxy and set `ORIGIN` to the exact HTTPS origin unless Render supplies it. Disable auto-deploy. The staging server rejects model and payment configuration.

Visit `/setup`, register a private [GitHub App](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) as the configured owner and install it only on an isolated test repository. Sign in and select local checks. Verify reservation, rejection, review, release, retry, removal and reinstallation. Only the owner can sign in by default. For a separately approved second tester, follow the invitation steps below. [Render free instances](https://render.com/docs/free) can sleep and share a monthly pool of hours. A sleeping service can delay webhooks. Do not rely on it for production enforcement.

### Optional two-person test on staging

Staging defaults to the owner alone. Keep it that way during incident review. The following steps require a cleared site and explicit approval for the second tester. The repository should contain only synthetic examples.

1. Confirm the numeric GitHub owner ID and repository ID against the isolated installation. Set `RELAY_OWNER_ID` and `RELAY_REPO_ID` to these values. Check which GitHub permissions the tester already has. Granting write access on GitHub is a separate decision.
2. On staging only, set `RELAY_STAGING_REVIEWER_ID` to one distinct numeric GitHub user ID. Use the approved person's ID, not a name. Deploy the tested revision. An invitation does not grant GitHub access. Relay still requires write access on the selected repository. Even a second administrator gets only the review inbox.
3. The owner chooses local checks under **Settings**, enables **Team access** and requires a different reviewer. Have the tester use a separate browser profile and sign in after access is enabled. If the tester signed in earlier, choose **Refresh GitHub access**. Check that another account is refused and the tester has no installation, key or policy controls.
4. On a practice pull request, check that the owner cannot approve their own change. Have the tester request a correction, then check that the new commit needs a new decision. Inspect the result for that commit on GitHub. Close without merging.
5. Turn team access off and verify that the tester loses the inbox on the next request. Remove the reviewer setting and redeploy. Recheck the old session and confirm owner access remains. Review separate GitHub permissions with the owner. Changing settings during a rolling deploy takes full effect once old instances stop serving.

### Pausing the staging website

For a browser warning, stop sign-in and preserve the deployment and warning details. On the **isolated staging service only**, set `RELAY_STAGING_HOLD=true` and deploy the tested revision. Confirm the expected commit, successful health check and startup line `Relay staging ready with browser access paused` in the hosting dashboard. Do not click through browser warnings to test a deployment.

The homepage shows a static notice without scripts, links or forms. A configured ownership tag remains visible on the canonical host. Browser sessions, registration, OAuth, dashboard APIs and bundled assets are unavailable. The staging exercise returns 410 even after reopening. The classroom pilot and demo are separate. Existing signed GitHub deliveries, the agent API, health checks and private metrics retain their usual controls. This switch does not revoke keys or stop workers. If compromise is suspected, contain the affected systems and investigate credentials separately.

Keep the hold through investigation and Google's review. Inspect the exact reported URLs, linked assets, registration settings and redirects against trusted source. Check for unrecognized deployments or account changes. Keep the owner informed. Check the [public report](https://transparencyreport.google.com/safe-browsing/search) again after clearance. Only then set `RELAY_STAGING_HOLD=false` on staging, redeploy the reviewed version and check normal sign-in from a fresh session. If a warning returns, stop and restore the hold. Do not roll back to a version that ignores the switch.

## Sign-in checks

Use a test account on a trusted host. Check the GitHub App callback against the exact HTTPS origin and `/auth/callback`. Exclude OAuth query strings, cookies and authorization headers from proxy logs and error reports. Do not paste a callback URL into a ticket. A deployment switching to PKCE requires anyone halfway through sign-in to restart it.

1. Sign in with two separate browser profiles. Sign out of one. The second should still open the workspace. Sign in again and choose **Sign out everywhere**. Both profiles should return to sign-in on their next authenticated request. Confirm an unrelated account and an agent still work.
2. With a disposable user, revoke personal authorization in GitHub. Check delivery of `github_app_authorization` with action `revoked`. Confirm the user loses access on the next request and the installation remains connected. A failed delivery delays this protection. Check webhook failures and redeliver the event. Sessions expire after 15 minutes.
3. If the browser reports a dangerous site, stop sign-in and return to safety. Preserve the origin, path and time without query parameters. Check the deployed commit, service owner and redirect configuration. Review [Google Search Console security findings](https://support.google.com/webmasters/answer/9044101) for the verified property. Address any reported issues and follow Google's review process. Resume only after the warning clears. Passing application tests alone cannot establish browser safety.

### Repository removal during sign-in

Upgrade all servers that accept GitHub sign-ins or webhooks together. The new `installation_revocations` table records the installation ID, affected repository ID and removal time for about a day. An empty repository ID covers an entire installation. Include this table in backup comparisons. Older servers ignore these records, so keep sign-in closed during mixed-version deployments. If an older process handled a removal, reconcile the affected sessions and allow earlier login attempts to expire before reopening.

On a disposable installation, begin signing in, remove the selected repository and confirm the signed event reached Relay. The existing session containing that repository should stop working. If GitHub returns an old repository list, the unfinished sign-in should expire. A fresh list that omits the removed repository can still authorize other repositories. Verify that an unrelated session remains usable. Repeat after suspension or replacement, then test a fresh sign-in following reinstallation. A failed webhook delays revocation. Check deliveries before treating removal as complete.

### Checking ownership of a hosted address

If the service owner already has access, open the Security Issues report directly. Otherwise the owner can use Google's [HTML tag method](https://support.google.com/webmasters/answer/9008080?hl=en) for a URL-prefix property. This can work on an address where the team cannot change DNS.

1. Confirm the exact HTTPS origin and intended Google account. Add only that URL prefix. Select **HTML tag**. Treat publication as granting ownership. Never accept a tag from a visitor, support ticket or repository contributor.
2. Set `RELAY_GOOGLE_SITE_VERIFICATION` on that service only, using just the public `content` value (16–128 letters, digits, underscores or hyphens). Leave it empty by default. Do not commit the value. Use an approved deployment that includes this setting.
3. After GitHub App setup, the signed-out homepage includes the tag for the configured host. The proxy must preserve the original Host header. Demo and classroom pages are excluded. Choose **Verify** in Search Console. Keep the tag while ownership is needed because Google can recheck it. When retiring access, remove that owner's verification methods and confirm the owner list in Search Console.

For the isolated staging service, Google's HTML file option also works during the browser hold. Check the downloaded file contains exactly `google-site-verification: ` followed by its filename. Set `RELAY_STAGING_GOOGLE_FILE` on the intended staging service to that filename only (google, 16 lowercase hexadecimal characters and .html). Keep the hold enabled and deploy. Check that the exact path on the canonical host returns the original text with no redirect. Select **Verify** under **HTML file** in Search Console. Retain the file setting while the owner needs access. Leave it empty by default and never commit the owner's proof.

Verification gives access to diagnostics. It does not clear a browser warning. Continue to keep sign-in on hold until the warning is resolved.

## Upgrading agent keys

The schema adds a nullable expiry and a key version. Existing keys start at version one with no deadline. Upgrade all API servers and workers before creating temporary keys. Older processes ignore deadlines. Before rolling back to an older version, stop agent traffic and revoke temporary agents with the current version. Check the active agent list before reopening access.

Test with a disposable agent. Reserve files, replace the key and confirm the old key receives HTTP 401. Confirm the new key sees the same branch and that the deadline did not move later. Check the agent's last contact after restarting its adapter. An expired key must receive HTTP 401 even if the cleanup task has not run yet. For a suspected compromise, revoke the agent and review its recent reservations, open branches and GitHub access.

Restoring an old backup can restore a previously replaced key. Keep agent traffic closed until you reconcile replacements, revocations and repository removals since the backup. Replace any keys whose history you cannot verify. See [the agent guide](AGENTS-GUIDE.md#temporary-agents-and-key-replacement).

## Upgrading team reviews

The upgrade adds nullable timestamps for the start of GitHub sign-in and the latest team access grant. Existing enabled repositories continue with their current policy. Each transition from disabled to enabled requires reviewers to start a fresh GitHub sign-in, including anyone in the middle of signing in. The check applies only to that repository. Upgrade all API instances together before relying on this behavior. Older servers ignore both timestamps.

Back up the database and deploy the same revision to all workers before enabling independent review. Run **Recheck all** for each connected project. Earlier versions recorded a reviewer's login without a GitHub account ID. Relay requests another review for those ordinary branches and forks, even if their commits have not changed. Confirm a different reviewer can submit a new decision. Existing reserved work keeps its previous review policy unless an administrator opts in.

Before rolling back to a version without independent review or change requests, pause merges in GitHub. Older workers do not enforce these policies. Verify the intended reviewer requirements in GitHub and check every pending request before resuming merges.

## Production signals

Run `server/index.js` in live mode with the settings in the README. Remote [PostgreSQL connections](https://node-postgres.com/features/ssl) require `sslmode=verify-full`. Keep the previous release and its compatible settings available before rollout. Start with a single canary instance.

- Use `GET /livez` for process liveness. Use `GET /readyz` or `/healthz` for database readiness. A failed or slow database check returns 503. Staging exposes liveness before registration and the full checks after setup.
- For metrics, set a dedicated random base64url `METRICS_TOKEN` of 32 to 256 characters and send it as a bearer token over HTTPS to `GET /metrics`. Missing or invalid authorization returns 404. Keep the endpoint private. Request and server-error counters are per instance. Queue and subscription gauges cover the database and should be aggregated with max across replicas.
- Investigate if `relay_oldest_due_seconds` exceeds 300 for five minutes, if abandoned jobs persist, if retries rise or if `relay_stale_subscriptions` is positive. Check database connectivity, GitHub deliveries, check permissions, provider status and quotas. Match the response's X-Request-Id to failed request logs. Never include tokens, headers or code in tickets.
- Alert on a positive `relay_stale_repositories` for five minutes. It counts connected repositories without a successful sync for 45 minutes since their last success or initial connection. Check worker availability even if the queue looks empty. `relay_waiting_agents` counts unexpired waiting requests on active repositories. Check long waits against the current reservation and pause settings.
- During shutdown the live service stops accepting work and waits for current handlers before closing PostgreSQL. Allow at least 30 seconds. The process exits after 25 seconds if necessary. A new worker can reclaim an unfinished job after its 150-second claim expires.

## When GitHub limits requests

Check **Overview → View queue**. A GitHub limit delays remote verification and branch-rule inspection for repositories on the same installation. Local reservations still work. Relay stores a shared retry time in PostgreSQL. New deliveries and manual rechecks update the queued work without moving that time earlier. Other installations can still run. Requests already sent may finish.

Relay uses the later of GitHub's retry delay and an exhausted quota's reset time, with a small margin. With no usable deadline, a 429 or an explicit secondary limit starts a one-minute wait. Repeated throttles within five minutes of the deadline increase the wait up to one hour. Ordinary permission failures keep their own handling. See [GitHub's rate limit guidance](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#exceeding-the-rate-limit).

Monitor `relay_github_limited_installations` alongside `relay_github_waiting_jobs`. The second counts pending jobs on those installations, excluding work already running. `relay_oldest_due_seconds` omits these jobs during the wait and counts from their original due time once the limit lifts. This keeps a planned delay separate from a stalled worker. Check whether the limit clears at the displayed time and whether the pending review finishes. Repeated delays may require fewer concurrent workers or fewer simultaneous PRs. Do not keep pressing Recheck all. The timer cannot predict the end of an outage or guarantee when a review finishes.

## Restore and rollback

### Compare a backup and a restore

The read-only recovery command checks every table in Relay's schema, the optional managed registration, the event sequence position, column definitions, constraints and indexes. Run the command from the same Relay revision on both sides, before any migration. It scans the full database and sorts row fingerprints. Allow space for PostgreSQL temporary files. Use an isolated snapshot or a quiet maintenance window with writes and workers stopped so the inventory and backup describe the same data.

1. Provide `RELAY_RECOVERY_DB` through the operator's secret settings. Use a read-only connection with access to all Relay tables and the event sequence. Select the correct schema. Remote connections require `sslmode=verify-full`. The command does not use the running service's `DATABASE_URL`.
2. On the source run `node bin/recovery.js record /protected/relay-inventory.json`. Choose a new private path for each backup. The file contains table counts and aggregate fingerprints. Protect it separately from the dump. Do not commit it or attach it to tickets.
3. Restore the corresponding dump into an empty database as described below. Point `RELAY_RECOVERY_DB` at that isolated copy. Before starting Relay run `node bin/recovery.js verify /protected/relay-inventory.json`. Exit code 0 means the inventory matches. Code 3 identifies a mismatch. Codes 1 and 2 mean the comparison could not be completed. Keep traffic disabled on any failure. Check the selected snapshot, schema, PostgreSQL version and permissions before retrying.
4. A match cannot establish that the source backup was trustworthy, that external registration keys still work or that access has stayed unchanged. Roles, grants, external services and changes after backup need separate checks. Reconcile access before reopening. The automated drill processes only synthetic work, checks the old worker cannot discard it and verifies that changed data no longer matches.

### Protect and restore the database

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
