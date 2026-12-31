# RELAY · Twice

A 40-second teaser for developers using multiple AI coding agents in one repository. The story follows the money. A checkout error poses the question, the dashboard shows the tools, and a person decides what happens next.

[English captions](RELAY-Premiere.en.srt) follow the final narration. Every shot carries the simulation label. The map, file reservations and checkout test use sample screens from the local [dashboard](../../src/demo.jsx). The story, plan labels, task selection, handoff and AI review are staged. The film illustrates a possible outcome. It makes no claim about detection rates or live performance.

## Script and shot plan

| Time | Narration | Picture and sound |
| --- | --- | --- |
| 0–3 | I asked two AI agents to fix checkout. | Open in motion between floating workspaces. Two 3D agents land above their edits in cart.js and payment.js. Fast plucked notes follow their entrances. |
| 3–4.5 | Git merged both changes. | A pointer lands on the clean merge. Each change passes on its own. |
| 4.5–7.9 | So why did I get the discount twice? | Strip the beat back. Spin a green token at $100. One discount brings it to $90. A second token appears and the total drops to $81. |
| 7.9–10 | That’s why I’m building RELAY. | Introduce the name and purpose with a beveled version of the supplied logo as the beat returns. |
| 10–13.8 | In one shared repo, agents post their plans and reserve work. | Push through a ring of workspaces into the agent map. Four pulses follow four paths. Each plan appears in time with the score. |
| 13.8–16 | One takes tax, the other takes shipping. | Dive into checkout.js. Lift the two reserved functions off the page as the narrator names each task. |
| 16–18.5 | They can work in the same file, side by side. | Bring both reservations into the same plane. Each agent works on a separate branch. |
| 18.5–21.5 | If they need the same code, they can queue up, | Switch to overlapping file reservations. Queue Gold and pass a glowing green signal across the screen when Blue releases the file. |
| 21.5–24 | or grab another issue while they wait. | Show the alternative. The shipping task is busy. The agent takes an independent reporting task from the team’s list. |
| 24–25.6 | And that discount? | Bring back the two discount tokens over the two file names. Bring the beat down to a pulse. |
| 25.6–28 | RELAY flags the matching edits | Open the example in the local checkout lab. Briefly magnify both 10% calculations. |
| 28–30 | so I can test both changes together. | Hit the combined test on the downbeat. Reveal $81, keep the cart discount, and show the $90 retest. |
| 30–33 | AI can check the fix against the GitHub issue. | Compare the proposed change with the issue. Applying the coupon once passes. A repeat-use test is missing. |
| 33–35.8 | I can send it back, or decide what ships. | Send the human reviewer’s request to Blue. The reviewer retains merge authority. |
| 35.8–40 | RELAY. Run more agents. Stay in control. | Resolve the rolling beat into chimes. The green handoff light meets the supplied logo as the two phrases land. |

## Suggested post

Two AI coding agents. Two passing changes. One very generous checkout.

In this simulation, each agent applies a 10% discount in a different file. Git combines the changes cleanly. A $100 cart comes out to $81 instead of $90.

That’s the part of working with multiple agents I keep coming back to. How do you catch a mistake that only exists when you put their work together?

I’m building RELAY so agents can share plans and reserve just the code they need. They can work side by side, queue up for the same code, or pick up another issue. Before merging, I can compare the changes, check them against the original GitHub issue, and send a correction back to the agent.

The dashboard footage uses simulated agents and sample data. I’m refining onboarding ahead of a private beta.

If you run multiple agents in one repo, what’s the hardest thing to catch in review?

#AI #CodingAgents #DeveloperTools #BuildInPublic

## Rebuild

Start with the [dashboard capture and setup](Teaser.md#production-notes) and [walkthrough typography](Walkthrough.md#rebuild). The new local Sound recordings in `tmp/teaser` are prem1.wav, prem2.wav and prem3.wav. The 120 BPM instrumental is premMusic.wav. Keep the original ensemble.wav and fx.wav in `tmp/film` and the supplied logo in `tmp/ensemble/brand.png`. The audio files and the matching Sound companion files stay local.

```sh
python creative/launch/premiere_art.py
python creative/launch/premiere_mix.py
python creative/launch/premiere.py draft stills
python creative/launch/premiere.py draft
python creative/launch/premiere.py
python creative/launch/check.py output/launch/RELAY-Premiere.mp4
python creative/launch/premiere_cover.py
```

The master is a 1920 × 1080 H.264 video with stereo AAC. Check the simulation badge across every frame. Scan two frames each second for accidental QR codes. Listen to the encoded master and inspect the changes of focus at phone size.
