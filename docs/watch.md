# Watch committed work from trusted local agents

Run one watcher in a repository where the agents share Git history, for example in separate Git worktrees. Use Node 22.16 or newer, a recent Git with `merge-tree --write-tree`, and a RELAY checkout with dependencies installed. From the project you want to test, replace the script path, branches and test command below.

```sh
node /path/to/RELAY/bin/watch.js --trust-local main pricing checkout --trusted-test node --test
```

**Trust every writer before starting.** This grants ongoing permission to execute code from those branches, including future commits and temporary combinations. Use a dedicated low-privilege environment without credentials or access to production. A temporary clone isolates files but provides no security sandbox. Tests can use the network, read environment variables and change files with your privileges. Git and RELAY environment variables are filtered. Other secrets may remain.

The watcher only selects explicitly named, direct local branches. It rejects tags, remote-tracking references, symbolic references, commit IDs and revision expressions. It never takes a command from a web request or fetches a pull request. Local names cannot establish authorship. Never point a watched branch at untrusted code, including by pulling or applying an outside contribution. Stop with Ctrl+C before changing who can update these branches.

## What happens

1. Choose one common base and two to five topic branches with distinct commits. Each pair should have that base as its exact common ancestor. Use short local branch names such as `team/pricing`. The watcher reads committed snapshots only.
2. Everything after `--trusted-test` is one executable and its arguments, passed directly without shell expansion. Choose a command that works in a fresh checkout within two minutes. Ignored dependencies and local configuration files are absent. RELAY does not install dependencies for the test.
3. RELAY checks immediately and polls every ten seconds while idle. A changed branch starts a new comparison. It tests the base and each branch separately, then each clean combination whose checks passed. A failing combination gets a repeat run. Changes during testing discard the result and trigger a retry on a subsequent poll.
4. Review the terminal for the failing pair and test output. The latest completed report replaces the previous JSON file atomically. Open that file in **Conflicts → Local branch comparison**. Run `git rev-parse --path-format=absolute --git-common-dir` and look for `relay-watch.json` in that directory. Run one watcher per repository, shared by all linked worktrees. The file contains results and revision IDs, excluding test console output and command arguments. Reopen it to refresh the tab.

If a comparison cannot finish, the last complete report remains. Check its `checkedAt` timestamp and revision IDs before acting. Oversized reports may exceed the viewer's limits. Narrow the branch set or changes and retry.

Add `--once` before `--trust-local` for a single check. Exit code 0 means pair tests passed, 1 means investigation is needed, and 2 indicates a setup or execution error. Dependency links and test-change notes are advisory. The continuous watcher keeps running after failures. It does not stop an agent, upload results, change a branch, or block GitHub merges.

## What a test can establish

Suppose two new discount functions return 90 and 80 for the same basket. A test asserting agreement when both exist can catch that difference. If the functions are intentionally different, choose a test for the actual rule instead. Passing tests only cover what they exercise. The watcher cannot infer that the functions must agree or identify every interaction involving three or more branches.

## Optional pre-push guard

To pause local pushes automatically, use the same branch list and test command in a Git pre-push hook. Install RELAY outside the watched worktrees so changing branches cannot change the hook code. Confirm that `node` is available to Git.

First check `git config --get core.hooksPath`. If that setting is empty, find the default location with `git rev-parse --git-path hooks/pre-push`. If the setting is present, use the configured hooks folder. **Preserve any existing hook.** Only create the following executable file named `pre-push` when the location is unused. On Unix run `chmod +x` on that file.

```sh
#!/bin/sh
exec node "/path/to/RELAY/bin/guard.js" --trust-local main pricing checkout --trusted-test node --test
```

When another hook is installed, integrate this command through your hook manager. Both checks must receive the full original Git input and a failure in either must stop the push. Simply appending a command after a hook that already consumed standard input will skip the new check.

The guard reads Git's proposed updates and checks the shared report. It never runs your tests. It verifies the exact ordered branch list, every current local commit, the proposed tips, the test command fingerprint, and successful standalone and pair results. The fingerprint covers literal arguments only. Changing the contents of an external test script or the runtime requires a fresh watcher run. Freshness is based on commit IDs, with no time limit.

- All listed branches, including the base, must be pushed to matching branch names. Deletions and renames involving those names stop. Push unrelated branches separately if a mixed push is blocked.
- Missing, stale, malformed, incomplete or failing evidence stops the entire push. Check the named pair or branch in the terminal. Fix the issue, wait for the watcher, and retry. Use `--once` on the watcher to regenerate an unchanged report.
- A local hook can be bypassed or edited by someone with checkout access. Reports are unsigned and do not verify the remote state. This is a coordination check for trusted agents. Server-side review requirements and branch protection remain separate.

## Automatically send results to the dashboard

For a connected repository, give one dedicated reporting agent a temporary key. Set RELAY_URL to the trusted Relay HTTPS origin and RELAY_TOKEN through the runner's secret settings. Anyone with this agent key has the normal capabilities of that agent. Use an isolated trusted runner and keep credentials out of prompts, Git and command arguments.

Use the exact assigned branch names in place of the example names. Both topic branches must have active ordinary reservations in the same Relay workspace.

```sh
node /path/to/RELAY/bin/watch.js --report --trust-local main relay/11-example relay/12-example --trusted-test node --test
```

Place --once before --report for a one-time run. Leave --report out of the pre-push hook. The watcher sends only branch names, commit IDs and outcomes. It excludes commands, logs, patches and filenames. Continuous delivery retries on the next poll, replacing unsent evidence when newer results are ready. If the report is rejected, check the local terminal for expired reservations, a revoked key or the wrong host.

Conflicts shows the latest submitted result per reporting agent, including revision prefixes and receipt time. Use one reporting identity per watcher. Compare the commits with current branch tips before relying on a report. Activity retains changes for 30 days. The dashboard treats reports as information from the runner. They cannot approve a PR or grant work permission.
