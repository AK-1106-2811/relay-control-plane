# From a screen to a GitHub check

[Folder map](../README.md) · [Tests](../testing/README.md) · [Hosting](../operations/README.md)

The **frontend** is what you see in the browser. The **backend** is the server that checks permissions and applies the rules. An **API** is the set of requests a screen or coding agent can send to that server. A **worker** is code that runs jobs in the background.

## Find a screen

Start with [src/main.jsx](../../src/main.jsx). Each named function draws part of the interface. Search by name so the guide still works when line numbers change.

| I want to change | Look for | Follow it to |
| --- | --- | --- |
| Simulated discount, handoff and receipt walkthrough | `Discount`, `AgentMap` and `Demo` in [demo.jsx](../../src/demo.jsx) | [Browser checks](../../tests/free-browser.mjs) |
| Sign-in or workspace selection | `Login`, `Shell`, `SessionControls` | [Sign-in routes](../../server/sessions.js) and [GitHub access](../../server/github.js) |
| Dashboard counters and map | `Metrics`, `MapPanel`, `Pulls` | [snapshot](../../server/leases.js) and [demo records](../../server/demo.js) |
| Agents, keys or reservations | `Agents`, `KeyLifetime`, `Create`, `Leases`, `WaitingList` | [Agents and leases](../../server/leases.js) |
| Two proposals touching the same work | `Conflicts`, `Comparison` | [Decisions and pauses](../../server/conflicts.js) |
| Who may approve a change | `SettingsPage`, then `TeamSettings` and `ReviewActions` in [Verification.jsx](../../src/Verification.jsx) | [Review policy](../../server/core.js) |
| Activity search and export | [ActivityLog.jsx](../../src/ActivityLog.jsx) | [Event queries and downloads](../../server/activity.js) |
| Subscription and usage | [Billing.jsx](../../src/Billing.jsx) | [Payments](../../server/billing.js) and [allowances](../../server/meter.js) |
| Colors, spacing or phone layout | Find the element's `className` and search for it in [style.css](../../src/style.css) | [Browser tests](../../tests/browser.mjs) |

## Follow a reservation

For the public free service, start with [free.js](../../server/free.js). It checks app and database identity at startup. A user connects a repository through [sessions.js](../../server/sessions.js) and [app.js](../../server/app.js). GitHub must reconfirm their rights before they can make changes. Agents use their own repository keys.

A **lease** means one agent has a temporary turn to work on certain files for an issue.

1. Blue requests `cart/`. The [agent adapter](../../bin/relay.js) sends `POST /v1/leases`. The dashboard uses `/api/repos/:repo/leases` instead. The placeholder `:repo` is the repository ID.
2. [app.js](../../server/app.js) checks the caller. Both routes use [reserve](../../server/leases.js), so the browser and agent follow the same rules.
3. The [database helpers](../../server/db.js) let the server check and grant a reservation together. If Gold asks for `cart/total.js` while Blue holds the folder, Gold can wait or receive a conflict. Look for `collision` and `handoff`.
4. The agent checks the branch and files through `/v1/leases/:id/check`. [checkWork](../../server/conflicts.js) returns instructions. [Plan comparison](../../server/intents.js) can flag incompatible operations even across different files. The runner must stop when refused. Relay cannot physically prevent local file edits.
5. On release, the next eligible request can take its turn. [Waiting-list tests](../../tests/waitlist.test.js) demonstrate the order.

## Follow a pull request

1. **Receive.** GitHub sends a signed message called a webhook to `POST /webhooks/github` in [app.js](../../server/app.js). [github.js](../../server/github.js) checks the signature and `ingest` recognizes repeated deliveries.
2. **Queue.** [enqueue](../../server/db.js) records work. [worker.js](../../server/worker.js) uses `claim`, `runOne` and `sync` to read the current proposals and linked issues. [github-limits.js](../../server/github-limits.js) handles requests from GitHub to wait.
3. **Compare.** [review.js](../../server/review.js) reads changed files and plans comparisons. [verify.js](../../server/verify.js) checks prerequisites and handles optional model calls. [core.js](../../server/core.js) contains local comparisons and human confirmation rules. [behavior.js](../../server/behavior.js) examines changed calculations, function calls and tests without executing patches. An incomplete patch can prevent a verdict.
4. **Decide.** When a reviewer requests a correction, follow `/reviews/` in [app.js](../../server/app.js). Search [core.js](../../server/core.js) for `attest` and `withdrawRequest`. A new commit needs a fresh check.
5. **Report.** The worker rechecks the revisions and publishes a GitHub check. [protection.js](../../server/protection.js) inspects the branch rules. GitHub enforces required checks when configured. Relay does not merge the proposal.

## Where the data lives

Open [schema.sql](../../server/schema.sql) for the table definitions and [db.js](../../server/db.js) for connections and transactions. A transaction keeps related changes together if one step fails.

| Question | Tables to search for |
| --- | --- |
| Which workspace and which agent? | `repos`, `agents`, `leases`, `waitlist` |
| What did Relay infer from issues or receive from a local watcher? | `issue_plans`, `watch_reports` |
| What is queued or delayed? | `deliveries`, `jobs`, `github_limits` |
| Who approved or stopped work? | `pulls`, `attestations`, `change_requests`, `holds`, `strikes`, `rules`, `events` |
| What was cached or archived? | `reviews` stores comparison results. `workspace_history` keeps disconnected workspace history separate. |
| Who can still sign in? | `login_attempts`, `sessions`, `session_revocations`, `installation_revocations` |
| What limits apply? | `request_windows`, `usage_daily`, `subscriptions`, `billing_events` |

For access changes, follow [sessions.js](../../server/sessions.js) → [checkLoginGrants](../../server/github.js) → [the session tests](../../tests/sessions.test.js). The managed host also creates its own registration table in [managed.js](../../server/managed.js).
