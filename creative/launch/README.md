# Relay • Once

See [In Control](In-Control.md) for the second film, which follows three agents from file reservations to a human review.

A 25-second launch film for developers running several coding agents on one GitHub repository.

**Run more agents. Do the work once.** One review decision can change what happens on the next run. A coupon deducted twice makes the cost visible. The viewer sees the same two files again after the reviewer links them.

## Script and shot plan

The times below mark the picture edit. The [caption file](Relay-Once.en.srt) follows the spoken words.

| Seconds | Voiceover | Camera and action |
| --- | --- | --- |
| 0.00–1.50 | Two coding agents. | A pair of enamel heads turns toward the lens. Hold the two silhouettes apart. Blue and Gold keep their colors throughout. |
| 1.50–3.18 | Two different files. | Pull through layers of workspace windows. Let the agents recede into badges above the cart and checkout editors. |
| 3.18–4.84 | The exact same fix. | The same green line appears on both sides. A ten-dollar deduction lands under each editor. |
| 4.84–6.81 | Git sees a clean merge. | Fly between the editors. Their file names float beside a green check. Git can combine these edits cleanly. The checkout would still be wrong. |
| 6.81–9.23 | Relay spots the duplicate across pull requests. | The background turns violet. A warning lands. Fly into Conflicts and push in on the evidence. Click Compare fixes. |
| 9.23–11.68 | You choose which agent keeps going. | The comparison comes forward. Select Blue. The outline and Keep working label move together. |
| 11.68–13.22 | Pause the other. | Track down to Gold and Pause retries. The pointer sweeps toward the file-pair option. |
| 13.22–15.46 | Link the files. | Select the rule and confirm the combined action. Two polished links rotate into place on the metallic snap. |
| 15.46–18.22 | Next time, the second agent waits its turn, | Pull out to the same pair. Blue reserves the cart. The link stays visible as Gold waits for checkout. |
| 18.22–20.34 | before it writes a single line of code. | Push in on Gold. Zero duplicate lines in this example. |
| 20.34–21.93 | Relay. | Turn the camera through the mark. Settle the dimensional icon beside the wordmark. |
| 21.93–25.00 | Run more agents. Do the work once. | Resolve the headline in two beats. Hold the code steady for a phone scan. |

[Try the sample workspace](https://relay-agent-demo.akhilesh-r-3612.chatgpt.site/). Open **Conflicts** and choose **Compare fixes** or **Try a checkout conflict**.

## What the demonstration means

This is a staged example with fictional pull requests and simplified controls based on [the interface](../../src/main.jsx). Blue and Gold stand for cooperating agents. The same added line is an example of evidence a human should check. In the film the reviewer confirms the file pair. An agent checks for a pause on its next status call. On a later run the rule blocks concurrent reservations and the second agent can queue. Other work can continue. Both pull requests remain open for human review. Zero describes the waiting agent in this example. It is not a customer benchmark or a promise to catch every duplicate.

The [product brief](../../PRODUCT.md), [conflict tests](../../tests/conflicts.test.js) and [reservation logic](../../server/leases.js) describe these choices.

## Making another cut

Run from the repository root after installing the project packages. The film uses Inter and JetBrains Mono from the existing frontend dependencies. The renderer needs Python 3.12, Pillow, fonttools with Brotli, ReportLab, NumPy, SciPy, ModernGL with glcontext, imageio-ffmpeg and an OpenGL 3.3 context. The optional export check also uses zxing-cpp.

The original Sound recordings are local production assets. Keep the stereo 48 kHz PCM16 takes in the ignored directory `tmp/film` as `voice.wav`, `score.wav` and `fx.wav`. The edit points refer to those specific takes. For a new reading, reconform the times in `mix.py` and update the captions. Generated assets, audio and video stay out of Git.

```sh
python creative/launch/art.py
python creative/launch/mix.py
python creative/launch/render.py draft stills
python creative/launch/render.py draft
python creative/launch/render.py
python creative/launch/check.py
```

The draft and contact sheet are local proofs. The master is `output/launch/Relay-Once.mp4`. The fragment shaders draw the studio lighting, enamel agents, cursor, chain and logo from geometry. The renderer projects the interface onto independent planes and samples multiple instants during fast movement. Sound supplied the dry narration, instrumental and effects separately. The mix removes the stray vocal pickup, shortens gaps, and lowers the instrumental under the narration.
