# Relay product brief

## Who would use this first?

Start with a maintainer running two or more coding sessions in one tested repository. One developer using the same tool twice qualifies. Look for teams who can point to a recent broken combination or repeated review costs. Start with the [local trial](docs/team-pilot.md) on branches they already have. Keep the GitHub App, reservations and managed assignments optional for this first experiment.

The immediate question is whether Relay can identify the pair that needs attention earlier and reduce repeated review work without hiding failures. Pause expansion of managed execution until a team measures that benefit. The local comparison is a diagnostic tool. It does not publish GitHub checks or issue instructions to running agents.

## How a working day looks

1. A maintainer chooses local checks or an approved AI provider for the repository. Each agent gets its own key. First contact shows which workers have actually reached Relay.
2. Blue reserves a folder for an issue. Gold asks for a file inside it and joins the waiting list. A third agent working on a different folder can begin immediately.
3. Blue opens a PR. Relay checks ownership, the linked issue, changed paths and competing proposals. Local mode asks a person to check behavior and tests. AI mode can compare different implementations with the issue requirements.
4. After release, Gold receives a branch and a time-limited reservation. The runner must see `WORK` before editing. A change to the competing proposals prompts a fresh assessment.

Start with a test repository and select whether ordinary branches and forks can request independent review. The [deployment guide](README.md#live-deployment) covers the remaining limits around forks, large patches, connectivity and the merge queue.

## What is already available?

[MCP Agent Mail](https://github.com/Dicklesworthstone/mcp_agent_mail) provides identities, messaging and advisory file reservations. [Agent Coord](https://github.com/v2matosevic/agent-coord) combines local locks, duplicate-work detection and pre-edit hooks. [Jinx](https://arxiv.org/abs/2612.07624) compares agent PRs with open PRs and explains suspected duplicates. [MergeGate](https://github.com/loophalt/mergegate) offers deterministic PR triage and competing-change detection. These are useful baselines for a pilot.

There is evidence that repeated attempts can consume resources even when each run exits normally. [Looper issue 324](https://github.com/nexu-io/looper/issues/324) describes a recurring fixer that failed to resolve review threads. [A second maintainer report](https://github.com/fullsend-ai/agents/issues/1959) describes a review cycle where work added to resolve a finding attracted new scope concerns. A [study of unmerged agent PRs](https://arxiv.org/abs/2601.15195) identifies duplication and misalignment among multiple causes. These sources motivate an experiment. They do not establish market size, willingness to pay or a guarantee of novelty.

## Product hypothesis

A team will value a maintainer’s decision more if it changes the next agent run. Relay gives that decision three effects.

1. **Resolve the current collision.** Compare both revisions, identify files that exist only in the proposed paused change, and choose a lead. Unique files indicate where to look. They cannot establish that unique behavior is preserved. Check the patches and tests before closing anything.
2. **Stop a repeated attempt.** The paused issue loses renewal rights. The worker sees a STOP instruction on the next status call. A separate control pauses after three successive distinct failing revisions in the same review category. It does not count retries of the same commit or provider outages. A job that stops itself before making another commit requires the runner’s own timeout.
3. **Prevent recurrence.** A maintainer can link two files from the actual reviewed patches. A future claim on one blocks a concurrent claim on the other, including parent folders, even when Git sees no common paths. This is a reversible policy chosen by a person. Relay never silently expands a reservation from a model guess.

The expected tradeoff is reduced repeat work at the cost of occasionally blocking independent tasks. Start with a few confirmed relationships. Remove rules when the underlying code changes. Pausing a PR does not remove it from peer comparisons. Close or revise the conflicting change on GitHub to trigger a fresh assessment.

## How to judge the pilot

Use one test repository and one team. Compare two similar periods with the same review policy. In the first period, record candidate conflicts and manually adjudicate them. In the second, use explicit pauses and linked-file rules. Use new task IDs to distinguish a single agent retrying many times from multiple independent tasks.

| Question | Measurement |
| --- | --- |
| Did the gate catch real conflicts? | Review a sample of flags and unflagged pairs. Count confirmed duplicates, contradictions, false positives and misses. |
| Did work stop after a decision? | Compare the pause and receipt times in Conflicts with the last push on that branch. Look for a changed commit in Relay activity. Verify actual behavior in the runner logs. |
| Did a learned rule help? | Inspect each linked-path rejection and ask whether both changes could safely proceed. Retire overly broad rules. |
| Did the team ship faster? | Compare median and tail time from first PR to accepted merge, plus human review minutes and reruns per accepted change. |
| Is it economical? | Divide actual provider charges and hosting expenses by accepted changes. Track calls per repository and queue age. |

The demo collision counter counts refused requests, including retries. It does not estimate tokens, money or hours saved. Administrators can search and export matching events from the last 30 days. For a longer pilot export before the oldest events expire and keep GitHub and runner logs separately. Receipt times show when Relay heard from an agent. Use GitHub to verify when a push occurred.

## Commercial scope

Small teams can use local checks, reservations, the waiting list and team review for free. An optional monthly subscription adds an allowance of AI requests for one repository. Administrators can lower the daily limit. The original payer manages invoices and cancellations. See [billing operations](BILLING.md) for setup and remaining validation. Pricing, allowance size and live activation are operator choices. Enterprise identity federation and contractual service levels remain outside this build.

## Local validation

In both Windows runs, 300 requests competed for the same files and exactly one succeeded. A separate burst of 300 simulated GitHub events left one pending repository synchronization containing all 300 updates. Each run used 20 concurrent callers. The last column gives the time within which 95% of requests finished.

| PostgreSQL | Workload | Total time | 95th percentile |
| --- | --- | --- | --- |
| 19 | 300 overlapping reservations | 1,607 ms | 387 ms |
| 19 | 300 GitHub events | 638 ms | 65 ms |
| 17.12 | 300 overlapping reservations | 886 ms | 134 ms |
| 17.12 | 300 GitHub events | 297 ms | 31 ms |

These are separate smoke tests. The runs used different builds and cannot isolate the effect of the database version. `tests/burst.mjs` invokes transaction handlers directly. It excludes HTTP, GitHub, model inference, network latency and hosting limits. Production capacity still needs measurement.
