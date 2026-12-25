# Managed runs

A managed run is a single coding request that RELAY starts for an approved task. A registered agent or a person proposes the work. The host's configured coding model writes a draft. Registering a worker named after an editor does not give RELAY control of that editor.

## Try it without a provider

Start the local demo and open **Runs → New assignment**. Keep the sample discount task. Request approval, reserve the file, preview the example, start the simulation and review the proposed change. This uses a fixed sample response. Try a second agent on the same file. Approval shows the conflict. Stop the first run with a reason, then approve the second. Search **Activity log** for the eight-character run prefix. The second run reads its own starting version. It never inherits unmerged work.

## Set up a private pilot

1. Use a self-hosted live installation on a test repository. Back up the database and apply the additive schema by starting the updated service. Upgrade all workers, the web app and the connector together. Old workers do not know the managed policy.
2. Keep the existing GitHub App permissions. Read access to contents is sufficient. The service reads the issue, default branch, Git commit, [file tree](https://docs.github.com/en/rest/git/trees) and selected [file contents](https://docs.github.com/en/rest/git/blobs). It writes verification checks. Never give the coding model an independent GitHub token or existing checkout.
3. In the host secret manager set RUN_REPOSITORIES to a comma-separated list of GitHub numeric repository IDs. Set RUN_MODEL_URL to the full HTTPS chat completions URL without query parameters. Set RUN_MODEL_NAME and RUN_MODEL_KEY separately from the optional review provider. Use an approved service supporting JSON responses. Confirm data handling and spending limits before enabling it. Restart replicas with matching configuration. The public free profile, practice service, staging and Stripe plans do not enable this runner.
4. Register workers under **Agents**. An administrator can request work on their behalf. For automatic requests give the connector its own RELAY key. Keep keys out of prompts. Selecting local pull request review does not prevent a separate administrator-approved coding request from sending selected files to the coding provider.
5. Optional **Runs → Repository policy → Require managed runs** closes ordinary reservation routes and prevents ordinary proposals including forks from passing RELAY. First finish open reviews, release ordinary reservations and clear the waiting list. Recheck open proposals. Verify GitHub requires the RELAY check, preserve existing human approvals and CI, and review bypass permissions. Switching the policy off restores the ordinary rules. Existing managed assignments keep their controls.

## From request to review

Submit a task through Runs, the connector or the agent API. Example intent.json follows.

```json
{
  "issue": 810,
  "goal": "Apply a loyalty discount once",
  "plan": "Adjust the total calculation in the cart",
  "outcome": "A qualifying order of 100 costs 90",
  "paths": ["src/cart.js"]
}
```

```sh
node bin/relay.js request-run intent.json
node bin/relay.js run-status RUN_UUID
```

The equivalent agent calls are POST /v1/runs and GET /v1/runs/RUN_UUID or the MCP tools relay_request_run and relay_run_status. The key chooses the project and agent. Only that worker can read its decision with an agent key. An administrator makes decisions in Runs. A run status never authorises local edits.

| Stage | What to check |
| --- | --- |
| Requested | Read the goal, plan and expected outcome. Compare against other plans. Decline with a reason if they conflict. These fields are required text, not proof of correctness. |
| Approve & reserve | The normal task, file, linked-file and waiting-order rules apply. A conflict leaves the request pending with the reason. Retry approval after release. No automatic model call. |
| Preview files | Check the open issue and selected contents. Exclude secrets and private data. Only regular, non-executable UTF-8 files up to 32,000 bytes each are supported. Choose one to six existing files with simple paths. No hidden directories, links, new files, renames or deletions. |
| Start managed run | RELAY reloads the pinned revision and checks permissions. One model call receives only the goal, plan, expected result and selected text files. There is no shell, package installation or execution of generated code. |
| Pause or stop | Give the reason. Pause retains the reservation and any completed draft. Resume interrupted work by previewing and starting again. Stop releases files, removes draft contents and revokes the approved export. A downloaded copy cannot be recalled. |
| Review changes | Compare before and after. Reject the run if a change is wrong. The service rejects the entire response for malformed, duplicate or unlisted edits. No automated correctness guarantee. |
| Approve & download | A human downloads a standard Git patch. Inspect it in a clean worktree on the displayed starting commit and assigned branch. Test and push through your normal trusted workflow. Include Fixes #810 using the assigned issue number. |

In a clean checkout with the approved starting commit available, replace the uppercase placeholders below. Automatic line-ending conversion can change local text on Windows. These options apply to one command at a time.

```sh
git switch -c ASSIGNED_BRANCH STARTING_COMMIT
git -c core.autocrlf=false apply --check PATH_TO_PATCH
git -c core.autocrlf=false apply PATH_TO_PATCH
git diff
```

Check repository-specific line-ending rules. Keep the reservation active until the submission has been seen. The worker compares the starting commit and a fingerprint of the complete resulting file list, modes and contents. A changed starting version, extra edit or unapproved branch blocks the managed check. The existing issue and review gates still apply. If the default branch moves, prepare a new assignment. Previously seen exact revisions can finish review after natural expiry. Stopping explicitly withdraws approval.

## Operating limits and recovery

- Runs use server memory for input and a separate database record per assignment for draft text. This is logical isolation for text generation. No arbitrary program runs inside a container or virtual machine. A private clone, outside credentials or a separate agent process remain outside this boundary.
- The repository lock serialises decisions. A revision number rejects stale buttons and late responses. Network calls run outside database locks. Pausing requests cancellation locally. Other replicas recheck roughly every 1.5 seconds. A provider can still process a sent request. Its late result cannot become the current draft after a pause.
- Up to three pending requests per agent, 40 open assignments, four running and 100 starts per project per rolling 24 hours. Starts include failed attempts. Coding charges are separate from review budgets. The dashboard shows up to 60 runs, open ones first. Search the activity log for older decisions.
- Requests expire after 24 hours. Approval starts the normal reservation clock, capped by key expiry. Managed reservations cannot renew. A 90-second run timeout and a maintenance check for interrupted runs older than two minutes prevent automatic paid retries. Review failures and restart explicitly.
- The regular maintenance cycle checks expiry about every 30 seconds. Access checks do not wait for cleanup. Stopping clears draft text immediately. Expiry clears it on cleanup. Disconnect deletes managed runs. Issue numbers, paths, intent and decisions remain sensitive. Protect the database, downloads and backups. Avoid secrets in reasons and plans. Closed records without a reservation age out after 30 days. Records linked to a reservation follow its retention, including longer retention for open pull requests.
- For rollback pause the project, end outstanding managed assignments, disable managed-only mode and recheck. Remove the coding provider settings after ending the runs. Never run an old reviewer against active managed work.

## Design choices

[GitHub Copilot cloud agent](https://docs.github.com/en/copilot/responsible-use/agents) limits branch access and separates agent work from workflow approval. [Devin](https://docs.devin.ai/enterprise/deployment/overview) isolates sessions on separate machines. RELAY uses a smaller execution surface for this workflow. It reserves exact files before dispatch, previews the data leaving the project, gives the model no repository credentials and ties review to the approved resulting files. This avoids provisioning a machine per text edit at the cost of shell tools and autonomous test execution. These sources describe design precedents. No comparative performance claims have been tested.

Run the Node test suite, build the dashboard and run `node tests/runs-browser.mjs` with Chrome. The tests use local fixtures. Before production, exercise two real workers against a disposable private repository, check provider billing and cancellation, verify branch rules and confirm a new commit invalidates approval.
