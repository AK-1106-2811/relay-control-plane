# <img src="public/icon.svg" width="34" height="34" alt=""> Relay

**Coordinate coding agents working in the same GitHub repository.** Relay lets agents reserve work, flags changes that can break each other, and gives reviewers a GitHub check they can require before merging.

[Try the demo](#try-the-demo) · [Connect an agent](AGENTS-GUIDE.md) · [Review a pull request](docs/review.md) · [Explore the code](docs/README.md) · [Self-host Relay](docs/github-setup.md)

## Two agents, one discount

An order costs $100 before a single 10% discount. Blue adds the discount to the cart. Gold adds it at payment. They edit different files, each change passes its tests, and Git merges them cleanly. What does the customer pay?

| Changes in the order | After cart | After payment | Expected |
| --- | ---: | ---: | ---: |
| Blue alone | $90 | $90 | $90 |
| Gold alone | $100 | $90 | $90 |
| Both together | $90 | **$81** | $90 |

Relay can flag a possible second discount by reading the changes. A local test can then run both branches together to show whether the second discount actually happens.

## Try the demo

From a fresh checkout, use **Node.js 24** and npm. The walkthrough needs no GitHub account, database setup or model key.

```sh
npm ci
npm run build
npm exec --offline -- vite preview --host 127.0.0.1
```

Open [the interactive walkthrough](http://127.0.0.1:4173/demo.html) or add `/demo.html` to the local address printed by Vite. Choose **Keep cart discount** to restore the $90 total. Then try a file handoff and find the two agents about to email the same receipt. These scenarios use simulated agents. Stop the preview with Ctrl+C.

### Reproduce the failure with real Git branches

With dependencies installed and Git 2.38 or newer, run this from the project root.

```sh
node --test tests/compare.test.js
```

Look for **`failed together twice`** in the output. The [test](tests/compare.test.js) passes when it reproduces the $81 charge twice in a temporary repository. [Compare your own trusted branches](docs/team-pilot.md#compare-your-own-branches-locally) when you have a test for your team's rule.

### Run the dashboard

After the install and build above, start the dashboard with the default demo settings. On Windows, [Start demo.cmd](Start%20demo.cmd) can install missing dependencies, build and start the dashboard for you.

```sh
npm start
```

Open [the local dashboard](http://127.0.0.1:4310) and choose **Conflicts → Compare fixes**. Here the two proposals rotate the same login token. [Pause one and link the files](docs/local-demo.md#pause-a-competing-change) to prevent a repeat. The dashboard uses the real Relay API with sample data that resets on restart by default. Keep this server private to your machine.

## How Relay coordinates work

1. **Reserve work.** Give each agent a separate identity and branch. If a file is busy, the next agent can [wait for a handoff](AGENTS-GUIDE.md#waiting-for-busy-files), [reserve a different function](AGENTS-GUIDE.md#two-agents-in-one-file) or [take another approved task](AGENTS-GUIDE.md#start-an-independent-issue-when-the-first-one-is-busy).
2. **Check the plan before editing.** One agent might remove a rule another needs. Relay compares [declared plans and supported issue titles](docs/unattended.md#before-editing) and can deny both agents' next work checks even when their files differ. Each runner must check and obey the result.
3. **Compare open pull requests.** Hosted checks inspect changed lines for duplicate helpers, conflicting calculations, changed function arguments and weakened tests. [See examples and limits](docs/unattended.md#on-each-eligible-proposal). To execute code, use the [local watcher and optional pre-push guard](docs/watch.md) only on branches whose writers you trust.
4. **Resolve the conflict.** Inspect the evidence, pause competing work or [request a correction](docs/review.md#requesting-a-correction). Relay rechecks the revised proposal. GitHub enforces required checks through branch rules. Relay never merges code.

## What has been tested

In a supervised trial on 31 December 2026, two Codex workers used the [released build](https://github.com/AK-1106-2811/relay-control-plane/commit/81950545d547b928cf52d403d2fe77731835c04e) with a private GitHub repository. Relay handed off a busy file and stopped conflicting plans at the next work check. In a separate test, both changes reached GitHub before Relay spotted a caller passing one argument to a function that now required two.

The local watcher missed that dependency in its source analysis, but the supplied test failed twice when the branches ran together. The trial did not establish independent approval or merge enforcement on a protected branch. [Review the evidence](docs/testing/README.md#supervised-github-trial) or [run the scripted comparison](docs/team-pilot.md#try-it-without-a-team).

## Choose how your team reviews work

Local review runs on the Relay server without sending changes to a model. A reviewer inspects the issue, changes and tests. Optional AI review sends authorized changes and issue context to the configured provider. Each repository has its own settings.

[Review rules and overrides](docs/review.md) · [Drafts and review costs](docs/review.md#drafts-and-review-costs) · [Managed assignments](docs/managed-runs.md) · [Billing](BILLING.md)

## Live deployment

Start with a test repository. Follow the [GitHub App setup guide](docs/github-setup.md) to configure PostgreSQL, register the app and require **Relay / verification**. Keep your existing tests and review rules in place.

[Operations and recovery](OPERATIONS.md) · [Free service](FREE-HOSTING.md) · [Classroom pilot](HOSTED-PILOT.md) · [Check the deployed version](docs/operations/README.md#compare-a-local-copy-with-render)

## Project layout

| Start here | What you'll find |
| --- | --- |
| [Codebase guide](docs/README.md) · [Architecture](docs/architecture/README.md) | Trace a reservation or pull request from the React dashboard to the server. |
| [Test guide](docs/testing/README.md) · [GitHub Actions](.github/workflows/checks.yml) | Run `npm test`, browser checks and the database recovery rehearsal. |
| [Product brief](PRODUCT.md) · [Team pilot](docs/team-pilot.md) | Measure coordination time, missed conflicts and review requests. |
| [Commerce Assurance](commerce/README.md) | Separate offline prototype that checks whether one store can fulfill a shopping offer. |

UI assets use Inter and JetBrains Mono through Fontsource, Lucide icons and product marks from [Lobe Icons](https://github.com/lobehub/lobe-icons). Product names and logos belong to their respective owners. See [third-party credits](THIRD-PARTY.md).
