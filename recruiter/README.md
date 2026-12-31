# RELAY public demo

The [resume link](https://relay-agent-demo.akhilesh-r-3612.chatgpt.site) opens the React dashboard. The [standalone exercise](https://relay-agent-demo.akhilesh-r-3612.chatgpt.site/lab.html#demo) is also available in Conflicts.

## Build and test

Use Node 24 and the project dependencies. The companion lab, icons, fonts and licenses live in [static](static/). A fresh clone can build and test the demo locally. Publishing uses the separate Sites checkout in `showcase/`. Its hosting identity stays outside this repository. Keep credentials and staging configuration separate.

1. From the RELAY root run `node recruiter/build.mjs`. Vite reads the project UI and CSS, substitutes the tab-local transport at build time and copies the generated index and hashed assets to the Sites checkout. The original app build remains unchanged. Check that only current files from `tmp/saas-web/dashboard` are included under `showcase/dist/dashboard` before publishing.
2. Serve `showcase/dist` on loopback with `python -m http.server 4362 --bind 127.0.0.1 --directory showcase/dist`. Run `node recruiter/check.mjs` in another terminal. Tests use Chrome and save screenshots under `test-results/recruiter`.
3. After deploying to the existing Site, run `node recruiter/check.mjs https://relay-agent-demo.akhilesh-r-3612.chatgpt.site`. Check the dashboard bundle name against the local run. Use a fresh tab or Demo workspace → Reset demo to clear the example changes.

## Scope

The build loads a fresh in-memory database using `server/demo.js` and takes the dashboard snapshot. The browser uses the same normalization, overlap and collision logic as `server/leases.js`. Other operations are simulated in `workspace.js` with session storage. Team access toggles a fictional reviewer, payment actions are simulations and keys cannot authenticate. The sample PR checks do not measure model accuracy. This does not exercise a live server, real GitHub events, sign-in, concurrent clients, or billing.

The Vite transform checks its UI insertion points. Review them when the source UI changes. The hosted build changes only when this separate Site is rebuilt and published.
