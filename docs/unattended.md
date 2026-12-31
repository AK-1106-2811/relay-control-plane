# Unattended coordination

Use separate agent identities and Git worktrees in a private test repository. Keep the normal reservation and check requirements in [the runner guide](../AGENTS-GUIDE.md). Give each worker its assignment and the goal. The worker derives its shared resources and checks Relay without asking a person to write a plan. Only clients that call Relay and obey its result can be stopped.

## Before editing

1. An agent reserves paths and an issue. Its MCP tool description asks it to include planned operations and dependencies. Explicit claims win. Queued claims activate only on handoff. When choosing among approved tasks, Relay prefers a file-free task with no plan conflict. If every file-free choice conflicts, it reserves the first one and requires coordination.
2. Without explicit claims, Relay looks for a matching GitHub issue event received in the last 30 days. For example, opening **Remove rule shop.tax** and **Use rule shop.tax in checkout** supplies opposing plans for different files. Two reads can coexist. A write, addition or removal affecting the same resource or a parent causes a conflict.
3. The next work check for either active worker is denied. A reservation can still exist. In **Conflicts**, review both issues, the operations and the recommendation. An agent can update a corrected plan with the current intent version. A maintainer can release an obsolete reservation. Run a fresh check before editing or pushing. Activity keeps the original collision after it clears.

### What the title reader understands

The issue title must begin with a supported verb followed by an optional “the”, a resource kind and one identifier. Examples include “Delete endpoint /cart”, “Call function calculate”, and “Update table users.email”. Use remove/delete/drop, use/call/read, change/update/modify or add/create. Resource kinds are rule, function, symbol, table, API, endpoint, event and config. Function maps to symbol and endpoint maps to API. Identifiers are case sensitive. Keep them free of secrets and personal information.

The reader uses issue open, edit and reopen events from the connected installation. It retains the normalized identifier, operation and ordering metadata, without copying the full title or issue body into the plan cache. Closed or deleted issues clear cached plans. No backfill runs. Events arriving after acquisition do not rewrite an active plan. Read the assigned plan and correct stale or incomplete assumptions. If no plan exists, ordinary path checks still work. The local adapter can also require a plan with RELAY_REQUIRE_CLEAR_PLAN=1.

## On each eligible proposal

GitHub delivers the pull request event. The worker reads changed lines for eligible peers in this workspace, updates both affected checks and records evidence in Activity. A connected worker that checks again sees COORDINATE on overlap. No special test prompt or external model is needed for these examples.

| Example | Automatic result |
| --- | --- |
| Same named discount functions multiply by 0.9 and 0.8 | Overlap with modeled outputs of 90 and 80 for input 100 |
| Checkout and payment each multiply by 0.9 | Possible double discount with a conditional result of 81 |
| Same short clamp helper inside different additions | Overlap with both locations |
| A directly imported function now requires two parameters and a peer calls it with one | Possible interface conflict with provider and caller locations |
| A supported equality assertion disappears or a test is skipped | Warning for review |

These comparisons model simple Python and JavaScript-family edits. They do not execute a repository. Calculations require simple one-input returns and decimal constants. The double-discount example recognizes named checkout or discount stages paired with payment or charge. It does not establish call order. Helper matching is limited to simple returns. Caller analysis needs a visible named import and a changed call in the patch. Dynamic dispatch, complex syntax, unchanged lines outside hunks, multiple same-named functions and renamed policies can be missed. Test heuristics can miss weaker replacements or flag valid changes. A finding is a reason to investigate. Different business policies may justify different results.

For a genuine conflict, coordinate changes or pause one proposal using the existing review workflow. For an intentional difference, an eligible independent reviewer can explain and override a complete local overlap for the current revision. Each peer needs its own decision. Existing review requirements still apply. A new head or changed comparison set requires rechecking.

## When a real combined test is needed

[Configure a trusted watcher](watch.md) once per local branch set. It tests committed work on change, can report outcomes automatically and can guard a local push. Only run trusted code. A reported pass never makes a GitHub check green. An active worktree outside the watcher, a client ignoring checks or a bypassed hook remains outside these controls.

## Release verification

This update adds issue_plans, watch_reports, leases.issue_inferred and waitlist.claims. Use the normal backup and migration process. After deploying, run **Recheck all** on existing projects so old reviews are evaluated under the new rules. Old approvals cannot be reused by the new assessment. Verify the Issues and Pull requests event subscriptions. Test an actual failing pair, a corrected revision, an independent review and a non-bypass GitHub account on a protected test branch. Require the Relay check in GitHub before relying on merge enforcement.
