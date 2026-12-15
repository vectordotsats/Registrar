# Registrar

**Warehouse stock management for Nigerian businesses.** Know what you have, where it is, and who moved it, across every warehouse, from your phone.

- **Live app:** https://registrarapp.netlify.app
- **Android:** installable app (a Trusted Web Activity built from the live site)

---

## What it does

| Screen | What you can do |
|---|---|
| **Home** | See totals at a glance: products, warehouses, low-stock alerts and the latest stock movements |
| **Warehouses** | Add warehouses and see the stock in each one. Record **Stock in**, **Stock out** and **Transfers** between warehouses. Every movement is logged with who did it and when |
| **Products** | Your product list with unit (bag, carton…), pack size (e.g. 1 carton = 40 pieces) and a low-stock threshold. Quantities show in units and pieces |
| **Suppliers** | Keep your suppliers' contact details (admin only) |
| **Reports** | Stock levels, most-moved products and movement history, filtered by date (admin only, under Account → Reports) |
| **Account** | Profile, password, business details, staff login accounts, staff names and dark mode |

## Who can do what

| | Admin (business owner) | Staff |
|---|:-:|:-:|
| View warehouses, products and stock | ✅ | ✅ |
| Record stock in / out / transfers | ✅ | ✅ |
| Add, edit or delete warehouses | ✅ | — |
| Suppliers and Reports | ✅ | — |
| Business details and the business code | ✅ | — |
| Create staff logins, reset their passwords | ✅ | — |

Each business only sees its own data, and admin-only actions are enforced in the database with Row Level Security (RLS), not just hidden in the app (from migration 08).

## How signing in works

- **Admins** sign up with their email. A 6-digit code is sent to confirm it. After that they sign in with **email + password**.
- **Staff** don't need an email. The admin creates their account under **Account → Login Accounts**, and staff sign in with:

  | Field | Example |
  |---|---|
  | Business code | `mamaputfoods` |
  | Username | `tunde` |
  | Password | set by the admin |

**The business code** comes from the business name, using letters and numbers only. If two businesses have the same name, the later one gets a number (`mamaputfoods2`). Because the code tells businesses apart, two businesses can both have a staff member called `tunde`.

- The admin finds the code (and can **Copy**, **Share** or **change** it) under **Account → Business Details**.
- Staff only type the code once, because their phone remembers it.
- A shared link like `/login?code=mamaputfoods` fills it in for them.

---

## Tech stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS 4**
- **Supabase**: Postgres database, Auth, Row Level Security
- **Resend**: sends the email verification codes
- **Netlify**: hosting, deploys automatically from GitHub `main`
- **PWA** (service worker + manifest), wrapped as an Android app with PWABuilder

> ⚠️ Next.js 16 has breaking changes from older versions. Before changing framework code, check the docs that ship with it in `node_modules/next/dist/docs/` (see `AGENTS.md`).

## Project layout

```
src/
  app/
    (protected)/        pages that need a login
      dashboard/        Home
      warehouses/       warehouses, stock in/out/transfers, movement log
      products/
      suppliers/
      reports/
      settings/         Account (all its sections, incl. Reports)
    login/  register/  welcome/       sign-in, sign-up (+ email code), first-time guide
    api/
      register/         creates the business + admin account
      otp/              sends / checks email verification codes
      auth/username/    business code + username → sign-in lookup
      business/code/    checks whether a business code is free
      staff/            create / delete staff logins; profile, password and business updates
      onboarding/       marks the welcome guide as seen
  components/
    layout/             app shell, sidebar + bottom nav, auth provider
    ui/                 reports, business details, dialogs, connection status
  lib/                  Supabase clients, helpers, business-code cleaning
  middleware.ts         sends logged-out users to /login
supabase/               database migrations (run in order, see below)
scripts/                one-off maintenance scripts
public/                 icons, service worker, .well-known/assetlinks.json (Android)
```

---

## Running it locally

**1. Install**

```bash
npm install
```

**2. Environment variables.** Create `.env.local` in the project root:

