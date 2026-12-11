# Shagun guest page

Open http://localhost:3000/guest for the no-login sample wedding. It runs without Supabase. Contributions are simulated and stay in memory. Nothing is charged or added to a ledger.

## Publish a real wedding wishlist

1. Configure the Supabase project URL and publishable key in `.env.local` as shown in the root README.
2. Run `host-schema.sql`, then run `guest-link-schema.sql` once in the Supabase SQL Editor.
3. Sign in as a host, add at least one wish and save. Under **Guest link**, select **Publish saved wishlist** and copy the URL. Open it in a signed-out browser on the same deployed app. Use the public deployment URL for a second phone; localhost will not work there.
4. Save and **Republish** to update the same link. **Turn off link** hides the wishlist on the next request. Republish re-enables the existing link.

The read API returns only the couple’s display names plus public wishlist items. It does not use the private guest list, the host’s UPI ID, or a service key. The link is unlisted, not authentication: anyone who has it can see the published wishlist. Previously opened pages or copies are not recalled when a link is disabled.

The current host form still saves into `host_setups`. Publishing copies only the public fields to `weddings` and `wishlist_items`; it does not migrate the private guest list. The contribution ledger and real UPI are out of scope for this change. See [database design](../../docs/database-schema.md).

Checks: `node --experimental-strip-types --test app/guest/guest-model.test.mjs` and `npm run build`.

### Private demo ledger

After the existing two SQL files, apply `demo-ledger-schema.sql`. Keep the
`shagun_private` schema out of the Data API's exposed schemas. No extra
environment variables are required. Apply the SQL before deploying this feature.

On a published link, **Simulate UPI payment** saves one demo gift before the
thank-you appears. A retry from the same review uses the same request ID.
The standalone sample link still saves nothing. In the host page, select
**Refresh ledger** to see the latest gifts; only the host can read their own.
Disabled links and unpublished wishes reject new submissions. No payment
gateway, UPI transfer, or real totals are involved.

Two-device check: publish a wish for Japan trip, open the link on another
device, leave the name blank and simulate ₹501. Pick Kannada or Gujarati and
confirm the corresponding thank-you. Tap **Refresh ledger** on the host
device: exactly one ₹501 entry appears as **Anonymous** and **Simulated**.
