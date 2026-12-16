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


### Direct UPI gifts (optional)

Apply `direct-upi-schema.sql` after `shagun-review-fixes-schema.sql` in a staging database first.
No existing invite or public sample exposes an account or accepts real payments by default.
In Host Studio, opt in under **UPI details**, save, then **Publish wishlist changes**.
Only people holding the published invite link can read the opted-in UPI ID; invite links can be forwarded.
Turning off direct UPI and republishing, or pausing the invite, hides payment details on subsequent loads.
A payment QR or ID an invite recipient already copied cannot be revoked by Shagun.

Guests choose a wish and an amount, open a compatible UPI app or scan the separate payment QR,
then report their payment reference. Money goes directly to the couple. Shagun never initiates
a transfer on page load, and neither the app launch nor a guest report is proof of receipt. The
host checks their own bank/UPI app for the exact reference and amount before marking a gift received.
On phones without a compatible UPI handler, scan the QR from another device. The public sample
and demo ledger remain simulations, separate from direct UPI gifts.
