# ChowKart

Shop smart, chow better. ChowKart turns a naira budget into a grocery list priced at the user's own markets and shops, plus the Nigerian meals that list can cook.

- **Frontend:** React 19, Vite, Tailwind CSS 4, installable PWA
- **Login and database:** Supabase (email/password, Google, password reset; Postgres with row-level security)
- **Hosting:** Vercel (static site + the Chowie function in `api/`)
- **AI:** Chowie chat via the Anthropic Messages API (server side only; default model `claude-sonnet-5-5`)

## Run locally

1. Install: `npm install --legacy-peer-deps`
2. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_ANON_KEY` (Supabase → Project settings → API) and, for Chowie, `ANTHROPIC_API_KEY`.
3. Start: `npm run dev` (app and Chowie API on http://localhost:3000)

## Database

- Schema and access rules: `supabase/migrations/` (apply in order).
- Starting shops: `supabase/seed.sql`. Sample prices ship inside the app (`src/data/nigerianCatalog.ts`); the database holds only real prices that admins enter.
- Access-rule tests: `npm run test:db` runs every migration on an in-memory Postgres and checks that users only see their own data, only admins can change prices and shops, and price reports start as "pending".

### Make someone an admin

After they have signed up once, run this in the Supabase SQL editor:

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'their.email@example.com';
```

Admins are not listed anywhere in the app code.

## Deploy (Vercel)

The Vercel project builds with `npm run build` and serves `dist/`. Set these environment variables in Vercel:

| Variable | Where it's used |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Browser (login + data) and Chowie (checks the user's sign-in) |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Chowie function only. The key turns Chowie on; remove it and redeploy to turn Chowie off. `ANTHROPIC_MODEL` defaults to `claude-sonnet-5-5`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only. Account deletion, and the Chowie rate-limit call. |

In Supabase → Authentication → URL Configuration, set the **Site URL** to the Vercel address and add `https://<your-domain>/**` to the redirect URLs, so confirmation, Google and password-reset links come back to the app.
