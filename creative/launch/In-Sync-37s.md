# RELAY · In Sync · 37 seconds

**Run more agents. Stay in control.**

Four coding agents share one repository. The opening goes straight to RELAY. Each agent keeps a recognizable color on its face and name label. The dashboard shows how the agents share plans, reserve work and respond to review.

## Script and shot plan

[English captions](RELAY-In-Sync-37s.en.srt) follow the narration. The music joins across six beats at 120 BPM.

| Seconds | Narration | Camera, action and sound |
| --- | --- | --- |
| 0–3 | I’ve got four AI coding agents in one repo. | Start close on the four agents. Pull back on the plucked notes to reveal their names and shared repository. |
| 3–4.3 | With RELAY, | Ease the agents out as the supplied logo turns into view on the downbeat. |
| 4.3–7.3 | agents share their plans before they touch the code. | A sideways camera move lands on the sample dashboard. Follow the cursor across the dashboard. Lift a plan from each lane. |
| 7.3–9.9 | Say one wants to remove a field. | Push into a new example. Codex proposes removing users.email in schema.sql. |
| 9.9–11.4 | Another still needs it. | Reframe the first plan as Gemini arrives. Its file, receipts.ts, still reads the same database field. |
| 11.4–14.9 | RELAY flags the conflict, even across different files. | Bring the bass down. An amber warning turns between the two plans. Bring up the coordination note. |
| 14.9–19.2 | Two agents can reserve different functions in the same file. | The full beat returns. Track across a checkout.js sample. Blue reserves tax() and Gold reserves shipping() on separate branches. Two tiny locks close. |
| 19.2–20.9 | Need the same code? | Move vertically to a whole-file overlap. Gold joins the queue. |
| 20.9–23.4 | RELAY hands it off when it’s free. | Follow the rotating green lock in close-up. The shackle opens as Blue releases the reservation and shuts when Gold takes it. |
| 23.4–26.8 | Or an agent can pick up the next available issue. | Show the alternative workflow. From a team-approved list, RELAY skips the busy issue, reserves the sales report and publishes its plan. |
| 26.8–30.1 | Before we merge, I can see which tests got weaker, | Cut the drums. Compare an exact check for three retries with a change accepting any positive number. The cursor follows the change. |
| 30.1–32.8 | and send the fix straight back to the agent. | The reviewer requests a correction. The request to restore the exact check reaches Codex. |
| 32.8–37 | RELAY. Run more agents. Stay in control. | Resolve the rotating logo into the original artwork. Reveal the two halves of the tagline with the final chimes. |

## What the viewer is seeing

The post identifies the simulation. The [sample dashboard](../../src/demo.jsx) supplies the map and reservation states. The three-dimensional scenes, captions over controls, plan cards, issue selector and review details are illustrations. No live agent session, customer data, account link or invitation code appears.

The film uses the current [agent setup and coordination guide](../../AGENTS-GUIDE.md). Each participating agent needs a separate connection and checkout. Warnings depend on the plans agents declare. Independent reservations require separate functions and branches. An automatic handoff follows a release or expiry. Choosing the next issue is a separate option that uses an approved list of independent tasks.

The [local inspector](../../docs/team-pilot.md#inspect-dependencies-and-tests-locally) can flag changes that deserve a closer look. A reviewer still needs to examine the change. The last request is a person sending instructions to an assigned agent with an active reservation. RELAY does not merge code.

## Suggested post

Four AI coding agents. One repo. When should they work in parallel, and when should one wait?

I’m building RELAY to help coding agents coordinate before they edit.

One agent wants to drop users.email. Another still needs it to send receipts. They’re editing different files, but RELAY can flag the conflict as soon as both agents share their plans.

The reverse is just as interesting. Two agents can work in the same file if they reserve different functions on separate branches. If they need the same code, one can queue for a handoff or pick up another approved issue.

I’m refining onboarding ahead of a private beta. This 37-second film uses simulated agents and sample data.

If you run several agents on one codebase, how do you decide who works on what?

#CodingAgents #DeveloperTools #BuildInPublic

## Production

Use the [original production setup](In-Sync.md#production) for the local recordings, artwork and demo captures. Keep generated media local. Run the following from the repository root.

```sh
node creative/launch/verify-sync.mjs
python creative/launch/conductor_art.py
python creative/launch/conductor_mix.py direct
python creative/launch/conductor.py direct draft stills
python creative/launch/conductor.py direct
python creative/launch/conductor_cover.py direct
python creative/launch/check.py output/launch/RELAY-In-Sync-37s.mp4
```

Check the new join at three seconds by ear. Review the logo turn, the handoff and the closing line. Check every frame for the removed badge and sample twice a second for barcodes.
