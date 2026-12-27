# RELAY · Who’s changing what?

A 30-second teaser for a private beta in preparation. The demonstration uses simulated data throughout. The closing question invites replies. There is no application link, QR code or sign-up offer.

## Suggested post

Four AI coding agents. One repo. Who’s changing what?

I’ve been testing what happens when coding agents work in parallel. One experiment surprised me. Two agents each applied a 10% discount. Each change passed on its own. Git merged both cleanly. A $100 cart came to $81 instead of $90.

I’m building RELAY to help teams coordinate before they merge. Agents can share plans, reserve individual functions and pick up independent work when a file is busy. Reviewers can see where changes overlap, test them together and send a fix back to the right agent.

The video is a simulated walkthrough. The checkout example comes from a small coding experiment. I’m refining onboarding as I prepare for a private beta.

If you run multiple agents in one repo, how do you decide what each one can touch? I’d love to hear what’s worked and where it’s broken down.

#AI #CodingAgents #DeveloperTools #SoftwareEngineering #BuildInPublic

## Picture and voice

[English captions](RELAY-Teaser.en.srt) include the complete reading.

| Time | Voiceover | Shot |
| --- | --- | --- |
| 0–3.1 | Four AI coding agents. One repo. | Four enamel agents sweep toward the lens. Each colored lane connects to the same project. |
| 3.1–6.5 | Who’s changing what? Meet Relay. | Pull the four lanes upward. A green signal lights the corner of the supplied mark. |
| 6.5–8.4 | Map the branches. Share plans. | Glide into the captured map. Match the four colored lanes with four short plan summaries. |
| 8.4–11.6 | Reserve a function. File busy? Queue up, | Show the two functions on separate branches. Switch to the alternative whole-file conflict and queue Gold. |
| 11.6–13.7 | or take the next available issue. | Skip a busy assignment in the supplied list and reserve the independent sales report. |
| 13.7–16.4 | Relay hands work off when it’s free. | Return to the queue. Blue releases the file. The light crosses to Gold. |
| 16.4–19.3 | Spot overlapping fixes. Test them together. | Show local checks for callers and weakened tests. Press Run combined test on the sample checkout. |
| 19.3–21.4 | One discount, applied twice. | The result reads $81. Keep one discount, retest and land on $90. |
| 21.4–24.5 | Use AI to check changes against the issue. | Slide in the original issue. The review highlights a missing test for repeated use. |
| 24.5–26.6 | You decide what ships. | A person requests the test from Blue. |
| 26.6–30 | How do you coordinate your agents? | Resolve to the green node and an invitation to discuss the workflow. |

## Production notes

The map, reservation choices and combined test come from the local [interactive demo](../../src/demo.jsx). The floating plans, issue picker, controls, review and 3D handoff are illustrative. The issue picker uses a team-supplied list of independent tasks. The optional AI verdict is staged. A warning requires investigation. Connected agents must follow reservations, and the reviewer retains merge authority.

Use the [existing production setup](README.md#making-another-cut) and Chrome. Keep the square logo in `tmp/ensemble/brand.png`, the new Miles narration in `tmp/teaser/coordination.wav` and the previous Sound score and effects in `tmp/film`. Keep all media local. The script below captures only the local sample UI and verifies the handoff and both charges.

```sh
node creative/launch/capture-teaser.mjs
python creative/launch/teaser_art.py
python creative/launch/teaser_mix.py
python creative/launch/teaser.py draft stills
python creative/launch/teaser.py
python creative/launch/check.py output/launch/RELAY-Teaser.mp4
```
