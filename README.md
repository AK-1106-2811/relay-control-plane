# Relay

**New to this project?** [Open the codebase guide](docs/README.md) to identify the demo or hosted version, find a screen and follow a change from GitHub to a review.

Relay helps a maintainer find changes that break each other and cut repeated AI reviews while several coding agents share a repository. Try the [local branch comparison and scripted team pilot](docs/team-pilot.md) without connecting GitHub or buying model access.

## Start with evidence

Run `npm run pilot` to replay twelve review decisions and one changing draft with simulated agents, GitHub and AI replies. Run `npm run pilot -- 12 --strict` for the default comparison policy. Run `node --test tests/compare.test.js` to reproduce a clean Git merge that applies a discount twice. These trials use disposable data.

On a connected project, **Settings → Repository verification → Compare drafts only when ready** keeps drafts blocked and defers comparing them until they are ready. Leave it off for early warnings. Saving a policy change clears existing approvals. A new ready proposal or an edit to a ready proposal still triggers fresh review. Separate reviewers can submit decisions together before the worker starts, with a full recheck before publication. **AI usage and limits** shows provider-reported review tokens and how many requests included counts.

## Coordinate work

**[Set up unattended coordination](docs/unattended.md).** Relay can infer a plan from a supported issue title, deny work checks on conflicting plans, and compare proposed functions and their callers on GitHub. The Conflicts view shows which agents need to coordinate and what to check. For example, two proposed `discount` functions that multiply by 0.9 and 0.8 now produce an overlap with modeled outputs of 90 and 80. Different customer policies can justify different rates. Review the evidence before deciding.

For actual execution, [watch trusted local branches](docs/watch.md) with a test command you control. The optional pre-push guard checks the results against current commits. The watcher can also report outcomes to the dashboard. Hosted checks never run uploaded code.

