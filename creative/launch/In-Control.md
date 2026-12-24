# Relay • In Control

**Run more agents. Stay in control.** A developer should be able to give three coding agents one repository and still know who can edit each file, which changes overlap and what needs a human decision.

[Try the sample workspace](https://relay-agent-demo.akhilesh-r-3612.chatgpt.site/) · [29-second captions](Relay-In-Control-29s.en.srt) · [25-second captions](Relay-In-Control.en.srt) · [Original film and setup](README.md)

## Script and shot plan

The main cut runs for 29 seconds. The green light represents permission to edit a file. It becomes the green node in the Relay logo.

| Seconds | Narration | Picture and sound |
| --- | --- | --- |
| 0.00–1.50 | Three coding agents. | Three enamel agents turn toward the viewer in sequence. Mint lands between Blue and Gold. |
| 1.50–2.97 | One GitHub repo. | Pull back through floating windows. Three paths converge on the same storefront repository with a soft click. |
| 2.97–5.78 | With Relay, agents reserve files before they edit. | Sweep into daylight. The cursor selects New lease. Blue reserves pricing and Mint reserves receipts. Push closer as Gold hits a busy file. |
| 5.78–6.92 | File taken? | Isolate the pricing file. Gold clicks Wait in line. Keep Blue on the left throughout. |
| 6.92–9.37 | Relay hands it off when it’s free. | Blue releases the file. Pan the sound with the green light as it crosses to Gold. Gold catches it and the label changes to Reserved. |
| 9.37–11.74 | Two agents write the same fix? | Two editors rise together. Watch the discount line appear in both cart and checkout. Each would take ten dollars off the order. |
| 11.74–14.54 | Relay flags it, even in different files. | Fly between the editors. Click Compare fixes. The two changes move forward on separate cards. |
| 14.54–17.04 | You choose which agent keeps going. | Hover over Gold. Swing across to Blue on the beat. Blue comes forward as Gold pauses. Metal links connect the files. |
| 17.04–18.58 | And with AI review, | Follow the surviving change into review. Float the original GitHub issue just above it. |
| 18.58–21.72 | check each change against the original issue. | Move close enough to read the two requirements. The discount passes. A second accent draws attention to the missing test for repeated use. |
| 21.72–24.37 | You decide what ships. | Click Request changes. The review slides out as the reviewer asks Blue to test applying the coupon twice. The send button turns green. |
| 24.37–25.52 | Relay. | Race through the green trails. The light settles into the supplied logo as the wordmark comes into view. |
| 25.52–29.00 | Run more agents. Stay in control. | Slide the mark left. Reveal the closing line in two beats. Hold the demo code steady through the last frame. |

The 25-second cut shares the opening through 11.74. It shows the decision inside the conflict panel and omits the extra spoken line. The review starts at 14.54, the reviewer responds at 18.57 and the logo arrives at 20.37.

## What viewers are seeing

The storefront and issue are fictional. The controls are simplified for the film. Cooperating agents reserve files through Relay. On release, Relay checks that the next agent in line is still eligible. Mint can work independently while Gold waits.

Two different files can still introduce the same behavior. A reviewer can pause a competing change and link the files for future runs. Optional AI review compares proposed work with the issue. The example illustrates a missing test. A human sends feedback to the agent. No merge occurs in the film.

See [reservations](../../server/leases.js), [queue tests](../../tests/waitlist.test.js), [conflict tests](../../tests/conflicts.test.js), [review tests](../../tests/review.test.js) and [the dashboard](../../src/main.jsx). Local tests exercise decision paths with sample data. The AI verdict in the film is staged.

## Rebuilding the edit

Use the [first film’s dependencies](README.md#making-another-cut). Keep the supplied square 2048-pixel logo at `tmp/ensemble/brand.png`. The new narration goes in `tmp/film/ensemble.wav`. Retain the original Sound score and effects in `tmp/film/score.wav` and `tmp/film/fx.wav`. The files are stereo 48 kHz PCM16. These local inputs and the rendered video stay outside Git.

```sh
python creative/launch/ensemble_art.py
python creative/launch/mix.py ensemble
python creative/launch/ensemble.py draft stills
python creative/launch/ensemble.py draft
python creative/launch/ensemble.py
python creative/launch/check.py output/launch/Relay-In-Control.mp4
```

For the main cut, also keep the first film’s narration at `tmp/film/voice.wav`. The mixer takes one sentence from that performance and repeats eight beats from the original score. Run these commands after generating the art.

```sh
python creative/launch/mix.py extended
python creative/launch/ensemble.py extended draft stills
python creative/launch/ensemble.py extended
python creative/launch/check.py output/launch/Relay-In-Control-29s.mp4
```

The art pass also generates the original shared controls. The renderer samples four moments per frame during fast moves. It draws the 3D agents, chain, cursor and travelling light separately from the projected interface and logo. The mixer tightens pauses and reduces the music under speech. The export check decodes the entire film and reads the demo code at three times and two sizes.
