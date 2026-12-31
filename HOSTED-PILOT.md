# Relay on Render and Neon

Use this deployment for the curated Git classroom. The ordinary server in `server/index.js` is separate and supports local review or an optional model endpoint. The classroom deliberately avoids hosted model billing and third-party model traffic.

## Deployment profile

- Create a private source repository. Give Render read access to this repository through its GitHub App. The Render service needs no source access to the training repository.
- Create a PostgreSQL database on Neon. Choose a small auto-suspending compute and the same region as the app. Enforce TLS certificate verification. Use an account restricted to this database. Do not commit a database URL.
- Deploy one Render Free Node service with Node.js 24. Build with `npm ci --include=dev && npm run build`, start with `node server/managed.js`, and use `/livez` for liveness. Set `NODE_ENV=production`, `RELAY_OWNER_ID` to the numerical GitHub user ID, `RELAY_REPO_ID` to the numerical training repo ID, `PRACTICE_BRANCH` to a branch beginning with `relay-lab/`, and `DB_POOL=4`. Render supplies `RENDER_EXTERNAL_URL`. For other hosts set `ORIGIN` to a canonical HTTPS origin.
- Supply `DATABASE_URL` and `RELAY_MASTER_KEY` as runtime secrets or as a Render secret file named `relay.env`. The key must contain 32 random bytes represented as 64 lowercase hex characters. Keep it in a protected credential store. Replacing the key without re-encrypting the registration prevents the app from starting.
- Visit `/setup`. GitHub's [App Manifest flow](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) creates a private app. Only the configured owner's registration is accepted. Select just the training repository, then complete GitHub authorization. The app requests read access to issues, PRs and contents plus write access to checks. App credentials are encrypted with AES-256-GCM in the database. Agent tokens are stored as hashes. Report text and metadata are regular database rows.
- GitHub sends events to `/webhooks/github`. The worker verifies HMACs and limits the comparison to the practice branch. It performs a catch-up run on process start, schedules pending retries, and stops polling an empty queue. This keeps idle traffic low. A process that is asleep cannot guarantee immediate updates. On a missed event, open the service and use **Pull requests → Recheck all**. Check the delivery log in the GitHub App for delivery failures.
- A branch lease must be obtained before work begins. The pilot applies a conservative rule set to Git command examples, including alternate ways to display a branch name. It never executes code from a pull request. Unrecognized examples need manual review. This mode is intentionally limited and unsuitable for verifying arbitrary production code.
- To update the hosted version, push reviewed changes to the private source repository and trigger a **Manual Deploy** in Render. Automatic deploy is disabled. Check the commit and logs before sending traffic to the new build.

## Limits

[Render Free](https://render.com/docs/free) sleeps after idle periods. There is no always-on guarantee. A free Neon project has finite compute time and storage. Verify available usage in the [Neon console](https://console.neon.tech/). No subscription billing, commercial SLA, independent security audit, automatic conflict resolution or private merge queue is included.

Run `npm test` for unit and integration tests. `npm run test:browser` uses Chrome and an in-memory sample workspace. The classroom uses `server/lesson.js`. The personal workstation runner in `server/practice.js` can post advisory commit statuses via a separately supplied authenticated GitHub client. Never expose this personal runner to a network. It trusts loopback and is distinct from the hosted OAuth app.
