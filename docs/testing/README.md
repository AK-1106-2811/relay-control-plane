# Find the right test

[Folder map](../README.md) · [How it works](../architecture/README.md) · [Hosting](../operations/README.md)

Start with the row closest to the behavior you want to change. Read the names after `test(` in each file. They describe what should happen. An assertion is a line that checks the actual result against the expected one.

## Run a small check first

Open PowerShell in the project folder with Node.js 24 and the project dependencies installed. Use a local development environment with `RELAY_TEST_DB` unset for the default embedded tests. On a fresh checkout, `npm ci` installs the locked dependencies and replaces any existing `node_modules` folder.

```powershell
Set-Location 'D:\ChatGPT\RELAY'
node --test tests/sessions.test.js tests/lifecycle.test.js
```

This example tests sign-in and repository removal. For the full automated suite, run `npm test`. Look for the pass, fail and skipped counts at the bottom. Browser tests and the separate PostgreSQL checks have their own commands.

| Behavior | Files to open under tests |
| --- | --- |
| Free setup, app permissions, search and connecting a repository | [free-profile.test.js](../../tests/free-profile.test.js) · [free-browser.mjs](../../tests/free-browser.mjs) · [sessions.test.js](../../tests/sessions.test.js) |
| Two agents request the same file, queue or release work | [relay.test.js](../../tests/relay.test.js) · [waitlist.test.js](../../tests/waitlist.test.js) |
| Agent receives a pause or checks its assigned files | [agent.test.js](../../tests/agent.test.js) · [conflicts.test.js](../../tests/conflicts.test.js) |
| Review policy, feedback and independent approval | [core.test.js](../../tests/core.test.js) · [team.test.js](../../tests/team.test.js) |
| Large patches, comparison limits and outside contributors | [review.test.js](../../tests/review.test.js) · [contributions.test.js](../../tests/contributions.test.js) |
| Browser sign-in, repository removal and reinstall | [sessions.test.js](../../tests/sessions.test.js) · [lifecycle.test.js](../../tests/lifecycle.test.js) |
| GitHub installation credentials and retry delays | [credentials.test.js](../../tests/credentials.test.js) · [github-limits.test.js](../../tests/github-limits.test.js) |
| Private registration, classroom rules and staging hold | [managed.test.js](../../tests/managed.test.js) · [staging-access.test.js](../../tests/staging-access.test.js) |
| Usage, simulated payments and request limits | [billing.test.js](../../tests/billing.test.js) · [rate.test.js](../../tests/rate.test.js) |
| Health checks, configuration and shutdown | [operations.test.js](../../tests/operations.test.js) |
| Database setup, connections and recovery | [database.js](../../tests/database.js) · [postgres.test.js](../../tests/postgres.test.js) · [recovery.test.js](../../tests/recovery.test.js) |

## Check a screen

To see how a free team handles a new commit, follow the [two-agent rehearsal](../../FREE-HOSTING.md#rehearse-a-team-review-without-a-github-account). It runs on your computer with a simulated GitHub service. To check the free setup screens, run `node tests/free-browser.mjs` after the build. Look in `test-results/free/` for screenshots.

1. Run `npm run build` to rebuild `dist/` from the current source.
2. Run `npm run test:browser` with Chrome installed. [browser.mjs](../../tests/browser.mjs) starts a temporary local server, checks dashboard actions and writes screenshots.
3. For the separate login exercise, read [login-template.html](../../tests/login-template.html) and [login-lab.mjs](../../tests/login-lab.mjs). Running `node tests/login-lab.mjs --offline` regenerates the exercise files, including [the standalone page](../../Relay-login-lab.html). Review the changes with `git diff`.
4. Run `node tests/login-browser.mjs` to check the offline page in Chrome. [The browser script](../../tests/login-browser.mjs) tests a fictional login conflict. It does not sign you in to GitHub.

## Understand the GitHub checks

[checks.yml](../../.github/workflows/checks.yml) lists the complete sequence. It includes a separate PostgreSQL service, building the website, browser tests, a backup rehearsal and starting the production image with disposable credentials.

- [burst.mjs](../../tests/burst.mjs) sends concurrent requests directly to the database logic. It measures contention without including internet delays.
- [recover-job.mjs](../../tests/recover-job.mjs) processes work in a restored test database. Use the disposable setup in the workflow. Never point these exercises at a live database.
- The historical **72 passes** apply to the local test run for `6a3b972`. The two GitHub runs checked additional steps. Neither establishes that the hosted site has been cleared or that paid services work end to end.

## Public walkthrough

Build with `npm run build`, then run `node tests/free-browser.mjs` with Chrome installed.
The public free service serves `/demo` from its own HTML entry point. Its Agent map uses
the four sample proposals #248 through #245 from `server/demo.js`. Select an agent,
branch or status to inspect the example. Reusing the token rotation in #247 clears
the overlap with #244 and finishes the pending Cursor check in this scripted replay.
The green checks show simulated results. No agent runs and no branch is merged.
The browser test checks the map, replay and reduced motion.
The test exercises both resolutions, resets, mobile layouts and the return to an existing workspace.

The benchmarks are a fixed snapshot of the December 2026 checkout experiment on base
`744d2e4`. Two rounds each used nine uncoordinated and eight coordinated Codex sessions.
Each tested repeated shipping work, a double discount, separate functions in one file
and an unrelated pair. Token totals include cached input. The coding window measures
only the shared-file case. Overall time sums elapsed time plus integration checks
for all four cases. The optional estimate subtracts 37,577 tokens for the duplicated job from
the rerun baseline only. It leaves observed timings unchanged. Keep raw logs private.
