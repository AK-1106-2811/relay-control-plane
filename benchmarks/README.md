# Do competing agents need Relay?

**1 January 2027 · Windows x64 · Scripted local comparison**

Relay missed two obvious duplicates that Agent Coord and Foremerge spotted before coding. Its most promising result was explaining why two plausible price changes could charge $81 instead of $90, without a test. Radar caught two different problems that Relay missed. These cases do not establish a general advantage or savings in tokens or engineering time.

## Before either agent edits

Each row uses two different task IDs. Except for the first row, the two agents request different files. A positive means the pair warrants coordination. A hit means a tool raised a specific signal, whether advisory or enforced. A dash means no such signal.

| Pair | Expected | Relay | Agent Coord | Foremerge |
| --- | --- | --- | --- | --- |
| Same file, different edits | Coordinate | Second denied | File denied | Medium |
| Same welcome email assignment, verbatim | Duplicate | — | Text | Medium |
| Invoice download button, similar wording | Duplicate | — | Text | Medium |
| Loyalty rewards versus points on purchases | Duplicate | — | — | — |
| Receipt versus proof of purchase | Duplicate | — | — | — |
| Both declare adding the same loyalty function | Coordinate | Both denied | Resource denied | Medium |
| Remove versus modify the same named function | Coordinate | Both denied | Resource denied | High |
| Sidebar versus payment logs | Independent | — | — | — |
| Translate the same email into French versus German | Independent | — | Text | Medium |
| Add distinct coupon and shipping functions | Independent | — | — | — |
| **Signals on seven positives** | | **3/7** | **5/7** | **5/7** |
| **Signals on three independent pairs** | | **0/3** | **1/3** | **1/3** |

The two paraphrase cases assume the same product, channel and acceptance criteria. A warning would justify a conversation. Their wording alone cannot prove duplication. Among the four text-only duplicates Relay caught 0/4 and the others caught 2/4 each. Agent Coord's measured word similarity was 1.00 and 0.83 for those hits, 0 for each paraphrase and 0.67 for the translation false alarm.

**What the agents actually received.** [The planning script](plans.mjs) feeds the same tasks and paths through native interfaces. Relay parses the title using `issuePlan`, reserves work and rechecks both workers after the second request. For the three rows with explicit named resources, it uses the supplied declarations. A denial only affects a cooperating client at its next check. Agent Coord uses real SQLite registrations, intent comparison, file and exclusive resource claims. Foremerge receives summaries plus file and applicable symbol scopes via its CLI. Its conflict severities and Agent Coord's text notices count as warnings. We did not test edit hooks or attempt a bypass. Relay [credits Foremerge](../THIRD-PARTY.md) for parts of its declaration matching.

## After both agents commit

[The branch script](branches.mjs) creates seven disposable Git repositories. Each has a base, two passing branches and a clean Git merge. We checked the four versions independently, then ran each tool on the same two branches. The first two result columns use code inspection alone. The last columns give both tools the same test for the project's rule.

| Pair | Expected | Relay review | Radar gate | Relay test | Radar test |
| --- | --- | --- | --- | --- | --- |
| Apply 10% off at checkout and again at payment | Broken | $81 warning | — | Failed twice | Failed |
| New required parameter, caller passes `"3"` alone | Broken | — | Argument count | Failed twice | Failed |
| Increase unit price and quantity beyond budget | Broken | — | — | Failed twice | Failed |
| Two Flyway database updates both numbered V2 | Broken | — | Version collision | Failed twice | Failed |
| Same clamp helper in two modules | Duplicate, works | Named both copies | — | Passed | Passed |
| Single discount plus rounding | Safe | — | — | Passed | Passed |
| Deliberately different retail and wholesale discounts | Safe | Possible conflict | — | Passed | Passed |

For the four broken combinations, **Relay flagged 1/4 from code alone and Radar flagged 2/4**. Relay separately found the copied helper. Counting that useful review finding makes it 2/5 for each, on different cases. Relay also raised one unnecessary warning on two safe pairs. Radar raised none. A duplicated helper can be worth reviewing even when its behavior is correct.

**With the supplied test, both identified all four broken combinations and passed the other three.** Relay's default comparison tested the base, each branch and the pair, then repeated each failing pair. Radar's explicit command ran against the combined version. This comparison does not assess automatic test selection. The SQL test checks version uniqueness, without running a database migration.

Relay used its pull request review function on real Git patches in both directions, without a hosted pull request. A generic request for human review earns no credit. Radar used `gate` for inspection and `merge-check --verify --allow-execution` for execution. Its two static failures named the underlying errors. A bare Python script initially produced execution errors instead of classified failures. Both tools were rerun using `python -m unittest test_pair`. A Windows directory alias also interfered with Radar, so the final run resolves the physical path. Setup errors are excluded.

## How to interpret the comparison

We compared stages separately. Radar's combined-branch tools were outside the two-agent task reservation exercise. We did not score Agent Coord or Foremerge as branch-pair analyzers. Foremerge can run registered checks on submitted work. Having a human merge the branches and supply that result would change the exercise. No omitted stage counts as a miss.

This is a small, deliberately selected set including examples familiar to both Relay and Radar. A script played both workers. We used no hosted model, live agent, GitHub enforcement, provider billing or production traffic. Repeating a failed test checks reproducibility, not independent sample size.

**Decision.** Test the value of actionable explanations on real review work before expanding orchestration. Replay previously unseen pairs with labels from two maintainers, including unflagged pairs. Compare Relay with an early-warning tool plus Radar. Measure extra correct catches, false alarms, avoided duplicate edits, actual billed tokens and reviewer minutes per accepted change. Keep recommendations advisory until the cost of stopping legitimate work is known.

## Reproduce

Run from the Relay root with project dependencies installed. Use trusted sources and binaries. The scripts execute local code and Git commands. Keep the output under ignored `tmp/`. No global setup, service credentials, database server or provider keys are needed.

| Tool | Tested source or binary |
| --- | --- |
| Relay | [f2953df](https://github.com/AK-1106-2811/relay-control-plane/commit/f2953dfdb08f6d30ed8bcaa7d9ff535038098c9e), embedded PGlite |
| Agent Coord | [359ae4d](https://github.com/v2matosevic/agent-coord/tree/359ae4d14d5b29cfd21f4fdfc4415d305da048be), package 1.10.0, source modules |
| Foremerge | [1.0.0](https://github.com/naw103/foremerge/releases/tag/v1.0.0), official Windows x64 executable |
| Radar | [723f519](https://github.com/Jake-Network/radar/tree/723f519bd3b40251b4f46095381cf397ab6066e4), 0.2.0-dev, built unchanged with Go 1.27.5 and LLVM MinGW 20261215, C support enabled |

The run used Node 24.21.0, Git for Windows 2.55.0 and Python 3.15.0. With the Agent Coord checkout, Foremerge executable and Radar executable available at the example paths, run these commands. Substitute the output folders printed by the first two scripts in the last command.

```powershell
node benchmarks/plans.mjs tmp/compare4/agent-coord tmp/compare4/forebin/foremerge.exe
node benchmarks/branches.mjs tmp/compare4/radar.exe python
node benchmarks/score.mjs tmp/plans-XXXXXX tmp/branches-YYYYYY
```

The branch script accepts optional case names after the Python command. For split runs, give [the scorer](score.mjs) all branch output folders after the plans folder. It checks case coverage, Git revisions, combined file trees and observed test counts. Python tracebacks from deliberately failing pairs are expected. Keep raw logs local.
