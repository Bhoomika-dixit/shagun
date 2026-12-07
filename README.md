# Shagun

A mobile-first wedding wishlist and digital shagun envelope. This first build is the **host studio**: sign in, add your guests and their optional languages, set wishlist targets in rupees, and save a UPI ID for later.

## Run locally

Use Node.js 22 or later.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. For a quick walkthrough without Supabase, set `NEXT_PUBLIC_ENABLE_HOST_DEMO=true` in `.env.local`, restart the dev server, and choose **Try with sample data**. Demo edits stay in that browser; use sample names and a made-up UPI ID. Demo mode is disabled in production.

## Enable real host login and storage

1. Run `host-schema.sql` in your Supabase project's SQL Editor. It creates a private per-host setup, protected by row-level security.
2. Under Supabase **Authentication → Users**, create an email/password test host and confirm their email. This build does not have public sign-up or password reset.
3. In `.env.local`, set `NEXT_PUBLIC_SUPABASE_URL` to the project URL and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the `sb_publishable_…` key. Never place a secret or service-role key in a `NEXT_PUBLIC_` variable. Restart Next.js after changing env values.

Start with `npm test`, `npm run typecheck`, or `npm run build` to check the project.

The original standalone mock is still in the repository (`index.html`, `app.js`, `style.css`). The new app does not yet publish a guest page, verify a UPI ID, or process payments.
