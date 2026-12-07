# Shagun guest page

Start the Next.js app and open http://localhost:3000/guest. This page is a standalone, no-login demo with fictional data. No Supabase configuration is needed to see it.

Pick a gift, add an amount (the target is not a minimum), add a name or stay anonymous, and choose a thank-you language. Review, then choose **Simulate UPI payment**. The confirmation is in memory only; nothing is charged or added to real totals.

The page does not read the host setup or guest list. Wiring it to a published wedding link and confirmed contributions depends on the schema in [docs/database-schema.md](../../docs/database-schema.md). The root README describes the existing host app.

Checks: `node --experimental-strip-types --test app/guest/guest-model.test.mjs` and `npm run build`.