[Declare planned API, database or business rule changes](AGENTS-GUIDE.md#warn-other-agents-about-a-planned-change) before editing. [Inspect callers and test changes](docs/team-pilot.md#inspect-dependencies-and-tests-locally) across committed branches and open the local report in **Conflicts**. See [upstream credits](THIRD-PARTY.md).

For example, Blue starts fixing a cart total. Gold needs the same file. Gold can wait in line while other agents keep working. If both agents independently add the same calculation in different files, Relay flags the matching edit and links the two proposals. A reviewer decides which work to keep. Relay never merges the code.

## Control a coding assignment

Open **Runs** in the demo to try a simulated task. For a private self-hosted project, [set up managed runs](docs/managed-runs.md) to require a goal, plan, expected result and exact files. Approve a reservation, preview the input, start one isolated coding request, pause or stop it and review the draft before downloading a patch. The optional managed-only policy blocks ordinary reservations and unapproved submissions at the RELAY check. GitHub must require that check separately. Independent editors and existing clones remain outside RELAY’s control.

## Choose how your team reviews work

**Local checks are free.** A hosted installation can offer an optional monthly AI subscription for each repository. The [billing guide](BILLING.md) covers Stripe test mode, how requests are counted, cancellations and recovery. A self-hosted installation can use its own provider without enabling Stripe.

Each connected GitHub repository is a separate workspace with its own agents, reservations, settings and review history. Choose a method when connecting the repository. Change it later under **Settings → Repository verification**.

| | Local checks and team review | AI-assisted review |
| --- | --- | --- |
| What Relay checks | Reservation, issue reference, scope, shared files, matching helpers, supported calculations and changed interfaces | The same initial checks, plus model assessment of issue requirements and competing behavior |
| Who checks whether the change solves the issue | A person inspects the diff and tests, then records a review note | The host's configured model evaluates each review batch |
| Data sent to a model | None | Reserved patches, paths, PR titles and descriptions, and linked issue text |
| What happens when the evidence is incomplete | The check stays red and confirmation is unavailable | The check stays red. Service failures retry automatically. |

**Local** means processing on the Relay server. The server still reads GitHub data and writes checks. A shared file or identical set of changed lines can be a false positive. Local analysis can miss two different implementations of the same idea. Compare the proposals and run CI. Open **Pull requests → Needs review**, inspect the issue, files and other proposals on GitHub, enter a specific note, then choose **Confirm review and recheck**. Relay checks the revision again before publishing success. A change to the issue text, head, base, peer revisions or review policy requires another review.

**Local overlap** stays red until resolved. Relay ignores common static imports in JavaScript, TypeScript and Python and standalone JavaScript directives such as `'use client'` when comparing edits across files. Shared paths still count. Similar arithmetic and some discount calls prompt a warning. [Test trusted branches together](docs/team-pilot.md#compare-your-own-branches-locally) to check what happens when both changes run.

If the changes can safely coexist, open the **Overlap** report. An administrator or authorized team reviewer other than the PR author can inspect all related proposals, enter a 10–500 character explanation and choose **Override overlap and recheck**. The decision covers only that PR and the current comparison. Each peer needs a separate decision. Relay keeps the evidence and note in the report and leaves the note out of the GitHub check. Incomplete comparisons, Git merge conflicts, holds and required AI checks cannot be overridden this way.

**Team access** starts off. An administrator can enable **Settings → Team access** to give users with GitHub write permission a review inbox. They can read reports and notes and review another author's eligible proposal. Only administrators can manage policy, agent keys and reservations. GitHub permissions come from the [user installation repository list](https://docs.github.com/en/rest/apps/installations#list-repositories-accessible-to-the-user-access-token) at sign-in. Refresh access after membership changes. Sessions last up to 15 minutes. Switching off team access immediately denies new reviewer requests. Changing team access or review mode clears previous confirmations and queues a recheck.

**Independent review** is a separate setting under **Team access**. By default administrators can confirm their own reserved work. Enable **Require a different reviewer for every pull request** to require a different GitHub account, even after a passing AI check. An AI failure or missing evidence still blocks confirmation. Allow GitHub writers to review or make sure a second administrator is available. Relay compares the GitHub PR author and reviewer IDs. A shared bot account cannot identify which person wrote the patch. Keep GitHub branch rules and independent approvals in place when required by your team.

**Requesting a correction.** A reviewer can choose **Request changes**, describe the expected result, and select **Send change request**. For example, “Add a test showing the cart total stays zero when the cart is empty.” The current commit stays blocked. Relay shows the note to workspace reviewers and administrators and returns it to the assigned agent with an active reservation. It leaves the note out of GitHub checks and AI prompts. For an ordinary contribution, contact the author separately.

The request stays in effect if the issue, peer proposals or settings change. A new commit starts another assessment. The original reviewer or an administrator other than the author can withdraw the request. Withdrawal triggers another check and invalidates older review forms. Relay decisions affect its own check and do not submit GitHub reviews or merge code.

**Upgrading** an existing server defaults repositories without a recorded policy to local review. Back up PostgreSQL, restart the service to apply the additive schema, select a method and run **Recheck all** before relying on the checks. Changing the configured model name or endpoint puts AI verification on hold until an administrator approves the new provider or chooses local checks. The separate hosted Git practice pilot keeps its lesson rules.

## Try it in two minutes

Use Node.js 24. On Windows, double-click **Start demo.cmd**. On other systems, or to build from source, run the following in this folder.

```sh
npm ci
npm run build
npm start
```

Open [the local dashboard](http://127.0.0.1:4310). The default server binds to loopback. Sample PRs, timestamps, charts and verifier results are seeded. Actions such as reserving work, pausing a PR, issuing keys, enforcing linked paths and exporting events use the real API. The demo database lives in memory and resets on restart unless you set `DEMO_DIR` to a writable directory. Never expose the demo through a tunnel.

### Try the login conflict

Open **Conflicts → Try a login conflict** or double-click `Relay-login-lab.html` in the downloaded source. Try each login, combine the two and choose which proposal to keep. The lab replays recorded checks and compares the selected login method against the allowed methods in your browser. The account is fictitious.

Hosted copies require an active Relay session to open the exercise. If you see a sign-in message, return to Relay and open the exercise again after signing in. The loopback demo and standalone file still work offline.

To regenerate the recordings locally, use Git 2.38+ and Node.js 24 after installing dependencies.

```sh
node tests/login-lab.mjs --offline
node tests/login-browser.mjs
```

The generator uses temporary Git branches, an in-memory database, Relay's real lease and review worker, a simulated GitHub API and a deterministic rule specific to these two files. It tests the clean merge, the contradiction, both pause decisions and rechecks with the competing change absent. It never reads or changes your GitHub repositories. The second command runs Chrome. Rebuild the dashboard after regenerating the public files.

1. Go to **Conflicts → Compare fixes**. Codex and Claude Code both rotate tokens, in different files. Choose one change to keep working on. Check the option to prevent the file pair from racing again.
2. Pause the other PR. Relay shows its unique files and stops renewals for the paused issue. Only a maintainer can resume it. The pause does not approve either PR or write to GitHub.
3. Under **File leases**, release the paused PR's lease. Request its path for a new issue while the other file remains leased. The linked-file rule blocks it. Remove that rule under **Conflicts** to undo the protection.
4. Add an agent and save the one-time key. Follow [the agent setup instructions](AGENTS-GUIDE.md) to call Relay from another machine in live mode or from this computer in demo mode.

The [product note](PRODUCT.md) explains what existing tools cover, the feature hypothesis, and what a pilot should measure.

## Live deployment

Use the [operations guide](OPERATIONS.md) for staging, health checks, monitoring, backup verification and rollback. The separate [classroom pilot](HOSTED-PILOT.md) runs a different review policy.

Use a test repository first. By default every PR needs a unique Relay branch and a single same-repository issue reference. For a repository with both agents and other contributors, select **Accept pull requests without reservations** at setup or in Settings.

Ordinary branches and forks then go through local checks and require confirmation from someone other than the PR author, even an administrator. Review the description, changes, tests and other open proposals on GitHub. The setting applies to any ordinary branch, including a bot's. It cannot establish who actually wrote the code. Enforce reservations in agent runners. The `relay/` prefix and previously reserved PRs keep the stricter policy. Only an authorized reserved revision can enter the AI comparison. Unreserved peers are compared locally for shared paths and matching edits, which can miss behavioral conflicts.

For forks, Relay follows PR events and checks the head commit in the base repository. [GitHub's Checks API](https://docs.github.com/en/rest/checks/runs) has limitations around fork associations. If GitHub rejects a fork check, Relay displays an error for that proposal and continues processing the others. Verify check visibility and branch protections with a real fork on your installation before enforcing this policy.

### 1. Provision the service

- Use a persistent PostgreSQL database and an always-on Node.js service reachable through a public HTTPS origin. No Redis or separate queue is required. Give Relay its own database and a role allowed to create the tables and indexes in `server/schema.sql`. Back up the database before upgrades. A PostgreSQL transaction lock serializes schema creation when multiple instances start.
- Copy `.env.example` to `.env` locally or set those variables in your host's secret settings. Set `MODE=live`, the exact HTTPS origin with no trailing slash, `DATABASE_URL` with verified TLS, and `PROXY_HOPS` to the number of trusted reverse proxies. Leave that variable unset for direct connections. Restrict direct network access behind a proxy.
- Leave `MODEL_URL`, `MODEL_NAME` and `MODEL_KEY` empty for local review only. To offer AI review, set all three. Use a full HTTPS chat completions endpoint with JSON object output. `MAX_CONTEXT_BYTES` bounds each patch and each serialized model input (default 160,000 UTF-8 bytes). Leave additional room for instructions and output. Local mode compares separately indexed edits without a combined model input limit.
- Before enabling AI, review the provider's retention policy and confirm your team can share all open changes. Restrict outbound traffic to GitHub and the approved provider. Keep credentials in the host's secret store.
- Build with `npm ci && npm run build` and run `npm start`, or build the included Dockerfile with `docker build -t relay .` and use runtime secrets. Set `PORT` to the host’s assigned port. Check `GET /healthz` for database connectivity. The production container refuses demo mode.
- Set provider-side quotas and alerts. `DAILY_MODEL_CALLS` defaults to 100 requests per repository per UTC day and includes failed attempts. It is a call ceiling, not a dollar cap. Workers share that counter. Unchanged reviews can reuse cached results for up to 30 days. The cache is scoped to a repository, model, prompt, both revisions, base commits, issue content and diffs. A new revision invalidates comparisons involving that revision. Relay still reviews each direction independently. With 25 PRs, editing one can reduce 600 comparisons to 48 while still requiring 25 calls. Multiple small batches can increase call count. A first review of a densely related repository remains quadratic. Pairwise reviews cannot prove that three or more changes work together.

### 2. Register the GitHub App

Follow [GitHub's registration guide](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app).

| Setting | Value |
| --- | --- |
| Homepage | Your HTTPS origin |
| Callback URL | `https://YOUR-HOST/auth/callback` |
| Webhook URL | `https://YOUR-HOST/webhooks/github` |
| Webhook secret | Generate at least 32 random bytes and use the same value in `GH_WEBHOOK_SECRET` |
| Repository permissions | Read metadata, contents, issues and pull requests. Read and write checks. |
| Events | Pull request, Issues, Push and Check run. Relay also handles installation and repository removal events. |
| Optional merge queue | Grant read access to Merge queues before subscribing to [Merge group events](https://docs.github.com/en/webhooks/webhook-events-and-payloads#merge_group). Staging omits both. |
| Environment | `GH_APP_ID` numeric App ID, `GH_APP_SLUG`, `GH_CLIENT_ID`, `GH_CLIENT_SECRET` and `GH_PRIVATE_KEY` including the PEM header and footer |

The private key can contain real newlines or escaped `\n` sequences. Install the app on selected repositories. Sign in with GitHub as an administrator and connect the intended repository. Relay lists non-archived repositories where the GitHub user token reports admin permission. The session expires after 15 minutes. Sign in again after changing installations. No user OAuth access token is stored.

**Sign-in and account access.** Relay uses [GitHub's web flow with PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). Start and finish in the same browser within ten minutes. If you start again in another tab, finish the newest attempt. A cancelled or expired link brings you back to Relay with a message. Successful sign-in replaces that browser's previous session.

Use **Sign out** for this browser. **Sign out everywhere** also ends other Relay sessions and pending sign-ins for your GitHub identity. These controls are available during repository setup, in the administrator account menu and in the team review inbox. Relay also handles the signed [GitHub App authorization revocation event](https://docs.github.com/en/webhooks/webhook-events-and-payloads#github_app_authorization). Personal sign-out leaves other members, agent keys, installations and subscriptions alone. To stop a particular agent, revoke its key under **Agents**.

When Relay processes a GitHub removal or suspension, it ends sessions containing the affected access. If a sign-in already in progress still lists a removed repository, Relay asks the user to start again. This also applies when a new installation replaces the old one. See [removal during sign-in](OPERATIONS.md#repository-removal-during-sign-in) for deployment and testing details.

### 3. Connect workers

The optional [hosted MCP pilot](OPERATIONS.md#hosted-mcp-pilot) guides Codex, Claude Code, Cursor, Antigravity and compatible MCP clients through setup. Select your model in the coding app. See [agent setup](AGENTS-GUIDE.md#guided-connection). The local adapter remains the default when the feature is off.

Use **Agents → Add agent** once per independent worker. Supply the key through a secret manager. Follow [AGENTS-GUIDE.md](AGENTS-GUIDE.md) for the CLI, MCP and HTTP contract. Keep agents on isolated branches or separate worktrees. For a real pre-write stop, have the runner require a successful reservation and check status before editing. The API cannot prevent a program that ignores it from writing local files.

Download `relay.js` from the agent dialog and run `node relay.js status` in its folder with the agent's environment. A successful empty list means the key works and no assignment is active. **Last contact** records authenticated requests at most once every 30 seconds. Creating a key alone does not establish contact. A past contact cannot tell you whether a worker is still running.

A release frees the paths. Relay remembers a revision first observed during a valid lease, even if review finishes after expiration. Every new head SHA needs a valid reservation for that branch. An expired but unreleased lease can be renewed subject to collision checks. A released lease is final. Revoking an agent invalidates its key and triggers fresh verification. Branch naming identifies the assignment, not the human or bot that pushed. Restrict push access to trusted workers.

Two agents competing for one file can use **New lease → Wait in line**. The dashboard shows pending requests under **File leases**. Relay grants an eligible request automatically on release, or after the next expiration scan. A waiting request cannot authorize edits. See the [agent guide](AGENTS-GUIDE.md#waiting-for-busy-files) for API examples and limits.

### 4. Require the check

An agent runner can use [the edit check and pause receipt](AGENTS-GUIDE.md#checking-an-edit-and-acknowledging-a-pause) before editing or pushing. In **Conflicts → Paused work**, check whether the agent has acknowledged the pause and whether the observed commit differs from the one at pause time. Older adapters will stay unacknowledged. A receipt alone cannot establish that a process stopped. Check the branch and runner logs before resuming. Each resume confirmation is tied to a specific pause.

Open one small PR from the returned branch with `Fixes #123` in its description. Wait for **Relay / verification**. Under **Settings** download the disabled ruleset, import it in GitHub, inspect the target and required checks, add your existing CI requirements and activate it. Keep bypass privileges limited. The template ties the check to the App ID. Verify using **Check active rules**. This inspects the first 100 active branch rules. It cannot certify bypass policies or classic protections.

[GitHub's ruleset guide](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository) describes importing rules. [The rules API](https://docs.github.com/en/rest/repos/rules) documents integration IDs. GitHub plan restrictions apply.

If [GitHub Merge Queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) is available, use one PR per group and build concurrency one. Ensure Actions workflows run for `merge_group` as well as `pull_request`. Configure strict up-to-date checks according to your queue policy. Relay checks that the queued patch matches exactly one verified open PR against the same base. Unmatched, combined or truncated groups fail. Without queue access, require checks, reviews and an up-to-date branch, then merge sequentially through GitHub. Relay has no merge permission.

## Finding a decision in the activity log

Administrators can open **Activity log**, choose the last 24 hours, 7 days or 30 days, and search the event messages. For example, enter `#244` to find messages containing that text. The search ignores case and treats punctuation literally. Choose an event type and press **Apply**. The list shows 50 matches at a time, most recently recorded first. **Refresh** includes newer activity. **Reset** restores all types and the 30-day range.

**Export all matches** downloads a JSON array for the entire filtered result, including pages you have not opened. The log shows local times and the file uses UTC. The server reads 500 rows at a time and rechecks the session and installation between batches. If the session ends, access changes or matching events age out, refresh the search and try again after regaining access. Store the file privately. It can contain repository names, file paths, issue titles and user names. Exports cover the current workspace. Previously disconnected workspaces stay in their separate archive.

## Operational behavior

- A row lock on the repository serializes lease mutations for that repository. The clock and expiration checks run in PostgreSQL. Locks for different repositories are independent. Scope comparison checks issue number, normalized path boundaries, both sides of renames and operator-confirmed file links. Case-folding is conservative for collisions and exact for scope verification.
- Webhooks require the [raw-body HMAC](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries). Delivery IDs and jobs commit together. Repeated PR events update a single pending repository job. Merge groups have separate SHA keys. Workers use `FOR UPDATE SKIP LOCKED`, expiring ownership, revision guards, backoff, and a final open-head check. Reconciliation revisits stale repositories after roughly 30 minutes. Worker output events do not trigger another review.
- The worker fetches all open PRs, issues and paginated changed files. It checks the exact branch, same-repo issue, renamed paths and diff completeness. In AI mode Relay sends the authorized target patch and its issue with batches of other authorized, reserved patches. It compares unreserved contributions locally. Every required comparison must have a verdict. Missing evidence, model outages and unsupported patches prevent a new pass. Local conflicts can include up to 50 [check annotations](https://docs.github.com/en/rest/checks/runs) on added lines. GitHub Actions remains responsible for executable tests, lint and security checks.
- Each process reuses short-lived [GitHub installation tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) per app, installation and repository. The process requests a fresh token within five minutes of expiry or after an authentication failure. Removal events evict the receiving process's cached entry and disable access in PostgreSQL.
- Checks run on the head SHA via [the Checks API](https://docs.github.com/en/rest/checks/runs). GitHub and the database cannot commit atomically. There is a window where a previous green result can remain visible while a related issue or peer changes, especially during a webhook or API outage. Use a queue and human approval for high-impact changes. Relay never executes repository code.
- Each PR has a separate byte budget. A patch over 500 files, binary patch, missing text or incomplete path list requires review. An oversized pair affects those proposals. Other comparisons still run. If a PR cannot be assessed against any peer, the other proposals can still require review. Relay does not infer independence from different filenames. Queue comparisons require fewer than 300 changed files. Pagination stops at 30 full pages. Split large changes. In a continuously changing repository, repeated invalidation can delay final checks.
- The queue reduces redundant work but comparing all pairs can consume quadratic model input. With N managed PRs, a full changed batch typically needs about 3N reads, 2N check writes, list calls, pagination and installation authentication, plus up to N model requests. Compare this to [GitHub's installation rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) and your model budget. Start with one replica, two workers and six database connections. Limit aggregate pools to the database quota. Processes back off when idle but still poll. A sleeping host or database can delay checks or incur wake-up costs.
- The dashboard polls every eight seconds. System status shows pending jobs and usage. Use **Recheck all** after fixing an outage. It republishes reviews and reuses identical valid model results. Live API instances share PostgreSQL request windows. API and sign-in routes allow 300 requests per minute per IP key. Checkout, portal and billing refresh also share a 12 request per minute limit per signed-in user. Expired counters are removed during maintenance. Apply edge throttles and webhook body limits before requests reach PostgreSQL.
- Active events, delivery receipts, daily usage and cached reports have roughly 30-day retention. Expired leases retained by open PRs remain until those PRs close. Removing Relay revokes keys and moves remaining workspace history into a private archive until the owner requests deletion. Reconnecting starts a fresh workspace. Billing is separate. See the [removal and deletion procedure](OPERATIONS.md#removing-a-repository-and-handling-deletion-requests).

## Verification and go-live checklist

Run `npm test`, `npm run build` and `npm run test:browser`. The browser suite expects Google Chrome. CI repeats the Node test suite with `RELAY_TEST_DB` pointing to a disposable local PostgreSQL 17 database named `relay_ci`. Tests using `tests/database.js` create a separate schema per connection. CI also runs `node tests/burst.mjs` on that database to check that overlapping requests have one winner and repeated GitHub events leave one pending job. The burst test creates synthetic records and leaves them in the disposable database.

Before using a production repository, test installation, removal, permission changes, key revocation, overlapping requests, a scope violation, a cross-file duplicate, a fix that satisfies the issue, a force-push during verification, a provider timeout and the real merge queue. Confirm an attempted merge with failed checks is blocked. Calibrate false positives on historical PRs. The included automated suite uses simulated GitHub and model responses. Real customer installs, live model quality, hosted throughput, container deployment and billing have not been validated.

## Project layout

| Location | Responsibility |
| --- | --- |
| `src/` | React UI, responsive agent map and conflict decisions |
| `server/leases.js` and `server/conflicts.js` | Claim protocol, linked scopes and repeat-failure controls |
| `server/github.js` and `server/protection.js` | Installation tokens, webhooks and rulesets |
| `server/worker.js` and `server/verify.js` | Durable job processing, scope checks, semantic audit and queue verification |
| `server/billing.js`, `server/meter.js` and `server/rate.js` | Subscription status, AI allowances and shared request limits |
| `server/db.js` and `server/schema.sql` | PostgreSQL and embedded demo persistence |
| `bin/relay.js` | Dependency-free Node CLI and MCP stdio adapter |
| `tests/` | API, concurrency, workflow, browser and load tests |

UI assets use Inter and JetBrains Mono through Fontsource, Lucide icons and product marks from [Lobe Icons](https://github.com/lobehub/lobe-icons). Product names and logos belong to their respective owners.
