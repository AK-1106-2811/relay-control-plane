# Reviewing pull requests in Relay

[Project overview](../README.md) · [GitHub setup](github-setup.md) · [Review a conflict](unattended.md#on-each-eligible-proposal)

## Choose how your team reviews work

**Local checks are free.** A hosted installation can offer an optional monthly AI subscription for each repository. The [billing guide](../BILLING.md) covers Stripe test mode, how requests are counted, cancellations and recovery. A self-hosted installation can use its own provider without enabling Stripe.

Each connected GitHub repository is a separate workspace with its own agents, reservations, settings and review history. Choose a method when connecting the repository. Change it later under **Settings → Repository verification**.

| | Local checks and team review | AI-assisted review |
| --- | --- | --- |
| What Relay checks | Reservation, issue reference, scope, shared files, matching helpers, supported calculations and changed interfaces | The same initial checks, plus model assessment of issue requirements and competing behavior |
| Who checks whether the change solves the issue | A person inspects the diff and tests, then records a review note | The host's configured model evaluates each review batch |
| Data sent to a model | None | Reserved patches, paths, PR titles and descriptions, and linked issue text |
| What happens when the evidence is incomplete | The check stays red and confirmation is unavailable | The check stays red. Service failures retry automatically. |

**Local** means processing on the Relay server. The server still reads GitHub data and writes checks. A shared file or identical set of changed lines can be a false positive. Local analysis can miss two different implementations of the same idea. Compare the proposals and run CI. Open **Pull requests → Needs review**, inspect the issue, files and other proposals on GitHub, enter a specific note, then choose **Confirm review and recheck**. Relay checks the revision again before publishing success. A change to the issue text, head, base, peer revisions or review policy requires another review.

## Resolving an overlap

**Local overlap** stays red until resolved. Relay ignores common static imports in JavaScript, TypeScript and Python and standalone JavaScript directives such as `'use client'` when comparing edits across files. Shared paths still count. Similar arithmetic and some discount calls prompt a warning. [Test trusted branches together](team-pilot.md#compare-your-own-branches-locally) to check what happens when both changes run.

If the changes can safely coexist, open the **Overlap** report. An administrator or authorized team reviewer other than the PR author can inspect all related proposals, enter a 10–500 character explanation and choose **Override overlap and recheck**. The decision covers only that PR and the current comparison. Each peer needs a separate decision. Relay keeps the evidence and note in the report and leaves the note out of the GitHub check. Incomplete comparisons, Git merge conflicts, holds and required AI checks cannot be overridden this way.

## Who can review

**Team access** starts off. An administrator can enable **Settings → Team access** to give users with GitHub write permission a review inbox. They can read reports and notes and review another author's eligible proposal. Only administrators can manage policy, agent keys and reservations. GitHub permissions come from the [user installation repository list](https://docs.github.com/en/rest/apps/installations#list-repositories-accessible-to-the-user-access-token) at sign-in. Refresh access after membership changes. Sessions last up to 15 minutes. Switching off team access immediately denies new reviewer requests. Changing team access or review mode clears previous confirmations and queues a recheck.

**Independent review** is a separate setting under **Team access**. By default administrators can confirm their own reserved work. Enable **Require a different reviewer for every pull request** to require a different GitHub account, even after a passing AI check. An AI failure or missing evidence still blocks confirmation. Allow GitHub writers to review or make sure a second administrator is available. Relay compares the GitHub PR author and reviewer IDs. A shared bot account cannot identify which person wrote the patch. Keep GitHub branch rules and independent approvals in place when required by your team.

## Requesting a correction

A reviewer can choose **Request changes**, describe the expected result, and select **Send change request**. For example, “Add a test showing the cart total stays zero when the cart is empty.” The current commit stays blocked. Relay shows the note to workspace reviewers and administrators and returns it to the assigned agent with an active reservation. It leaves the note out of GitHub checks and AI prompts. For an ordinary contribution, contact the author separately.

The request stays in effect if the issue, peer proposals or settings change. A new commit starts another assessment. The original reviewer or an administrator other than the author can withdraw the request. Withdrawal triggers another check and invalidates older review forms. Relay decisions affect its own check and do not submit GitHub reviews or merge code.

## Upgrading a server

Repositories without a recorded policy default to local review after an upgrade. Back up PostgreSQL, restart the service to apply the additive schema, select a method and run **Recheck all** before relying on the checks. Changing the configured model name or endpoint puts AI verification on hold until an administrator approves the new provider or chooses local checks. The separate hosted Git practice pilot keeps its lesson rules.

## Drafts and review costs

On a connected project, **Settings → Repository verification → Compare drafts only when ready** keeps drafts blocked and defers comparing them until they are ready. Leave it off for early warnings. Saving a policy change clears existing approvals. A new ready proposal or an edit to a ready proposal still triggers fresh review. Separate reviewers can submit decisions together before the worker starts, with a full recheck before publication. **AI usage and limits** shows provider-reported review tokens and how many requests included counts.

See the [scripted team pilot](team-pilot.md) to compare the two draft policies on disposable data.

## Finding a decision in the activity log

Administrators can open **Activity log**, choose the last 24 hours, 7 days or 30 days, and search the event messages. For example, enter `#244` to find messages containing that text. The search ignores case and treats punctuation literally. Choose an event type and press **Apply**. The list shows 50 matches at a time, most recently recorded first. **Refresh** includes newer activity. **Reset** restores all types and the 30-day range.

**Export all matches** downloads a JSON array for the entire filtered result, including pages you have not opened. The log shows local times and the file uses UTC. The server reads 500 rows at a time and rechecks the session and installation between batches. If the session ends, access changes or matching events age out, refresh the search and try again after regaining access. Store the file privately. It can contain repository names, file paths, issue titles and user names. Exports cover the current workspace. Previously disconnected workspaces stay in their separate archive.
