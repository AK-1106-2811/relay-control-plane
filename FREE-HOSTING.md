# Free GitHub service

This is an operator guide for the real GitHub application. The public sample dashboard uses fictional data. A working sample or a passing automated run cannot establish that an internet deployment is ready.

## How a team connects

1. Sign in on GitHub. Relay never needs a GitHub password pasted into its own site.
2. Choose **Install the GitHub App**, pick your account or organization, and select only the repositories you intend to share. For now, choose a private test repository with an initial commit and Issues enabled. Keep out production code, secrets and customer data. This is user guidance, not a visibility filter. An organization owner may need to approve the installation.
3. After installation, GitHub sends you back to Relay for a fresh authorization. If the organization approves later, choose **Refresh GitHub access**. If you already have an active workspace, open the repository selector to refresh access or install on another account.
4. Select a repository you administer, check the name and choose **Connect repository**. Connecting queues a review of open pull requests. Branch protection stays unchanged. If humans also submit ordinary pull requests, enable unreserved contributions and arrange a second reviewer.
5. Under **Agents**, give each worker a separate connection. Use the guided CLI setup when [hosted MCP](OPERATIONS.md#hosted-mcp-pilot) is enabled or issue a manual key. Follow the [runner instructions](AGENTS-GUIDE.md). Under **Settings**, check whether the target branch can require the Relay check. Test a failing check and a corrected revision before relying on it.

A reviewer needs GitHub write access and team review enabled by a repository administrator. Sign in again after that change. A repository missing from the list may be archived, suspended, outside the installation or awaiting organization approval. The app cannot infer the reason for an absent installation from an empty result.

## First session

Open **Overview â†’ Try these**. Connect two agents, reserve different issues, then use **Review changes** to inspect their pull requests. The check flags exact duplicates and can suggest testing repeated numeric calculations in JavaScript and TypeScript. A warning alone cannot prove a defect. **Quick start** includes a downloadable branch comparison tool for trusted checkouts.

**Pause new work** leads to Settings. Pausing prevents new reservations and renewals. Existing assignments keep their deadlines. Individual stop signals require a connected worker that checks Relay. Unconnected local editors remain outside this control. Configure a [required GitHub check](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) for merge enforcement where available. Verify branch coverage, bypass permissions and a failing test with a second account.

Early users can message the author of the LinkedIn launch post for help or removal. Ask for no source, credentials or customer data. Verify ownership before action and follow the archive and deletion procedure. Confirm that the post and contact are reachable from outside the operator account before sharing the URL.

## Prepare a separate service

Keep the classroom, private staging, sample dashboard and customer service separate. Preserve the staging hold and its ownership file while Google's decision is pending. Do not redirect visitors around a warning. This guide creates no accounts, changes no existing app and makes no purchase.

- Use a new GitHub App and a dedicated, empty PostgreSQL database. Use a stable HTTPS origin. Follow the [deployment instructions](README.md#live-deployment) for Node 24, database TLS, secret storage and proxy configuration. Generate a separate webhook secret. Never use sample keys or production secrets in a test run.
- Set `MODE=live`, `NODE_ENV=production` and `RELAY_PUBLIC_FREE=true`. Supply the service's GitHub and database settings in [.env.example](.env.example) through the host's secret manager. Leave owner, repository, staging, classroom, model and Stripe settings unset. Keep billing disabled. Free refers to customer access. Hosting can still cost money.
- Start with `npm ci`, `npm run build` and `node server/index.js`, or use the [production image](Dockerfile). On the first successful binding, Relay records the app ID and origin. A conflicting app or origin, an older nonempty workspace or a switch away from the free configuration stops startup. The check runs after schema initialization. Verify the database destination first. Never point the new service at a pilot database.
- To change hosts, plan a coordinated origin and GitHub configuration migration with backups. To roll back, use a tested build that understands the binding and the same origin. Older builds ignore it. Keep browser and agent traffic closed during recovery.
- The service rejects model and payment configuration. It checks code on its own server. It still processes repository content and stores review metadata. Disclose retention and operator contact details before inviting outsiders. Read the [archive and deletion procedure](OPERATIONS.md#removing-a-repository-and-handling-deletion-requests).

### Optional Render configuration

[The customer service template](docs/render.public.yaml) uses the existing Docker image recipe and a database you supply independently. It lives outside the default Blueprint path. Review the [Render Blueprint reference](https://render.com/docs/blueprint-spec), branch, region, stable hostname, database backups and paid Starter plan before any authorized creation. Applying the template starts an initial deployment. Later automatic code deploys are off. Do not apply it to staging or sign up for resources without approval.

Before creation, set the exact service origin without a trailing slash, the verified proxy hop count, a dedicated database URL with sslmode=verify-full and the new GitHub App values in the dashboard. Verify the repository revision against the approved release. Keep the app restricted while completing the checks below. Verify /readyz and run the operator check from the service environment. Rotate the generated monitoring credential if necessary. The template creates no GitHub App, database or backup.

## Configure GitHub

Use these paths on the exact origin of the service. The operator must separately approve making a new GitHub App installable by other accounts. Keep private test apps private.

| Setting | Value |
| --- | --- |
| Homepage | The service origin |
| OAuth callback | `/auth/callback` |
| Setup URL | `/install/complete` |
| Webhook | `/webhooks/github`, JSON, active, HTTPS verification on, matching secret |
| Repository permissions | Read metadata, contents, issues and pull requests. Read and write checks. |
| Subscriptions | Pull request, issues, push and check run. Verify the automatic installation and authorization events. |

Run `node bin/check-free.js` with the free service environment injected before opening access. It makes read-only GitHub calls. Check the exit code and correct reported mismatches. The check cannot verify the masked secret, callback, app visibility, actual event delivery or account authorization. Complete a signed delivery and a real sign-in before accepting users.

Relay ignores installation IDs and return destinations in [GitHub setup redirects](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url). It lists [repositories available to the signed-in user](https://docs.github.com/en/rest/apps/installations#list-repositories-accessible-to-the-user-access-token). It checks [current collaborator permissions](https://docs.github.com/en/rest/collaborators/collaborators#get-repository-permissions-for-a-user) on repository requests. Successful dashboard reads can be reused for up to 60 seconds per session and repository. Repository changes and activity exports require a new permission check. An outage stops those operations. A confirmed loss of access ends the affected browser session. The repository list can reflect the last sign-in until the session expires or is refreshed. Removing one person's access does not revoke independent agent keys.

## Rehearse a team review without a GitHub account

With Node 24 and the project dependencies installed, run this from the project folder with the default test settings.

```sh
node --test --test-name-pattern="free team lifecycle" tests/sessions.test.js
```

The test uses a temporary local database and simulated GitHub responses. It runs Relay's sign-in, agent, review and notification code. A passing result means all of these checks worked together.

1. An owner connects a repository and enables independent review. A teammate must sign in again and cannot create agent keys.
2. Blue reserves `cart.js`. Gold requests the same file and waits.
3. The owner submits a change. Relay refuses self-approval. The teammate reviews the change and the simulated GitHub check passes.
4. A new commit makes the first approval obsolete. The earlier review cannot be reused. A fresh review passes.
5. The owner removes and reconnects the repository. Both old keys stop working. The new workspace starts empty and the old review history stays archived.

No branch is created on GitHub. This exercise cannot confirm real GitHub permissions, check delivery or branch protection.

## Release checks

- Run `npm test`, `npm run test:browser` and `node tests/free-browser.mjs` after building. The last exercise uses Chrome, a temporary local server and simulated GitHub. [CI](.github/workflows/checks.yml) repeats the tests against PostgreSQL and starts the image with a disposable database.
- Pilot with an owner and an independent reviewer, then a second unrelated account. Check personal and organization repositories. Confirm each account sees only its assigned work. Revoke write access during a session. Confirm the next attempted change is refused.
- Demonstrate a new push, a stale review, a failed delivery and redelivery, a repository uninstall and reinstall. Verify the exact GitHub commit, reviewer identity, blocked merge and clean reinstall. Use synthetic changes and close without merging.
- Confirm worker delays, uptime, alert delivery, restore and rollback under expected load. Publish support, incident and data-handling procedures. Keep invitations limited until this evidence exists.
- Large installations need separate testing. Sign-in currently lists installations and their repositories, up to 30 pages per list. Failed or truncated discovery can require another sign-in. Inspect [operations](OPERATIONS.md) for other limitations.
