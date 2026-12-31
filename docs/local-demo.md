# Explore the local dashboard

[Start the dashboard](../README.md#run-the-dashboard) · [Review policy](review.md) · [Agent setup](../AGENTS-GUIDE.md)

Open [the local dashboard](http://127.0.0.1:4310). The default server binds to loopback. Sample PRs, timestamps, charts and verifier results are seeded. Actions such as reserving work, pausing a PR, issuing keys, enforcing linked paths and exporting events use the real API. The demo database lives in memory and resets on restart unless you set `DEMO_DIR` to a writable directory. Never expose the demo through a tunnel.

## Pause a competing change

1. Go to **Conflicts → Compare fixes**. Codex and Claude Code both rotate tokens, in different files. Choose one change to keep working on. Check the option to prevent the file pair from racing again.
2. Pause the other PR. Relay shows its unique files and stops renewals for the paused issue. Only a maintainer can resume it. The pause does not approve either PR or write to GitHub.
3. Under **File leases**, release the paused PR's lease. Request its path for a new issue while the other file remains leased. The linked-file rule blocks it. Remove that rule under **Conflicts** to undo the protection.
4. Add an agent and save the one-time key. Follow [the agent setup instructions](../AGENTS-GUIDE.md) to call Relay from another machine in live mode or from this computer in demo mode.

## Try the login conflict

Open **Conflicts → Try a login conflict** in the local dashboard. Try each login, combine the two and choose which proposal to keep. The lab replays recorded checks and compares the selected login method against the allowed methods in your browser. The account is fictitious.

The public free service disables this exercise. Other hosted copies that offer it require an active Relay session. The offline command below also generates a standalone `Relay-login-lab.html` in the project root. That file stays out of Git.

To regenerate the recordings locally, use Git 2.38+ and Node.js 24 after installing dependencies.

```sh
node tests/login-lab.mjs --offline
node tests/login-browser.mjs
```

The generator uses temporary Git branches, an in-memory database, Relay's real lease and review worker, a simulated GitHub API and a deterministic rule specific to these two files. It tests the clean merge, the contradiction, both pause decisions and rechecks with the competing change absent. It never reads or changes your GitHub repositories. The second command runs Chrome. Rebuild the dashboard after regenerating the public files.

## Control a coding assignment

Open **Runs** in the demo to try a simulated task. For a private self-hosted project, [set up managed runs](managed-runs.md) to require a goal, plan, expected result and exact files. Approve a reservation, preview the input, start one isolated coding request, pause or stop it and review the draft before downloading a patch. The optional managed-only policy blocks ordinary reservations and unapproved submissions at the RELAY check. GitHub must require that check separately. Independent editors and existing clones remain outside RELAY’s control.
