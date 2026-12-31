# RELAY · In Sync

**Run more agents. Stay in control.**

A 40-second film for developers working with several coding agents on one repository. The person who started four agents has become the messenger between them. The film follows the agents as they share their plans, decide when they can work at the same time, pass a reservation to the next worker and respond to a review.

## Script and shot plan

[Timed English narration](RELAY-In-Sync.en.srt) accompanies a 120 BPM instrumental. The four agent colors recur in the path animation, agent faces and names. Blue represents Codex, violet represents Claude Code, amber represents Cursor and green represents Gemini. The local reservations exercise uses the labels Blue and Gold.

| Seconds | Narration | Camera, action and sound |
| --- | --- | --- |
| 0–3.2 | I’ve got four AI coding agents in one repo. | Fly between four winding cables. Land on the four agents in time with the plucked notes. Their paths meet at one repository. |
| 3.2–6 | How did I end up as their group chat? | Pull the agents to the corners. Questions arrive around a blue 3D speech bubble. Drop the music as the cursor touches it. |
| 6–7.3 | With RELAY, | Accelerate through the bubble into the four colored paths. Rotate the owner’s logo into view on the downbeat. |
| 7.3–10.3 | agents share their plans before they touch the code. | A sideways camera move lands on the sample dashboard. Follow the four branch signals. Lift a plan from each lane. |
| 10.3–12.9 | Say one wants to remove a field. | Push into a new example. Codex proposes removing users.email in schema.sql. |
| 12.9–14.4 | Another still needs it. | Reframe the first plan as Gemini arrives. Its file, receipts.ts, still reads the same database field. |
| 14.4–17.9 | RELAY flags the conflict, even across different files. | Bring the bass down. A line joins the declarations and an amber warning rotates between them. Bring up the coordination note. |
| 17.9–22.2 | Two agents can reserve different functions in the same file. | The full beat returns. Track across a checkout.js sample. Blue reserves tax() and Gold reserves shipping() on separate branches. Two tiny locks close. |
| 22.2–23.9 | Need the same code? | Move vertically to a whole-file overlap. Gold joins the queue. |
| 23.9–26.4 | RELAY hands it off when it’s free. | Follow the rotating green lock in close-up. The shackle opens as Blue releases the reservation and shuts when Gold takes it. |
| 26.4–29.8 | Or an agent can pick up the next available issue. | Show the alternative workflow. From a team-approved list, RELAY skips the busy issue, reserves the sales report and publishes its plan. |
| 29.8–33.1 | Before we merge, I can see which tests got weaker, | Cut the drums. Compare an exact check for three retries with a change accepting any positive number. The cursor follows the change. |
| 33.1–35.8 | and send the fix straight back to the agent. | The reviewer requests a correction. The request to restore the exact check reaches Codex. |
| 35.8–40 | RELAY. Run more agents. Stay in control. | Fly back through all four paths. Resolve the dimensional logo into the original artwork. Land the moving light on its green node as the chimes sound. |

## What the viewer is seeing

Every shot is labeled **Simulated demo**. The [sample dashboard](../../src/demo.jsx) supplies the map and reservation states. The three-dimensional scenes, captions over controls, plan cards, issue selector and review details are illustrations. No live agent session, customer data, account link or invitation code appears.

The film uses the current [agent setup and coordination guide](../../AGENTS-GUIDE.md). Each participating agent needs a separate connection and checkout. Warnings depend on the plans agents declare. Independent reservations require separate functions and branches. An automatic handoff follows a release or expiry. Choosing the next issue is a separate option that uses an approved list of independent tasks.

The [local inspector](../../docs/team-pilot.md#inspect-dependencies-and-tests-locally) can flag changes that deserve a closer look. A reviewer still needs to examine the change. The last request is a person sending instructions to an assigned agent with an active reservation. RELAY does not merge code.

## Suggested post

I wanted four AI coding agents working in parallel. Somehow I became their group chat.

“Are you still using this field?”
“Is that file free?”
“What can I pick up next?”

That’s why I’m building RELAY.

In this demo, one agent plans to remove users.email. Another still needs it to send receipts. They’re editing different files, but RELAY can flag the conflict as soon as both agents share their plans.

And sometimes two agents need the same file and can safely work in parallel. They can reserve separate functions on their own branches. When the work overlaps, they can queue for a handoff or take another approved issue.

I’m refining onboarding ahead of a private beta. This 40-second film uses simulated agents and sample data.

If you run several agents in one repo, what do you find yourself repeating to each of them?

#CodingAgents #DeveloperTools #BuildInPublic

## Production

Use the [local demo captures](Teaser.md#production-notes) and [studio assets](Premiere.md#rebuild). Keep the supplied logo in `tmp/ensemble/brand.png`. The new Sound narration is in `tmp/teaser/orch1.wav` and `orch2.wav`. The new score is `orchScore.wav` in that folder. Keep their signed companions alongside them. The final spoken signature uses the same voice from `tmp/film/ensemble.wav`. Foley comes from `tmp/film/fx.wav`. All audio, footage and generated media stay local.

```sh
node creative/launch/verify-sync.mjs
node --test tests/coordination.test.js tests/sections.test.js tests/waitlist.test.js tests/next.test.js tests/hosted-mcp.test.js
python creative/launch/conductor_art.py
python creative/launch/conductor_mix.py
python creative/launch/conductor.py draft stills
python creative/launch/conductor.py draft
python creative/launch/conductor.py
python creative/launch/check.py output/launch/RELAY-In-Sync.mp4
python creative/launch/conductor_cover.py
```

Review the full 60 fps export for clipped UI and audible edits. The automated check verifies the simulation badge on every frame and samples for barcodes twice per second.
