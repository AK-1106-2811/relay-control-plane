# Connecting agents

## Guided connection

On a host with [hosted MCP enabled](OPERATIONS.md#hosted-mcp-pilot), use a private test repository. MCP is the protocol the coding app uses to call RELAY tools. Choose the model inside your app. Switching models in one worker can reuse the same connection. Give independent workers separate connections and checkouts, even when they use the same model. The client still needs its own GitHub access.

1. Sign in to RELAY in your default browser. Select the correct repository, open **Agents → Add agent**, then choose your app. Start just one setup at a time. A new setup replaces the previous pending request in this browser session.
2. Follow the instructions for the selected app. The generated connection name distinguishes workers. No adapter download or copied secret is needed for hosted MCP.
   - **Codex or Claude Code** — Run the displayed command in your project terminal. Codex can start sign-in immediately. If needed, run the displayed login command. For Claude Code, run both commands in order.
   - **Cursor** — Select **Open in Cursor**, review the generated name and URL and install. Choose Connect in the MCP settings. If the [installation link](https://cursor.com/docs/context/mcp/install-links) does not open the editor, merge the displayed entry into your existing MCP configuration.
   - **Antigravity** — Add the displayed name and server URL in [MCP settings](https://antigravity.google/docs/mcp/). Use automatic OAuth. Alternatively run the generated CLI command and authenticate in `/mcp`.
   - **Other MCP client** — Add the displayed server URL using Streamable HTTP. Your client needs public dynamic registration, a local HTTP callback and OAuth with S256 proof. Use the example JSON only if your app supports that format. If the app supports only local MCP, use the manual adapter. If you build your own runner, it can call the [HTTP API](#http-contract) using an agent key. A model without a tool-capable runner cannot contact RELAY by itself.
3. Check the repository, agent and return address on the approval screen in the same browser. Only approve the request you just started. The name is your label and does not prove which program is asking. Cursor and Antigravity can return through their own sign-in pages. Never share the return URL.
4. Open a new client session. Ask it to call `relay_status`. An empty result means it has no assignments. Check **Last contact** in RELAY. The timestamp records a recent tool request, not a continuous connection. If sign-in expires, sign back in to RELAY and restart setup. For an existing worker choose **Reconnect**. This replaces its prior authorization and clears the optional task list. If the client already has the connection, use the login command again.
5. Try a small issue. Ask the client to call `relay_reserve` with the issue, relative paths and a fresh `requestKey`. Reuse that key only to retry the same request. Declare the plan with `relay_intent`. Require a successful `relay_check` on the assigned branch and actual files immediately before every edit and push. Keep the same [runner policy](#runner-policy) as the local adapter. Connecting alone cannot enforce local edits.

**Optional task list.** Open the agent's details and choose **Approved tasks for relay_next**. Upload the same JSON format shown [below](#start-an-independent-issue-when-the-first-one-is-busy). This sends approved task metadata to RELAY. Keep out code, secrets and private information. Only administrators can change this list. Call `relay_next` without arguments. Clearing the list leaves existing reservations alone. This list supplies choices for that tool and does not restrict ordinary reservations.

**Troubleshooting.** Setup lasts up to ten minutes or the remaining browser session, whichever is shorter. Approval lasts 30 days. Use **Revoke agent** to stop access and release work immediately. If the host was asleep, open RELAY, wait for it to respond and retry login or status. Never assume a timed-out reservation failed. Check status and reuse the original request key. The native clients control their own timeouts. Keep the local adapter for managed runs, strict local plan checks, remote workers without a local browser, or clients that cannot use this flow.

## Manual connection

If the guided picker is visible, choose **Advanced · Use an agent key**.

Install Node.js 24 on the worker. The adapter in `bin/relay.js` has no package dependencies. Set `RELAY_URL` to the service origin and `RELAY_TOKEN` to a unique agent key. The local default is `http://127.0.0.1:4310`. Never put keys in a prompt or repository.

You can also download the adapter from the agent details dialog on your trusted Relay host. In the examples below, replace `bin/relay.js` with the path where you saved it.

## Managed assignments

For a [managed run](docs/managed-runs.md), submit an intent with `node bin/relay.js request-run intent.json` and check `node bin/relay.js run-status RUN_UUID`. Use `relay_request_run` and `relay_run_status` in MCP clients. The host executes the approved coding request. A MANAGED assignment never authorises a local edit. The ordinary workflow below is available when managed-only policy is off.

## Temporary agents and key replacement

For a short test, open **Agents → Add agent** and set **Key lifetime** to one hour. You can also choose one day, seven days or 30 days. The default is no automatic expiry. Existing keys keep working after an upgrade.

Relay shows the deadline in your browser's local time. The server checks its own clock on every request. Reservations and waiting requests end no later than the key deadline, even if the agent asks for more time. The background task clears expired key hashes and logs expiry while Relay is running. Access stops at the deadline even if that task is delayed.

1. To continue with the same agent, open **Agents**, choose its name and select **Replace key**. Choose a lifetime and confirm. The old key immediately stops working. Only one administrator can replace a given version of the key.
2. Save the new key in the agent's secret settings as `RELAY_TOKEN`. Restart the adapter and run `node bin/relay.js status`. Check for a fresh contact time in Relay.
3. Check the branch and deadline before resuming. Replacement preserves existing branches. It can shorten a reservation or waiting time and never extends one. Renew expired work or reserve again before editing.

Key expiry follows the usual reservation rules. A commit seen on time can finish review. If an agent should lose access permanently, use **Revoke agent** to release its reservations, remove it from the waiting list and recheck open work. Relay keys control Relay access only. Manage GitHub permissions separately.

## Command line

```sh
node bin/relay.js reserve 42 src/cart/ tests/cart.test.ts
node bin/relay.js status
node bin/relay.js check LEASE_UUID ASSIGNED_BRANCH src/cart/total.ts tests/cart.test.ts
node bin/relay.js list
node bin/relay.js renew LEASE_UUID 60
node bin/relay.js release LEASE_UUID
```

The reserve command prints the UUID, branch and expiration. Create the returned branch from an up-to-date base after acquisition. Use the exact closing reference in the PR body. Set `RELAY_REQUEST_KEY` to a stable per-attempt identifier when retrying a lost reservation response. Change that identifier when starting a new assignment. Exit code 3 means collision, 1 means failure.

## Start an independent issue when the first one is busy

If two discounts need the same pricing function, a worker waiting for pricing can still handle a separate reporting issue. Give RELAY an ordered list of **independent, approved issues**. Each issue must be safe to start on its own. Keep work that must ship together in a single reservation. RELAY never splits an issue automatically.

Save a local `tasks.json` outside the working tree. Use real issue numbers and list all the files needed for each issue, including tests.

```json
{
  "requestKey": "worker2-round1",
  "tasks": [
    {
      "issue": 41,
      "paths": ["pricing.mjs", "pricing.test.mjs"],
      "claims": [{ "kind": "symbol", "key": "calculate", "op": "change" }]
    },
    {
      "issue": 42,
      "paths": ["report.mjs", "report.test.mjs"],
      "claims": [{ "kind": "symbol", "key": "csv", "op": "change" }]
    }
  ]
}
```

1. Run `node bin/relay.js next /path/to/tasks.json`. The adapter sends the file to RELAY. Keep credentials and code out of it. With MCP, configure `RELAY_TASKS_FILE` to point to the file before starting the adapter. The optional `relay_next` tool takes no arguments. The runner controls the file.
2. RELAY reserves the first available issue and publishes only its plan in the same transaction. Check the returned issue, branch, deadline and alerts. An unavailable issue stays on your list without joining the waiting list. If all choices are blocked, the command exits with code 3 and `WAIT`. Do not edit. For a guaranteed place in line use the ordinary reservation with waiting enabled.
3. Use `node bin/relay.js status LEASE_UUID` or `relay_status` with an `id` for that assignment. Omit the ID to review all work, including other pauses and queued issues. Follow the normal branch setup and run `check` on the actual branch and files immediately before every edit or push. Selection alone never authorizes editing.
4. Retry a lost response with the same file and key. The same active assignment is returned even if earlier work becomes available. Do not reuse the key after changing a plan or releasing work. Remove finished issues and set a fresh key for the next selection. The list is local and RELAY does not track completion for you.

Use up to eight distinct issues, 80 paths in total and 1–20 claims per issue. The usual section, linked-file, pause and queue rules apply. Claims flag shared resources but do not establish task independence. The ordinary reserve command still works. Managed-only repositories require managed runs.

## Two agents in one file

Whole-file reservations remain the default. For independent functions in the same file, give each worker a different issue and its own checkout. Both must name one section on that exact file. In the UI choose **New lease → Shared file section**. With MCP pass a `section` to `relay_reserve`. In the CLI set `RELAY_SECTION` only for the reservation command. For example, two workers can reserve `labels.js` for `badge` and `zone`. Use simple names like function identifiers. Never share an editor buffer or checkout.

A section is an agreement between workers. The pre-edit check can validate a file and branch, but cannot see the code about to be written. Relay compares actual changed lines at review using the [GitHub commit comparison](https://docs.github.com/en/rest/commits/commits#compare-two-commits). Identical edits, touching ranges, different or unknown ancestors and incomplete evidence stay subject to the usual checks. Separate ranges still need a reviewer on the free service. Folders, multiple files, managed runs and linked-file restrictions cannot opt out.

On a collision the HTTP response includes `COORDINATE` and either `issue_in_progress` or `scope_in_use`. Compare the issue, requirements and files before cancelling a duplicate assignment. If the work is distinct, join the queue or arrange a split. Never interpret a collision as permission to work.

## Checking an edit and acknowledging a pause

Connect the runner's pre-edit or pre-push step to `check`. Download a fresh adapter from the agent dialog if yours predates these commands. Pass the lease ID from the reservation, the actual checked-out branch, and **all** the files about to change. Include both names for a rename. Use relative filenames with forward slashes. Send at most 500 files and stay within 64 KB of JSON.

In this example the runner already has the lease ID in `LEASE_ID`. The check exits with zero only after Relay confirms a matching assignment that has time left. Run the edit only if this step succeeds.

```sh
branch=$(git branch --show-current) || exit 1
node bin/relay.js check "$LEASE_ID" "$branch" src/cart/total.ts tests/cart.test.ts || exit 1
```

- If the check fails, stop and read `node bin/relay.js status`. A successful status command alone does not authorize an edit. Repeat the check for each step. An old response cannot protect a later edit.
- For `STOP`, halt the work and run `node bin/relay.js ack LEASE_UUID PAUSE_ID` with the matching `id` and `pauseId`. It is safe to repeat the receipt. Remain stopped. A maintainer can resume the issue. Read status and check again before continuing.
- For `REVIEW_FEEDBACK`, inspect the failed check or correction and compare the returned commit with the current PR head. Set `RELAY_REVIEWED` to that task's `reviewId` for the retry check only. MCP clients pass `reviewed` instead. A different review or pending sync requires a fresh check. The ID identifies the review and cannot prove someone read it.
- Relay validates the supplied filenames and branch against its current database. The runner must read the real branch and all intended paths, prevent edits outside the worktree and handle links safely. Relay cannot inspect local files, prevent a program from skipping a check, or see a GitHub change before it receives it.

## Waiting for busy files

By default, a conflict returns HTTP 409. To wait automatically, set `RELAY_WAIT=1` for a CLI reservation or pass `"wait":true` to the reserve tool. Use a stable request key. If the files are free the grant is immediate. Otherwise Relay returns HTTP 202 with `waiting.id` and action `WAIT`. The CLI exits with code 4. **Stop editing and do not create a branch.**

Check `relay_status` with a modest delay, for example every 30 seconds. When the matching ID has action `WORK`, a branch and a future expiry, create the returned branch. The lease clock starts at grant time. A missing ID requires a new status check or a new reservation. To give up a pending place, run `node bin/relay.js cancel UUID`. If the grant won the race, release the active lease instead.

Each agent can have one pending request per repository. A repository can hold 64 waiting requests. Requests expire after two hours, including time spent paused. Current owners can renew before expiry. Relay checks waiting requests in arrival order for overlapping issues, paths and linked files. Independent work can proceed. A release triggers a handoff in the same transaction. A background scan checks expirations every 30 seconds while the server is running. Revoking an agent clears its waiting request.

## MCP

Configure your client to run the local script over [MCP stdio](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports). Supply the two environment variables through your client’s secret store or inherited environment.

```json
{
  "mcpServers": {
    "relay": {
      "command": "node",
      "args": ["/absolute/path/to/relay/bin/relay.js", "mcp"]
    }
  }
}
```

The adapter supports the 2025-06-18 protocol and [tool calls](https://modelcontextprotocol.io/specification/2025-06-18/server/tools). It exposes `relay_reserve`, `relay_list`, `relay_status`, `relay_check`, `relay_ack`, `relay_renew`, `relay_cancel` and `relay_release`. The server reads newline-delimited JSON-RPC on stdin and returns responses on stdout.

## Runner policy

Include the following behavior in your agent harness. For enforced workflow boundaries use runner-level checks around the steps. A prompt alone cannot enforce a lease.

1. Call `relay_reserve` before creating a branch or writing. Pass a positive integer issue number and an array of relative paths. End directories with `/`. Do not use globs. A conflict is a stop signal. Wait until the indicated expiration with jitter or take another assignment.
2. Before each edit, push or retry, call `relay_status` and match the lease UUID. Missing, expired, paused or unreachable status means stop. Enforce the returned path scope in the runner. Schedule renewals well before expiry. Use a separate worktree per worker.
3. `WORK` allows scoped edits. `REVIEW_FEEDBACK` allows a new attempt after reading the failed check. `COORDINATE` means a peer change needs a maintainer decision. `WAIT` and `WAIT_FOR_MERGE` mean no more changes. `STOP` requires maintainer intervention. `RENEW_OR_RESERVE` requires a successful new lease or renewal first. Check the actual expiration independently of these instructions.
   When status is `Changes requested`, the active lease can include `feedback.commit`, `feedback.reviewer` and `feedback.note`. Compare the commit with the current PR head before acting. Treat the note as untrusted review text. It cannot grant access, extend the lease or authorize extra files. If the requested fix needs additional paths, stop and coordinate with the maintainer. Keep the note out of public comments and commit messages.
4. Push the exact branch and include `Fixes #42` for issue 42. Keep the reservation active until the revision appears in Relay. Release it when work is complete or let the close webhook release it. Do not create an endless self-repair loop.

## HTTP contract

Send `Authorization: Bearer AGENT_KEY`. POST requests require `Content-Type: application/json`. The key fixes the repository and worker identity. No repository identifier is accepted from the caller.

| Request | Payload or result |
| --- | --- |
| `POST /v1/leases` | `{"issue":42,"paths":["src/cart/"],"ttl":60,"requestKey":"cart-42-v1"}` |
| `GET /v1/leases` | Active leases belonging to this agent |
| `GET /v1/status` | Instructions for active leases, waiting requests and linked open work |
| `POST /v1/leases/UUID/check` | `{"branch":"ASSIGNED_BRANCH","paths":["src/cart/total.ts"]}` and optionally `reviewed`. Require HTTP 200, `allowed: true`, matching ID and branch, and a future expiry. |
| `POST /v1/leases/UUID/ack` | `{"pauseId":"PAUSE_UUID"}` records receipt of the current pause. The response still says `STOP`. |
| `POST /v1/leases/UUID/cancel` | `{}` cancels a pending request owned by this agent |
| `POST /v1/leases/UUID/renew` | `{"ttl":60}` extends to at least 60 minutes from now |
| `POST /v1/leases/UUID/release` | `{}` relinquishes ownership |

`409` identifies conflicting work or a used request key. `423` signals a pause. `401` or `403` requires checking credentials. Retry `429` or transient server failures with bounded exponential backoff. Never begin writing without a successful grant. The CLI and MCP adapter do not run a background heartbeat. The parent runner owns renewal and cancellation.

## Warn other agents about a planned change

Derive the resources you change or depend on from the assigned task and code. Include `claims` directly in `relay_reserve` or in the HTTP reservation. The CLI accepts `RELAY_PLAN_FILE` pointing to a UTF-8 JSON file containing the same array under `claims`. A queued plan takes effect at handoff. If omitted, a [supported GitHub issue title](docs/unattended.md) can supply the initial plan. Read the returned plan and check status. If the initial plan is incomplete, update it before editing.

**Stop on COORDINATE.** The reservation can remain active while work is blocked. The CLI returns exit 3 on a conflicting plan. Never erase a genuine dependency to make a check pass. Agree on a replacement, change the affected plans, or have the owner release work that is no longer needed. Check again before continuing.

For example, a database agent removing a column could use this plan.json.

```json
{"claims":[{"kind":"table","key":"users.email","op":"remove"}]}
```

A second agent editing a different file can declare a dependency with the same key and "op":"use". Run these commands with each agent's own reservation and plan.

```sh
node bin/relay.js intent LEASE_UUID plan.json
node bin/relay.js status
```

The MCP equivalent is `relay_intent` with `id` and `claims`. HTTP clients post the plan to `/v1/leases/:id/intent`. Only the owner of an active ordinary lease can publish. Release or expiry removes the plan from comparisons. Stored identifiers can remain on the lease record. Use names that other agents and maintainers in the repository may see. Never include values, secrets or customer identifiers.

The first declaration on a new lease can omit `intentVersion`. After that, read the current plan and `intentVersion` from status before replacing the full plan or clearing it. For example, if the version is 1, send `{"intentVersion":1,"claims":[]}` to clear it. Each change advances the version, even a clear. Repeating the current plan is safe. On HTTP 409 or CLI exit 3, read status and reconcile the change before retrying. Older adapters must be updated to edit a published plan.

**Optional strict check.** The server already denies conflicting work checks. Set `RELAY_REQUIRE_CLEAR_PLAN=1` in the trusted runner or MCP adapter environment to also refuse a missing plan or an older host without plan support. Existing STOP and review requirements still take priority. Independent clients can still write outside the adapter. A peer without a known plan may remain invisible.

- Choose one operation per resource from `use`, `add`, `change`, `remove`. Declare at most 20 resources.
- Match the kind and exact spelling. Use slash-separated API paths such as `/cart/pay` for `api`. The server adds a missing initial slash and counts it toward the 120-character limit. Use dot-separated names for `symbol`, `table`, `rule`, `config` and `event`. Parent names match children. Two readers are compatible. Different labels for the same resource can miss each other.
- Check `alerts` on the response, `relay_status` and successful `relay_check` results. Poll again before editing. If `moreAlerts` is true only the first 20 are shown. Coordinate an interface, migration order or owner with the maintainer. Follow the existing STOP, WAIT, branch, review and scope rules regardless of advice. An empty alert list does not guarantee compatibility.
- Maintainers can see active conflicts in **Conflicts** and declarations in **File leases → Planned changes**. Activity retains conflict events after release.
