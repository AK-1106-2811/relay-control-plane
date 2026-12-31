# Which version is running?

[Folder map](../README.md) · [How it works](../architecture/README.md) · [Tests](../testing/README.md)

A **commit** is a saved version of the files in Git. A **branch** points to a line of development. A **deployment** is the copy a host actually runs. One branch can be ahead of a deployed copy. Two services running the same commit can still behave differently because their settings, data and startup commands differ.

## Compare a local copy with Render

1. From the project folder, run the read-only commands below. The first prints the folder, the second lists the branch and local changes, and the third prints the saved version.
2. Compare that ID with the matching GitHub branch, either [codex/relay-saas](https://github.com/AK-1106-2811/relay-control-plane/tree/codex/relay-saas) for work in progress or [main](https://github.com/AK-1106-2811/relay-control-plane/tree/main) for merged changes. Files marked `??` exist only locally until added to Git. Ignored folders such as `output/` are usually absent from the list.
3. In the Render dashboard, open the intended service. Find the deployment marked **Live** and compare its commit ID with the local one. Check the start command too. Keep secrets private.
4. A different commit means the saved versions differ. A match still excludes unsaved work, uncommitted edits, local reports and host settings. A passing GitHub check does not mean Render deployed the code.

```powershell
git rev-parse --show-toplevel
git status --short --branch
git log -1 --oneline
```

## How each version starts

See [Free GitHub service](../../FREE-HOSTING.md) for the dedicated public service profile. Its [read-only operator check](../../bin/check-free.js) can compare GitHub's app settings with Relay's requirements after provisioning. The free profile and public sample site serve different purposes.

| Version | Entry point and behavior |
| --- | --- |
| Windows demo | [Start demo.cmd](../../Start%20demo.cmd) sets demo mode and port 4310. It builds missing files. If an old build already exists, run `npm run build` to refresh it. The earlier personal session used a separately started server on 4312. |
| Standard server | [index.js](../../server/index.js) reads [config.js](../../server/config.js). Demo mode uses [seeded samples](../../server/demo.js) and embedded storage. Live mode uses GitHub settings and PostgreSQL. [app.js](../../server/app.js) handles the requests in both. |
| Frontend editing | `npm run dev` launches Vite. Its [proxy](../../vite.config.js) sends `/api` and `/auth` to port 4310. It expects the backend to be running there. A server on 4312 will not answer that proxy. |
| Hosted classroom | [managed.js](../../server/managed.js) handles private setup and the lesson service. [lesson.js](../../server/lesson.js) checks the classroom exercise. [practice.js](../../server/practice.js) and [status.js](../../server/status.js) support a separate local practice setup. |
| Free staging | [staging.js](../../server/staging.js) calls the managed host with staging enabled. Search for `validateStaging` and `stagingAccess`. The isolated setup uses local checks with paid features disabled. |
| Production image | [Dockerfile](../../Dockerfile) packages the built site, backend and commands. Its default is live mode. The operator still needs a configured service, verified GitHub access, a database, monitoring and recovery procedures. |

**How to recognize the demo files.** The [practice page](../../public/login-lab.html) and [script](../../public/login-lab.js) are browser assets. The [offline exercise generator](../local-demo.md#try-the-login-conflict) bundles them into a standalone replay. None of these files starts the GitHub service. The managed staging service retires both hosted exercise paths.

## Where to investigate a problem

| Symptom | Check first |
| --- | --- |
| Sign-in is paused | Read the local `output/Relay-Staging-Warning.md` and [staging procedure](../../OPERATIONS.md). Keep the hold in place until clearance. |
| Checks are delayed | [Worker](../../server/worker.js) for pending jobs, [GitHub limits](../../server/github-limits.js) for retry timing and [operations.js](../../server/operations.js) for health and metrics. |
| A user sees too many requests | [rate.js](../../server/rate.js) counts requests across running copies. An AI allowance is a separate limit handled by [meter.js](../../server/meter.js). |
| The dashboard and GitHub disagree | Compare the exact commit, the most recent webhook and the active branch rules. Read [protection.js](../../server/protection.js) and the [operator guide](../../OPERATIONS.md). |
| A backup needs verification | The [recovery command](../../bin/recovery.js) uses [recovery.js](../../server/recovery.js) to compare inventories. Follow the restore procedure in the operator guide and reconcile access before reopening. |

## Records on this computer

Read `output/RELAY-Workflow-History.md` or the corresponding PDF under `output/pdf/` for the chronology. Compare the dates and commit IDs on older checkpoints with the version you are investigating. Keep local reports, logs and credentials outside Git.
