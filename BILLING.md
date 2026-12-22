# Relay plans and billing

## What the team gets

Local checks, independent review, agent keys, reservations, waiting and handoffs are free. On a hosted installation the optional AI subscription covers **one GitHub repository on one installation**. One fixed monthly price buys an allowance of model requests. Relay does not purchase additional requests. The operator chooses the price in Stripe and sets the allowance on the host. The default self-hosted installation uses the operator’s provider keys without a Stripe account.

The administrator who starts checkout becomes the billing owner. They can use **Settings → Review plan on Stripe** to review the recurring price before confirming. Only that GitHub identity can open the billing portal. Signing in again shows **Manage my subscriptions** even if the payer has since lost repository access. A reviewer cannot start checkout or change the budget.

**Switching to local checks and uninstalling the GitHub App both leave billing unchanged.** Use the portal to cancel the subscription. A new GitHub installation requires a new entitlement. Check the previous one before starting a new subscription. There is no automatic transfer of billing ownership. The operator must handle a lost payer account, an abandoned checkout by another administrator or a disputed charge through support.

After a reinstall, Settings shows the payer a warning and a separate portal link for each previous installation that may still bill them. Check the installation number before making changes. Previous accounts owned by a different payer remain private.

## How Relay counts requests

Every attempted model batch counts once, including a failed provider request. A PR can require several batches. Cached comparisons and local decisions use no allowance. A daily cap and a billing period cap apply together. PostgreSQL reserves both in one transaction before dispatch.

- **Settings → AI usage and limits** shows usage today and over the last seven UTC dates. An administrator may lower the daily cap, set zero to stop new requests or restore the host maximum. A daily change never resets earlier usage.
- The billing period counter resets when Stripe reports a new subscription or a new period start. Repeated notifications and changes within the same period preserve the count.
- When AI is unavailable, select local review for the repository to continue with people. This changes the verification policy, clears previous confirmations and rechecks open proposals.
- The service measures requests. Actual inference costs depend on the provider and input sizes. Set provider spending controls independently.

## Configure an isolated test installation

1. Use a dedicated database, a test GitHub repository and an approved model endpoint. Test Stripe credentials can still result in genuine model requests once the test subscription activates. Use a test provider for billing exercises.
2. Create a fixed-price recurring monthly Stripe Price. Relay expects one licensed item, quantity one and a positive unit amount. Enable the [customer portal](https://docs.stripe.com/api/customer_portal/sessions/create) for payment details, invoices and cancellations. Disable plan swaps and quantity changes. Relay expects the default Stripe-hosted checkout and portal domains.
3. Set the following host secrets and configuration. Keep them out of client code and Git.

| Variable | Expected value |
| --- | --- |
| `BILLING_MODE` | `stripe` to enable billing or `self-hosted` to leave it off |
| `STRIPE_LIVE` | `false` for the test installation |
| `STRIPE_SECRET_KEY` | The server-side test key beginning with `sk_test_` |
| `STRIPE_PRICE_ID` | The monthly test price beginning with `price_` |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for this endpoint beginning with `whsec_` |
| `AI_CALLS_PER_PERIOD` | Positive whole number of model requests included in a period |
| `DAILY_MODEL_CALLS` | Host ceiling per repository per UTC day, default 100 |
| `MODEL_URL`, `MODEL_NAME`, `MODEL_KEY` | Configured provider and server-side credentials |

4. Configure the Stripe webhook at `https://YOUR-HOST/webhooks/stripe`. Forward the unmodified body and signature header for [signature verification](https://docs.stripe.com/webhooks/signature). Subscribe to [subscription events](https://docs.stripe.com/billing/subscriptions/webhooks) for `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `checkout.session.completed`, `invoice.paid` and `invoice.payment_failed`.
5. Install dependencies with `npm ci`. Run `npm run build` and `npm start`. Select AI verification during setup. The dashboard should show that the plan is on hold. Open checkout and complete the Stripe test flow. Approving the review method alone cannot authorize a charge.
6. Test failed payments, scheduled cancellation, renewal, duplicate webhooks and an expired checkout before any live rollout. Check that a second repository stays free and that its users cannot open the first repository's billing portal. Verify the allowance and daily cap separately.

## Operations and recovery

The server generates a customer per account and uses [idempotency keys](https://docs.stripe.com/api/idempotent_requests) for customer and [Checkout Session creation](https://docs.stripe.com/api/checkout/sessions/create). It stores Stripe IDs, account and installation identifiers, the payer's GitHub ID, subscription state, period dates and counters. Payment details are entered on Stripe. A browser return URL does not grant access.

The server uses a signed event to reload the customer's current subscriptions. Access requires the expected account metadata, customer, environment, price and quantity, an active subscription with a paid latest invoice, a current period and a recent successful refresh. Cancellation at period end preserves access until that date while these conditions remain true. A delinquent, paused or expired subscription cannot dispatch new AI calls.

The billing owner can use **Refresh billing status** if an update is delayed. A background task also claims up to 20 due accounts per minute per instance. A successful subscription check schedules another in 30 minutes. Stale proof older than two hours stops new AI calls. Monitor the age of `subscriptions.checked` and the backlog of `subscriptions.next_check`. Payment event IDs expire after roughly 30 days. Retain subscription records for customer support and reconcile Stripe before any database deletion or restore.

Automated coverage in `tests/billing.test.js` uses the installed Stripe SDK's test signature helper with simulated customer, checkout, invoice, subscription and portal responses. `tests/browser.mjs` exercises the hosted settings and unpaid gate on loopback. These tests do not take a payment. Live payments require separate live environment credentials, a verified webhook, operator approval of the price and allowance, and a validated rollout.
