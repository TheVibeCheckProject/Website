# Personal video cards: how an order travels

Nobody has to touch an order. The owner hears about one only when it needs a decision.

1. **`video-card.html`** draws the buyer's card as they type (`js/gift-cards.js`, a copy of
   `templates/gift_cards.js` in the TiktokVideos repo: change it there, then copy it here).
2. "Continue to payment" saves an unpaid draft: `POST /orders` on the Cloudflare worker **`vibe-orders`**
   (`workers/video-orders.js`, D1 database `vibe-orders`). Photos are shrunk to a JPEG on the buyer's own device first.
3. Stripe's Payment Link opens with `?client_reference_id=<draft id>`.
4. Stripe calls `POST /stripe` on the worker. The signature is checked, and the draft becomes `paid`.
5. The Mini runs `python orders.py run` (TiktokVideos repo) every few minutes: it makes the video, measures it, emails it
   from wecare@ through Zoho, and marks the order `sent`.

An order is `held` for the owner when its message contains a web address, a threat, abuse or explicit content, or when
money arrives with no card attached (someone opened the bare payment link). `python orders.py status` lists those;
`release <id>` makes one; refund in Stripe to decline it.

What's erased: unpaid drafts after 2 days (nightly job, so within 3); sent orders after 30 days, on the worker and on the Mini;
held or failed orders after 60.
`privacy.html` says the same. Change both together.

## Settings

| Where | What |
|---|---|
| worker secret `PIPELINE_TOKEN` | the Mini's key; the same value is in `secrets/orders.json` there |
| worker secret `STRIPE_WEBHOOK_SECRET` | from the Stripe webhook (`whsec_...`) |
| worker secret `STRIPE_PAYMENT_LINK_ID` | which payment link is the video card (`plink_...`) |
| `video-card.html` `data-link` | the public link (`https://buy.stripe.com/...`); empty = orders closed |
| `scripts/newsletter/email.js` `VIDEO_CARD_OPEN` | the Sunday P.S. |

Deploy the worker: `npx wrangler deploy -c workers/video-orders.toml`

## Opening orders (all in one push; `npm test` checks they agree)

1. Stripe: one Payment Link, $2.99, quantity fixed at 1, no custom fields, after payment redirect to
   `https://thevibecheckproject.com/video-card.html?order=done`.
2. Stripe webhook to `https://vibe-orders.caseagent72401.workers.dev/stripe` for `checkout.session.completed` and
   `checkout.session.async_payment_succeeded`. Set the two Stripe secrets on the worker.
3. Put the link in `data-link`, remove the `noindex` line, take `video-card.html` out of the skip list in
   `scripts/build/generate-sitemap.js`, set `VIDEO_CARD_OPEN = true`, then `npm run build` and `npm test`.
