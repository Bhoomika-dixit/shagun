# Shagun

A mobile-first wedding wishlist and digital shagun envelope. Hosts publish one guest link and printable QR; guests can send simulated gifts without signing in. No money moves.

## Run locally

Use Node.js 22 or later.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. For a quick walkthrough without Supabase, set `NEXT_PUBLIC_ENABLE_HOST_DEMO=true` in `.env.local`, restart the dev server, and choose **Try with sample data**. Demo edits stay in that browser; use sample names and a made-up UPI ID. Demo mode is disabled in production.

## Enable real host login and storage

1. In your Supabase project's SQL Editor, run these once in order: `host-schema.sql`, `guest-link-schema.sql`, `demo-ledger-schema.sql`, `shagun-stability-schema.sql`, `guest-name-schema.sql`, then `shagun-review-fixes-schema.sql`. Apply only scripts not already installed. These changes preserve existing invite tokens and demo gift rows. On an existing deployment, first apply the compatible migration, then deploy the updated host studio. Older tabs and the previous deployment can still save during the transition.
2. Under Supabase **Authentication → Users**, create an email/password test host and confirm their email. This build does not have public sign-up or password reset.
3. In `.env.local`, set `NEXT_PUBLIC_SUPABASE_URL` to the project URL and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the `sb_publishable_…` key. Never place a secret or service-role key in a `NEXT_PUBLIC_` variable. Restart Next.js after changing env values.
4. For deployed builds, set `NEXT_PUBLIC_SHAGUN_PUBLIC_ORIGIN` to the stable public HTTPS origin for this Supabase project in both Production and Preview. Host QR downloads and copied links always use that origin, not the preview hostname. Loopback addresses work without this setting for local development.

### Retire the legacy host save path

After the updated app is live and verified, ask hosts to reload. Keep legacy writes enabled while older tabs or the previous deployment may still be used. When the old build is no longer needed for rollback, run `shagun-retire-legacy-host-save.sql` once. The new app continues to save via `save_host_setup`; the old app cannot save after this step.

Start with `npm test`, `node --experimental-strip-types --test app/guest/guest-model.test.mjs`, `npm run typecheck`, or `npm run build` to check the project.

Publishing an empty wishlist takes the guest link offline; publishing a nonempty list again reuses the same QR. A pending demo gift can be retried across refreshes in the same browser tab when session storage is available. If the link is paused, an already-recorded gift can still be confirmed in that tab. Demo gift writes are throttled per wedding. The original standalone mock remains in `index.html`, `app.js`, and `style.css`. Shagun does not verify UPI IDs or process real payments.

Save the guest list and publish the wishlist to apply guest-name and language changes to the invite. A published invite can check one exact guest name at a time (ignoring case and extra whitespace), but never sends the full roster. Guests pick a match, use a typed name if unmatched, or leave the name blank. The host’s assigned language is shown first, followed by English; typed names and anonymous gifts get English only. Name selection is not identity verification, and hosted thank-yous are not payment receipts.

## Razorpay Checkout (test mode only)

Shagun can open Razorpay's own Standard Checkout rather than simulate the payment screen itself. The public sample at `/guest` can try the gateway, but its payments never appear in a host ledger. To test the ledger, use a published test-host invite. No real payment goes to the couple or to a host UPI ID.

1. Run `razorpay-test-schema.sql` once in the dedicated Shagun Supabase project. It leaves existing gifts, invite links, and host saves unchanged.
2. In the [Razorpay dashboard](https://dashboard.razorpay.com/), switch to **Test Mode** and obtain an `rzp_test_` key ID and its matching secret. Set `RAZORPAY_TEST_KEY_ID`, `RAZORPAY_TEST_KEY_SECRET`, and the dedicated project's `SHAGUN_PAYMENT_SUPABASE_SECRET` in `.env.local` or as server-only Vercel environment variables. Never paste secrets into chat, commit them, or prefix them with `NEXT_PUBLIC_`. Restart/redeploy after adding them. Without checkout configuration the existing, clearly marked simulation remains available.
3. In **Test Mode**, set payment capture to automatic. For recovery if a guest closes the tab after paying, register the HTTPS endpoint `/api/razorpay-test/webhook` for `payment.captured`, and set its matching independent secret as `RAZORPAY_TEST_WEBHOOK_SECRET`. The on-page flow also verifies via the API without a webhook.
4. Open a published test invite, select a wish, and give ₹501 with [Razorpay’s test details](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/#test-the-integration), not a real card or UPI account. Confirm the official checkout appears, success shows the bilingual thank-you if applicable, and the private host ledger adds one **Razorpay test · Verified** row even after status re-check. A dismissal or decline must not create a verified row. Check from a phone as well as desktop; available payment methods depend on Razorpay Test Mode settings.

The server creates the INR order, validates Checkout’s signature against its stored order ID, and checks Razorpay for a captured payment of the same amount. A missing callback can be recovered in the same browser tab or through the signed webhook. Pending checkout orders are never shown as verified gifts.
