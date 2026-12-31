# RELAY Commerce Assurance

Track 8 prototype, version 0.1. This is a separate, offline verifier for a shopping assistant’s proposed reply. The stores, assistant drafts and sales are simulated. The checks run in the browser. There is no model key, network inference, customer messaging, order placement or reservation.

## Try the demo

Use Node.js 24. From the project root run `node commerce/serve.mjs`, then open [the local verifier](http://127.0.0.1:4388/). Stop it with Ctrl+C. This server only exposes the verifier assets on loopback. It requires no package installation. The existing RELAY server and database are separate.

1. Start on **Mixed offers**. The cheaper store cannot deliver tomorrow. The faster store charges more. All five claims have individual support. Neither store can supply the whole offer. Compare the two corrected options under **Shopper preview**.
2. Set Koramangala’s price to 3999 and click **Verify promise**. The exact same draft now passes. Try editing the size or using an unserved PIN. Switching language replaces the draft and preserves the current store edits. Switching scenario or resetting restores sample records.
3. Select **Last pair sold**. Run the check to simulate a sale after a preliminary approval. Open **Receipts** and download the result to inspect the original and final records.
4. Try **Missing data** or **Unclear wording** to see a cautious reply. The review state asks for a person to investigate. It does not open a support ticket.
5. Open **Benchmark** and run the generated cases. In this simulation all methods see the same starting drafts. The one-store check shows the result before revalidation.

Use fictitious data. The last 50 receipts stay in tab memory. Downloaded JSON includes the draft and record snapshots. It is a local debugging record, with no signature or independent proof.

## How the verifier works

- `language.mjs` uses a supervised nearest-neighbour classifier over labelled phrases. It masks the numbers and compares words, adjacent words and short character sequences. A close, sufficiently distinct match selects a decoder. The decoder reads the exact value. Similarity is a measure of wording overlap. It cannot certify the offer.
- The supported scope is one pair of black or white sneakers, UK size, exact whole-rupee price, positive availability, estimated delivery in days, and a return window or exchange-only policy. Use the destination PIN field for location. Short English, Hindi and Hinglish examples are included. Unknown phrases, negation, conflicting values and missing claims should go to review. This limited vocabulary cannot handle arbitrary conversations. Shopper previews use English.
- `assurance.mjs` checks all five claims on the same eligible record. A complete matching record suffices even if another source is down. Without a match, incomplete data leads to review. With known conflicts, RELAY builds alternatives from available records for the same variant and PIN, checks them and renders fixed wording. It never forwards the raw draft.
- The final check rereads the record array. A local simulation can change stock in between. Real providers would need authenticated data, freshness limits and an atomic stock hold to guarantee a purchase. A successful check only describes the available snapshot.
- `scenarios.mjs` builds 500 template-based regression cases, including 100 valid controls and 30 unavailable sources. Labels come from how each example is constructed. The unchecked column shows the effect of passing every draft. Separate checks allow any supporting store for each claim. One store requires the entire offer at the start. RELAY repeats that check at display time. These tests do not measure performance on unseen conversations, promise failure rates at a retailer or financial impact.

## Reproduce the checks

The first command runs without external packages. The optional offline packager uses esbuild in the project lockfile. The browser test uses the existing playwright-core package and installed Chrome. Run from the project root with the development dependencies installed for those two commands.

```sh
node --test commerce/tests/assurance.test.mjs
node commerce/build.mjs
node commerce/tests/browser.mjs
```

Open `output/commerce/RELAY-Commerce-Assurance.html` directly in Chrome to present without a server. The packager can use an optional local `output/commerce/Cover.png` thumbnail and otherwise keeps the included sneaker icon. The browser test writes screenshots to `tmp/commerce`. Generated files stay outside Git. To test the source server instead, pass its local URL to the browser test.

For a retailer pilot, first compare against independently labelled replies and authorised read-only records. Measure unsupported approvals, valid replies held, review rate and added response time. Test customer outcomes separately before making claims about cancellations.