| Variable | Where to find it | Used for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | Connecting to the database |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API | Browser access (limited by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API | Server-only tasks: creating accounts, sign-in lookups. **Never expose this in the browser** |
| `RESEND_API_KEY` | resend.com → API Keys | Sending email verification codes |

**3. Database.** In the Supabase SQL Editor, run the migrations in `supabase/` **in order**. Each one is safe to run again.

| File | Adds |
|---|---|
| `01_warehouses_migration.sql` | Warehouses, stock per warehouse, stock movements |
| `02_warehouse_admin_rls.sql` | Only admins can change warehouses (`is_admin()` helper) |
| `03_onboarding_flag.sql` | `users.has_onboarded`, so the welcome guide shows once |
| `04_suppliers.sql` | Suppliers (admin only) |
| `05_product_unit.sql` | Unit per product (bag, carton…) |
| `06_product_pack_size.sql` | Pieces per unit |
| `07_business_code.sql` | Business codes, plus usernames that are unique per business |
| `08_business_isolation.sql` | Each business only sees its own warehouses, stock, movements and suppliers; sign-up codes are server-only; users can't change their own role or business |
| `09_products_archive_and_moved_by.sql` | Safe product removal (archive products with history, delete unused ones) and "Done by" stamped from the signed-in user |
| `10_phone_and_single_session.sql` | Phone number per account (unique, +234 form) for phone login, and the active session id for one-device-at-a-time sign-in |
| `11_record_movement.sql` | `record_movement()`: records stock in / out / transfers in one safe step (no lost updates, no half-saves, retries counted once), stock never below 0 with the shortfall noted |
| `12_undo_movement.sql` | `undo_movement()`: undo a save by recording the opposite movement (original kept, marked undone); admins any time, staff their own within 24h; movements remember who recorded them by account |

> **Not in the repo yet:** the base tables these build on (`businesses`, `users`, `products`, `staff_members`), their RLS policies and the trigger that creates a `users` row for each new sign-up. They were set up directly in Supabase. A fresh project needs these first.

**4. Start**

```bash
npm run dev     # http://localhost:3000
```

Other commands: `npm run build` (production build), `npm run lint`.

---

## Deploying

Netlify builds from GitHub **`main`** automatically.

- All four environment variables above must be set in **Netlify → Site configuration → Environment variables**. If they're missing, the login page loads forever.
- When something looks stale or broken after a deploy, redeploy with **"Clear cache and deploy site"**.
- **New migration?** Run it in Supabase **before** pushing code that depends on it.

## Android app

The APK is a Trusted Web Activity made with [PWABuilder](https://www.pwabuilder.com) from the live site. Package name: `app.netlify.registrarapp.twa`.

- **Keep the signing key safe.** That's the `signing.keystore` plus its alias and passwords from the PWABuilder download. Every new APK must use the same key.
- `public/.well-known/assetlinks.json` must contain that key's SHA-256 fingerprint. If it doesn't match, the app shows a browser URL bar at the top.
- After changing the key or `assetlinks.json`, **uninstall the old app and then install the new APK**, because Android caches the check.
- To check, open https://registrarapp.netlify.app/.well-known/assetlinks.json.
- Web changes appear in the app automatically, with no new APK needed. Only rebuild the APK for icon, name or signing changes.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Login stuck on the purple loading screen | Environment variables missing on Netlify → add them, then redeploy with clear cache |
| URL bar shows at the top of the Android app | `assetlinks.json` doesn't match the APK's signing key → see *Android app* |
| PWABuilder or the APK gets sent to `/login` | `middleware.ts` must not intercept `sw.js`, `manifest.webmanifest`, `.well-known` or static files |
| Build fails on the Account page | `settings/page.tsx` uses `useSearchParams` and must stay wrapped in `<Suspense>` |
| "Database error checking email" on sign-up | Leftover rows in Supabase's auth tables after a manual data wipe → clear those too |

## Maintenance scripts

`scripts/reset-users.mjs` deletes **all** accounts and businesses so you can start fresh. It reads `SUPABASE_SERVICE_ROLE_KEY` from `.env.local`. **This can't be undone.** Never run it against the live database unless you mean to wipe it.

```bash
node scripts/reset-users.mjs
```
