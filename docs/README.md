# Find your way around Relay

Start in the folder containing [package.json](../package.json). The private source repository is [AK-1106-2811/relay-control-plane](https://github.com/AK-1106-2811/relay-control-plane). GitHub opens [main](https://github.com/AK-1106-2811/relay-control-plane/tree/main) by default. Checked updates go to [codex/relay-saas](https://github.com/AK-1106-2811/relay-control-plane/tree/codex/relay-saas). Merging and deploying are separate steps.

[How it works](architecture/README.md) · [What to test](testing/README.md) · [Hosting and releases](operations/README.md) · [Project README](../README.md)

Read [project instructions](../AGENTS.md) for upload and history conventions. The [demo guide](../recruiter/README.md) covers the [builder](../recruiter/build.mjs), [simulated workspace](../recruiter/workspace.js) and [browser checks](../recruiter/check.mjs).

The standalone exercise uses [HTML](../recruiter/static/lab.html), [JavaScript](../recruiter/static/app.js), [examples](../recruiter/static/cases.js) and [styles](../recruiter/static/style.css). It bundles [Inter](../recruiter/static/inter-latin-wght-normal.woff2) ([license](../recruiter/static/Inter-license.txt)) and [JetBrains Mono](../recruiter/static/jetbrains-mono-latin-wght-normal.woff2) ([license](../recruiter/static/Mono-license.txt)). Its [icon](../recruiter/static/icon.svg), [symbols](../recruiter/static/icons.svg), [OpenAI](../recruiter/static/openai.svg) and [Claude](../recruiter/static/claude-color.svg) graphics sit alongside the [Lucide](../recruiter/static/Lucide-license.txt) and [LobeHub](../recruiter/static/LobeHub-license.txt) licenses.

## Which Relay am I looking at?

| What you see | What is running | Where to look |
| --- | --- | --- |
| **Two agents. One discount.** | A scripted walkthrough at `/demo.html` on the local preview server or `/demo` on the public free service. | [Walkthrough](../README.md#try-the-demo) · [Scenarios](../src/demo.jsx) |
| `127.0.0.1:4310` with **acme / storefront** | A sample workspace with four example agents. Reservations and decisions use real application logic on local data. | [Local dashboard](local-demo.md) · [Windows launcher](../Start%20demo.cmd) |
| **Private practice** and `relay-lab/lesson` | The classroom pilot. It reports on a real GitHub training branch using lesson rules. | [Pilot setup](../HOSTED-PILOT.md) · [Lesson rules](../server/lesson.js) |
| **Relay staging** or an access-paused notice | An isolated test deployment. The browser hold can stop sign-in while signed GitHub notifications still work. | [Staging entry point](../server/staging.js) · [Access controls](../server/managed.js) |
| A service configured with `MODE=live` | The general GitHub application with real credentials and PostgreSQL. A local container test alone does not establish a public launch. | [Main server](../server/index.js) · [Configuration checks](../server/config.js) |

**Release on 31 December 2026.** [Pull request #2](https://github.com/AK-1106-2811/relay-control-plane/pull/2) brought the files from `8195054` into `main` at `a1b5cff`. Render deployed `8195054` for the [supervised trial](testing/README.md#supervised-github-trial). [Compare the running build](operations/README.md#compare-a-local-copy-with-render) before relying on any feature.

## A ten-minute tour

1. **See the problem.** Read the Blue and Gold example in the [project introduction](../README.md). Open [the product brief](../PRODUCT.md) for the intended users and how to measure success.
2. **See the screen.** In the local demo, open **Conflicts** and compare sample proposals **#247** and **#244**. In [main.jsx](../src/main.jsx), search for `function Conflicts`, then `function Comparison`. These are the two parts of the screen you just used.
3. **Follow the decision.** Search [app.js](../server/app.js) for `/decisions`. The server calls [decide](../server/conflicts.js). Read [the conflict tests](../tests/conflicts.test.js) for examples of what should happen.
4. **See how the agent learns.** Open [the agent guide](../AGENTS-GUIDE.md), then [the command-line adapter](../bin/relay.js). A pause matters only if the agent checks Relay and obeys the result.
5. **Trace a real change.** Follow [a pull request from GitHub to a check](architecture/README.md#follow-a-pull-request). A pull request is a proposal to bring code into a branch.

**Windows shortcut.** In VS Code, open the project folder. Press Ctrl+P and type a path such as `server/leases.js`. Ctrl+F finds a function in that file. Ctrl+Shift+F searches the project. Limit the search to `src/**,server/**,bin/**,tests/**` to skip generated copies.

## Folder map

| Open | What belongs here | Start with |
| --- | --- | --- |
| [src/](../src/) | The React screens and their appearance | [main.jsx](../src/main.jsx) |
| [server/](../server/) | Rules, data, permissions and GitHub checks | [index.js](../server/index.js) then [app.js](../server/app.js) |
| [bin/](../bin/) | Agent commands, branch comparison and database recovery | [Agent adapter](../bin/relay.js) · [Comparison](team-pilot.md) · [Watcher and guard](watch.md) · [Recovery](../bin/recovery.js) |
| [commerce/](../commerce/) | Standalone shopping assistant prototype with simulated stores | [Try the verifier](../commerce/README.md) |
| [public/](../public/) | Browser assets copied into a build | [Icon](../public/icon.svg) and [exercise](../public/login-lab.html) |
| [tests/](../tests/) | Automated examples of intended behavior | [Test finder](testing/README.md) |
| [.github/workflows/](../.github/workflows/) | Instructions GitHub runs to check the code | [checks.yml](../.github/workflows/checks.yml) |
| [docs/architecture/](architecture/README.md) | Screens, server modules, data and request paths | Find the feature you want to understand |
| [docs/testing/](testing/README.md) | Test suites, commands and limits of the evidence | Choose a check before editing |
| [docs/operations/](operations/README.md) | Run modes, release checks and local records | Compare a commit to Render |

## Files beside the folders

| Purpose | Files |
| --- | --- |
| Browser startup | [index.html](../index.html) loads the React entry. [vite.config.js](../vite.config.js) controls the development server and its API proxy. |
| Installation | [package.json](../package.json) lists commands and dependencies. [package-lock.json](../package-lock.json) pins the versions installed by npm. |
| Configuration | [.env.example](../.env.example) shows setting names. Keep actual keys and passwords private. |
| Packaging | [Dockerfile](../Dockerfile) builds the deployable image. [.dockerignore](../.dockerignore) excludes files from its build context. [.gitignore](../.gitignore) controls what Git normally ignores. |
| Decisions and procedures | [Product](../PRODUCT.md) · [Agents](../AGENTS-GUIDE.md) · [Unattended work](unattended.md) · [Review](review.md) · [GitHub setup](github-setup.md) · [Operations](../OPERATIONS.md) · [Billing](../BILLING.md) · [Classroom](../HOSTED-PILOT.md) |

## Local folders you may also see

These paths are relative to the project folder. Some exist only after a build or test. A fresh GitHub download will usually lack them.

| Path | What to do with it |
| --- | --- |
| `output/` and `output/pdf/` | Read the checkpoint, staging warning, workflow history and guides. Preserve the editable history and its PDF together. |
| `test-results/` | Look for logs and screenshots. For example, `removal/suite.log` records the 72-test run. Check dates and builds before using a result. |
| `tmp/pdfs/` | Report scripts and working files. An old generator can overwrite later history. Follow the local `AGENTS.md` before updating reports. |
| `dist/` and `dist/assets/` | Built website. Edit the sources in `src/` or `public/` and rebuild. |
| `node_modules/` | Installed packages, managed by npm. |
| `.git/` | Git's internal history and branch data. Use Git commands to inspect it. |
| `.data/` | Optional local data. Check the configured demo directory before assuming a restart will clear it. |

**Two similar names.** `AGENTS.md` in this workspace explains how to maintain project records. [AGENTS-GUIDE.md](../AGENTS-GUIDE.md) explains how coding agents work with Relay.
