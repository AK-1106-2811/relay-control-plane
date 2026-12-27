# Is Relay worth a team's time?

**Start with one maintainer and two active branches.** A developer using the same coding tool twice can test this. The buying question is how much time or review spend they lose when independently correct changes interact. Ask to see the last incident before showing the demo.

## Why this experiment

[GitHub already manages agent sessions](https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/manage-and-track-agents). [CodeRabbit describes incremental review](https://docs.coderabbit.ai/reference/glossary). [GitHub merge queues](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) and [GitLab merge trains](https://docs.gitlab.com/ci/pipelines/merge_trains/) test combined work in queue order. Projects such as [Braidkeep](https://github.com/rakib-nyc/braidkeep) and [conflict-check](https://github.com/Cipher-08/conflict-check) also target parallel agents. These feature descriptions give us comparisons. They establish neither demand nor superiority.

Our testable advantage would be telling a maintainer **which pair to investigate before queuing work**, showing a repeatable failing test and avoiding AI review of drafts that change repeatedly. The two features can be evaluated separately. [Anthropic's coordination research](https://www.anthropic.com/research/multi-agent-governance) gives a reason to count the process overhead. [METR's experiment update](https://metr.org/blog/2026-02-24-uplift-update/) explains why task selection matters. Neither measures Relay.

## Try it without a team

From the Relay checkout with dependencies installed, use Node 24 and modern Git with [merge-tree --write-tree](https://git-scm.com/docs/git-merge-tree).

```sh
node --test tests/compare.test.js
npm run pilot -- 12 --strict
npm run pilot -- 12
```

The first command creates a disposable Git repository. A payment change and a checkout change each reduce 100 to 90. Each passes the rule that the total must be at least 90. Git combines them cleanly. Together they return 81 twice. A documentation branch passes alongside each. The suite also checks a textual conflict, a broken individual change and preservation of uncommitted work. A passing test suite means the detector found the planted failure.

The other commands run the actual review worker against a temporary database. Workers, GitHub and provider replies are scripts. The model stub returns independence. This measures requests and behavior, never model accuracy. The optional size is 2 through 30 ready proposals, plus one draft. Strict mode includes drafts in peer comparisons. The other run enables deferral. Neither uses customer accounts, model credits or network calls.

## Compare your own branches locally

From a trusted target checkout, point Node at Relay's script. Supply a common base commit followed by two to five independent local branch names or commit IDs.

```sh
node /path/to/relay/bin/compare.js main payment checkout docs
node /path/to/relay/bin/compare.js main payment checkout docs --trusted-test node --test test/cart.test.js
```

- The first command checks mergeability only. The second runs the specified executable on the base, each branch and each clean pair whose individual controls passed. Relay repeats a failing pair once. The command runs directly without shell expansion. Test logs go to standard error and the JSON summary goes to standard output.
- Each checkout is temporary and contains committed files. No dependency installation, generated assets, local settings or submodule checkout is provided. Use a self-contained test or a trusted test runner that supplies its own dependencies. Each invocation has a two-minute timeout. At five branches, allow for six controls, ten pairs and up to ten repeats.
- **Only run trusted code.** A temporary clone is not a sandbox. Tests have your operating system privileges, network access and ordinary environment variables. Use a disposable, isolated environment with no credentials. Never wire arbitrary fork code into this command. The server never runs it automatically.
- A failed base stops the experiment. A failing individual branch needs attention first. A conflict means Git could not combine the changes. Two failures together identify a suspect pair. Check the actual error for setup problems, flaky tests or changed test definitions. No finding proves that a combination is safe. Three-way interactions, unpublished edits and missing test coverage are outside the experiment.
- Require an exact common merge base for each pair. With stacked branches or newer common ancestors, split the comparison. The command reports exit 0 for clean requested checks, 1 for findings or an invalid baseline and 2 for execution errors. Review the outcome field before interpreting a clean result. Branches are pinned to the printed commits. Rerun after they change.

### Optional faster comparison

Signed-in users can download **relay-compare.mjs** from **Quick start**. Use the downloaded path in place of bin/compare.js. If the base and both exact branch commits already passed the same tests, run the combined test first.

~~~sh
node bin/compare.js --screen main payment checkout --trusted-test node --test test/cart.test.js
~~~

A passing pair skips the standalone controls. A failing test triggers the base and individual checks before Relay repeats a suspect combination. Controls are shared across failed pairs. Inspect the result for skipped tests. A successful screen alone cannot certify either input. Use an isolated trusted checkout without credentials. The hosted dashboard never runs branch code.

Local review can flag simple JavaScript, TypeScript and Python expressions such as `price * 0.9`, `total - total * 0.1` and `total *= 0.9`. A call like `applyDiscount(total)` alongside a reduction is a weaker clue. Relay cannot see what the helper does from its name. Test the actual checkout path and assert the final price. Two separate previews could each display 90 correctly while two sequential reductions would charge 81. Record what you tested when reviewing the proposals.

## Scripted results on Windows

With three draft pushes followed by marking the draft ready, the same build produced these simulated AI request counts. Both policies recheck the ready change. Counts exclude the initial warm-up, setup and the final planted duplicate.

| Other ready proposals | Include drafts | Wait until ready | Approvals kept during a draft edit with deferral |
|---:|---:|---:|---:|
| 4 | 17 | 5 | 4 |
| 12 | 49 | 13 | 12 |
| 24 | 97 | 25 | 24 |

The underlying API still fetches open proposals. Pair checks cost compute. Fewer requests do not imply the same percentage of token, time or billing savings. The initial 51f2fcc trial also exposed an unintended pause after repeated draft commits. This is why the table compares both policies on the corrected build.

## Test on a real team

1. Find one maintainer with a recent cross-branch incident and a usable test suite. Get permission. Start with two known historical failures and two clean pairs. Label them before inspecting Relay. Keep ordinary CI and review rules in place. Never require the new command for merging during this trial.
2. For the next ten eligible branch pairs, include clean work and abandoned tasks. Alternate normal review and review with the pair report. Use comparable task sizes and the same team and tests. Record time actively reviewing, fixing and operating Relay separately from waiting on builds. Compare against their current merge queue if they use one.
3. Test draft deferral separately in a disposable connected repository. Changing verification settings clears existing approvals. In **Settings → Repository verification**, choose **Compare drafts only when ready**. A draft stays blocked and conflicts involving it may surface later. Marking it ready reopens affected checks. Even a single edit to a ready proposal can still invalidate other approvals. Leave deferral off if earlier warnings matter more.
4. Record the change in provider-reported counts before and after each matched run. **Settings → AI usage and limits** covers the last seven UTC dates. It sums valid `usage.prompt_tokens` and `usage.completion_tokens` reported with completed AI reviews. Missing counts, failed responses and coding sessions are outside these totals. Check coverage and collect agent-side usage separately. Leave unknowns blank. Do not compare overlapping windows, different models or partial totals as if they were equivalent.
5. Use an anonymous row per task. Keep results off GitHub. Do not copy code, prompts or customer identifiers.

```csv
pair,workflow,finished,active_review_min,active_fix_min,relay_admin_min,waiting_min,ci_min,review_input_tokens,review_output_tokens,requests_measured,requests_total,agent_tokens,confirmed_fault,false_alarm,missed_fault
```

**Decision rule for this small pilot.** Continue only if the team wants to keep using it, active minutes including overhead fall for comparable completed work, and the known failures are still caught. Check completion rates, waiting time, missed faults, total model spend and CI overhead before scaling. If only deferral pays off, keep that feature independent. If the team rarely encounters costly collisions or its queue already solves them, stop expanding the orchestration product for that audience. Ten pairs are a feasibility check, not market validation.

## Inspect dependencies and tests locally

From a full RELAY checkout with development dependencies installed, run the following in the target Git repository. Substitute the absolute path to RELAY and use a common ancestor and two to five distinct branches.

```sh
node /path/to/RELAY/bin/inspect.js main provider consumer > comparison.json
```

This runs the same merge checks as compare.js and reads committed source without loading project modules. To run tests as well, use only trusted code in an isolated checkout without secrets. For example, append `--trusted-test node --test` before the redirect. Existing exit codes apply. A finding alone does not fail the command. A suspected integration failure can still produce a useful report with exit code 1.

Open **Conflicts → Local branch comparison** and choose the UTF-8 JSON file (up to 1 MiB). The viewer also accepts the existing compare.js report. It compares branch names and head commits to current proposals. A matching head says nothing about the base, authenticity or test quality. The browser keeps the report in memory. It cannot grant approvals. Keep reports outside version control as they contain internal names and paths.

The extra analysis checks changed JavaScript and TypeScript files on both sides. A warning links a changed or removed export to a potential caller in a file changed by the other branch. Inspect the named line, agree on the interface and run the relevant tests again. Relative ES imports and common literal require patterns are supported. Dynamic imports, re-exports across multiple modules, path aliases, shadowed names and unchanged callers can produce misses or false alarms. Test file hints count common assertions, skipped or exclusive tests and calls to clocks, timers or random numbers. Review the diff before drawing conclusions.

The inspector compares skipped tests and assertions within named tests and suites. It can flag a newly skipped test even when a different test resumes, literal skip options, and a direct equality check replaced by a range comparison. Renamed or generated test names and custom assertion helpers can cause false alarms or missed changes. Review each hint against the diff.

The scan has per-branch limits of 80 source files and approximately 5 MB with a 300,000 character file limit. Inspect skipped files, parse failures and omissions. Other languages receive only the standard comparison. At most 50 caller matches per pair are displayed. A clean merge alone tells you nothing about runtime behavior.
