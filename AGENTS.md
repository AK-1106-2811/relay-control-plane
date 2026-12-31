# Keep the RELAY workflow history current

For future Relay changes, commit and push completed, checked project updates to the private GitHub repository `AK-1106-2811/relay-control-plane` on `codex/relay-saas`. Verify the GitHub branch matches the local commit. Keep credentials, local test data, generated output and the separate Sites checkout out of the push. Leave merging, publishing and deployment to separate instructions.

When working on RELAY, update the existing beginner-friendly report as part of each feature, experiment or improvement. Include fixes, reversals, unsuccessful trials and significant changes to tests, deployment or access. Record work that never became a commit, too.

- Edit `output/RELAY-Workflow-History.md` and keep `output/pdf/RELAY-Workflow-History.pdf` in sync. Preserve previous milestones and user edits. The original generator under `tmp/pdfs` is a fixed snapshot through `6a3b972`. Do not run it over newer work without adapting it to preserve later entries.
- Check what is already documented against Git history, current changes, project notes, experiment records and relevant test results. Include newly available evidence for earlier entries. Do not duplicate entries or manufacture an update for routine report maintenance.
- For each dated entry, explain in plain language what problem we saw, why we chose this approach, how we carried it out step by step, what happened, how we checked it and what is still open. Define unfamiliar terms. Give a concrete example when helpful. Cite the commit, test log or other evidence when available. Mark unknowns explicitly.
- Distinguish proposed, implemented, tested, deployed and merged work. Name the build and environment for test results. Distinguish simulations from live trials. Omit credentials, callback parameters and private user data.
- Refresh the summary, coverage date, navigation and next steps when affected. Check the Markdown and render the PDF to verify readability, links and page layout. If no project changes or new results are missing, leave both files alone.
