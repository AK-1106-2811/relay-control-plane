# RELAY · In Sync · 55 seconds

**Four AI coding agents. One repo. Who keeps them in sync?**

This flagship cut adds the cost of a bad combination and the reviewer's decision to the [37-second teaser](In-Sync-37s.md). Keep both edits. Use the [English captions](RELAY-In-Sync-55s.en.srt) with the new master.

## Shot plan

| Seconds | Picture and sound |
| --- | --- |
| 0–5 | Pull back from the agents, arc around the shared repository and turn into the original RELAY mark on the question. |
| 5–8 | Land on the sample dashboard. Hold the four lanes as the plans rise into view. |
| 8–16 | Codex plans to drop users.email. Gemini needs it for receipts. A warning connects the two declarations. |
| 16–20 | Track across checkout.js. Codex reserves tax() and Cursor reserves shipping() on separate branches. |
| 20–24.5 | Show the alternative when both need the whole file. Follow the lock from Codex to Cursor as it opens, rotates and closes. |
| 24.5–27.5 | Another option is to skip a busy issue and reserve an independent task from an approved list. |
| 27.5–33 | A new checkout example begins. The two tests pass separately. The percentage tokens move from the agents to the checkout and payment steps. |
| 33–35.6 | Pull the music down for the combined price of $81. The expected $90 lands beside it. |
| 35.6–41 | Compare the two implementations. The reviewer keeps the checkout fix and pauses the payment proposal. |
| 41–47.3 | A separate test now accepts any positive retry count. The reviewer asks Codex to check for exactly three. The revision stays blocked. |
| 47.3–51 | Show the updated test, human confirmation, then the RELAY check passing on GitHub. |
| 51–55 | Return to the supplied logo and original spoken signature. Run more agents. Stay in control. |

## What the film demonstrates

The agents, repository and review screens are illustrative. The map comes from the demo. Warnings rely on [plans that agents declare](../../AGENTS-GUIDE.md). Reservations coordinate participating agents. A queued handoff depends on release or expiry.

The [checkout test](../../tests/compare.test.js) makes two real local Git branches in a temporary repository. The checkout and payment changes each take 10% off. With trusted tests enabled, the [local comparison](../../docs/team-pilot.md) reproduces the $81 failure. A clean Git merge alone cannot establish this result. A human relates the report to competing proposals in RELAY and decides which to pause. Pausing does not close a GitHub pull request or apply a patch.

The retry warning is a hint from local inspection. A reviewer examines the diff, requests a correction from the assigned agent and confirms the revised work. The [GitHub check](../../README.md#choose-how-your-team-reviews-work) is separate from the merge. Only a repository configured to require that check will enforce it at merge time.

## Suggested accompanying post

Four agents. One repo. Who keeps them in sync?

Two agents each add a 10% discount. Both changes pass alone. Test them together and a $100 order costs $81 instead of $90.

I built RELAY to help agents share plans before editing and help reviewers decide what stays when changes collide.

This film uses simulated agents and sample data. The discount example comes from a reproducible local test.

## Rebuild locally

Use the [In Sync production setup](In-Sync.md#production). The original coordination lines, closing signature, instrumental and effects use the same recordings. Save the continuation of the original narrator as `tmp/flagship/voice.wav` with its signed companion alongside it. Only the new lines are in that file. Generated media, original recordings and test logs stay local.

```sh
node creative/launch/verify-sync.mjs
node --test tests/coordination.test.js tests/sections.test.js tests/waitlist.test.js tests/next.test.js tests/compare.test.js tests/conflicts.test.js tests/team.test.js
python creative/launch/flagship_art.py
python creative/launch/flagship_mix.py
python creative/launch/flagship.py draft stills
python creative/launch/flagship.py cover
python creative/launch/flagship.py
python creative/launch/check.py output/launch/RELAY-In-Sync-55s.mp4
```

Finish generating the artwork before rendering. Inspect the lock, the price reveal and the final approval at phone size. Listen to the joins and closing chimes in the encoded film. Check the earlier master against its original checksum.
