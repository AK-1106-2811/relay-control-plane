# RELAY · One order, two emails

## Direct opening · 51 seconds

The shorter cut goes straight from “Who keeps them in sync?” to “With RELAY, agents share their plans before they touch the code.” It removes four seconds of narration, tab switching and clicks. All later scenes and [captions](RELAY-One-Order-51s.en.srt) move four seconds earlier. The 55-second master and its cover remain available.

After preparing the artwork as described below, run these commands for the shorter edit.

```sh
python creative/launch/flagship_mix.py receipts short
python creative/launch/receipts.py short draft stills
python creative/launch/receipts.py short
node creative/launch/verify-sync.mjs
python creative/launch/check.py output/launch/RELAY-One-Order-51s.mp4
```

## Original opening · 55 seconds

This 55-second film follows a developer who has to keep four coding sessions in sync. The [first flagship](In-Sync-55s.md) and [37-second cut](In-Sync-37s.md) remain available separately.

## Suggested post

I wanted four AI coding agents working in parallel. I ended up copying messages between tabs so each one knew what the others were doing.

The part that worried me most was what I might miss.

In one local test, two agents’ changes each applied the same 10% discount. Checkout took $100 down to $90. Payment took another 10% off that $90. The customer would have paid $81.

Each change passed on its own. Git combined them without a conflict. We only caught the mistake when we tested them together.

That’s why I’m building RELAY. Agents can share plans before they edit, reserve the code they need and flag overlap. I can compare their changes, decide which one to keep and ask for a correction.

The film shows the same risk with duplicate receipts. The agents and screens are simulated. Both examples are reproducible in local tests.

When you run multiple coding agents, what do you still have to coordinate by hand?

## What the viewer sees

| Seconds | Action |
| --- | --- |
| 0–8 | Four agents work in separate tabs. The developer copies a question about removing users.email from Codex to Gemini. |
| 8–20 | RELAY shows the shared plans. Gemini needs the address to send receipts. Both agents have declared their use of the field, so RELAY can warn them even though the files differ. |
| 20–31 | Codex and Cursor reserve different functions on separate branches. When they need the whole file, one can queue for a handoff or pick up an independent approved issue. |
| 31–36 | Two proposed changes call sendReceipt for the same order. The customer’s inbox gets two copies of receipt #1042. |
| 36–41 | The reviewer compares the two changes, keeps one and pauses the other. |
| 41–47 | A test that only checks for a positive count would allow both emails. The reviewer asks for an exact count of one. |
| 47–55 | The reviewer confirms the correction. RELAY checks the update on GitHub. The original tagline closes the film. |

The [receipt example](verify-receipts.mjs) uses two temporary Git branches and an in-memory inbox. No email is sent. The [discount example](../../tests/compare.test.js) runs separately. Both use a trusted local test command. Passing a Git merge alone says nothing about whether the combined code works.

The agent views and review screens illustrate the workflow. A warning depends on what agents declare. Pausing a proposal does not close it or remove its changes from GitHub. Reviewers must resolve competing work and recheck the revised proposal. RELAY never merges code.

## Rebuild

Use the [flagship setup](In-Sync-55s.md#rebuild-locally) and Node.js 24. Keep the original narration and music in place. The new narration continues the original Sound recording and lives in `tmp/receipts/voice.wav`. Keep its signed companion beside it. All recordings and exported media stay local.

```sh
node creative/launch/verify-sync.mjs
node --test creative/launch/verify-receipts.mjs
python creative/launch/flagship_art.py receipts
python creative/launch/flagship_mix.py receipts
python creative/launch/receipts.py draft stills
python creative/launch/receipts.py cover
python creative/launch/receipts.py
python creative/launch/check.py output/launch/RELAY-One-Order-55s.mp4
```

Use the [28 English captions](RELAY-One-Order-55s.en.srt). Check the copy and paste movement, logo turn, second notification and exact count in the approved test. Listen through the full export and compare both earlier masters with their original checksums.
