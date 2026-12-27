# RELAY · Who’s changing what? · 45 seconds

**Reserve the part of the code you need.** Two agents can work in the same file when their functions are independent and they have separate branches. If they need the same code, one can wait or take another available assignment. A reviewer can then test proposed changes together before merging.

The [short cut](Teaser.md) stays intact. The longer edit uses the same four agents and voice, follows one pair through checkout, and leaves more time to read the outcomes. The dashboard uses the local demo. Plan labels, the issue picker, handoff and AI review are illustrations. This is a simulation throughout.

## Script and direction

[English captions](RELAY-Teaser-45s.en.srt) follow the spoken words.

| Seconds | Narration | Motion and focus |
| --- | --- | --- |
| 0–5 | Four AI coding agents. One repo. Who’s changing what? | Bring four enamel agents into one repository. Hold the question. |
| 5–9 | With Relay, agents share their plans before they edit. | Follow the colored branches to each plan. Keep the map in view as the four labels settle. |
| 9–11.7 | Each can reserve just one function. | Push into checkout.js on the sample dashboard. |
| 11.7–16 | So Blue can work on tax while Gold updates shipping in the same file. | Light up tax() first. Add shipping() alongside it. Hold both in one frame. |
| 16–19.5 | Need the same code? Queue up, | Switch to the whole-file example. Move to Queue Gold and click. |
| 19.5–22.4 | or take another issue. | Show the alternative. Pick an independent report from the team’s issue list while shipping is busy. |
| 22.4–25.5 | Relay hands it off when it’s free. | Return to Gold’s queue. Follow the light from Blue to Gold as the reservation changes hands. |
| 25.5–28.4 | Even a clean merge can hide a mistake. | Hold the two passing branches together, cart.js and payment.js. |
| 28.4–31.7 | Relay spots the same discount in two files. | Call out each 10% calculation on the captured test. |
| 31.7–34.8 | Test them together, and you see it twice. | Run the combined test. The total is $81. Keep one discount and show the corrected $90. |
| 34.8–38.7 | AI can check the fix against the original issue. | Match the change to the issue and show the missing test. |
| 38.7–41 | You decide what ships. | Show a reviewer sending the change request back to Blue. |
| 41–45 | How do you coordinate your agents? | Land the green light in the supplied logo. Leave the question on screen. |

## Suggested post

Two coding agents need to edit the same file. Should one wait?

It depends on what they’re changing.

One agent is updating sales tax. The other is working on shipping. They can reserve separate functions and work in parallel on their own branches. If they need the same code, one can queue up or take another issue.

That’s why I’m building RELAY. It helps agents share their plans before they edit and helps reviewers catch problems that only appear when changes come together.

In one checkout experiment, two agents each applied a 10% discount. Both changes passed alone. Together they turned a $100 cart into $81 instead of $90.

This 45-second walkthrough uses simulated agents and sample data. I’m refining onboarding as I prepare for a private beta.

If you run multiple coding agents in one repo, how do you decide when they can work in parallel?

#AI #CodingAgents #DeveloperTools #SoftwareEngineering #BuildInPublic

## Rebuild

Use the [teaser setup](Teaser.md#production-notes) and its existing dashboard captures. Keep the two additional Sound takes in `tmp/teaser/walk0.wav` and `tmp/teaser/walk1.wav`. The opening and closing use the original teaser narrator. The handoff uses the same speaker from `tmp/film/ensemble.wav`. The existing score is rearranged at its original tempo and the clicks follow the new edit. All production media stay local.

```sh
python creative/launch/walkthrough_art.py
python creative/launch/walkthrough_mix.py
python creative/launch/walkthrough.py draft stills
python creative/launch/walkthrough.py
python creative/launch/check.py output/launch/RELAY-Teaser-45s.mp4
```
