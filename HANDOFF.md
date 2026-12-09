# Registrar — Project Handoff (context for a new chat)

Last updated: 9 Dec 2026. Paste or attach this file at the start of a new chat, or ask Claude to read `HANDOFF.md` in the Registrar folder.

---

## 1. What Registrar is

A **business product**: a simple stock and warehouse management app for **Nigerian retailers and distributors** (wholesale and retail mixed, not supermarket-style standard pricing). The core job is to show **what stock you hold, in which warehouse, and when it is running low**. Sales, invoicing and customer debt were part of an earlier version and have been removed from the current UI. Treat that as a deliberate simplification.

- **Live web app:** https://registrarapp.netlify.app (Netlify)
- **Android app:** a TWA (Trusted Web Activity) APK made with **PWABuilder** from the live site
- **GitHub:** `vectordotsats/registrar` (public), branch `main`
- **Local folder:** `/Users/admin/Desktop/vector-sats/god-tier/Registrar`
- **Owner:** Vector. All git commits are authored as **Vector <vectorsats02ozo@gmail.com>**, never as Anthropic/Claude, with no "Co-authored-by: Claude" trailer.

## 2. How Vector likes to work (important)

- **Keep it as simple as possible.** Fewer fields, fewer screens. Simplicity is the product's selling point.
- **Mobile first.** Most users are on phones. Check every change at phone width.
- **One change at a time.** Vector gives a numbered list, then says "unto the next" / "let's go over to the next". Do item 1, report briefly, wait, then do the next.
- **Short, direct replies.** No long recaps.
- Vector pushes back when something's wrong. Accept the correction and fix it.
- Claude picks the commit messages, based on what changed.

## 3. Tech stack

- **Next.js 16.2.4** (App Router), **React 19.2.4**, TypeScript, **Tailwind CSS v4**. Note `AGENTS.md`: *"This is NOT the Next.js you know"*. Check `node_modules/next/dist/docs/` before relying on Next APIs from memory.
- **Supabase**: Postgres, Auth, RLS. Packages: `@supabase/ssr`, `@supabase/supabase-js`. Region: **EU Central**.
- `lucide-react` for icons, `resend` for email (OTP / onboarding).
- Hosting: **Netlify**. Env vars `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` must be set in Netlify. Missing env vars once caused an infinite loading screen on login. Fix: set them, then redeploy with "Clear cache".
- Brand primary colour: **#6C5CE7** (purple), used as the CSS variable `--color-primary` (plus `--color-primary-dark`, `--color-primary-light`).

## 4. App structure (current)

Bottom nav / sidebar (`src/components/layout/Sidebar.tsx`): **Home** (`/dashboard`), **Warehouses** (`/warehouses`), **Products** (`/products`), **Suppliers** (`/suppliers`), **Account** (`/settings`).

Key files:
- `src/components/layout/AuthProvider.tsx`: reads the session with `getSession()` (local and fast, not `getUser()`). Role, name and business_id come from the user's metadata. Business name and the onboarding check load in the background. Shows the **purple loading screen** with the white R logo.
- `src/middleware.ts`: auth guard. The matcher **must exclude** static assets, `manifest.webmanifest`, `sw.js` and `.well-known`. Otherwise PWABuilder and the APK can't fetch them and get redirected to /login.
- `src/app/manifest.ts`: PWA manifest. `background_color` and `theme_color` are `#6C5CE7`. Icons: `/icon-512.png` (any + maskable) and `/icon.svg`.
- `src/app/(protected)/dashboard/page.tsx`: Home. Client component.
- `src/app/(protected)/warehouses/page.tsx`: warehouse list plus warehouse detail (stock table, movement log). Also has `ProductModal`, `MovementModal`, `TransferModal`, `AdjustStockModal` and `WarehouseModal`.
- `src/app/(protected)/products/page.tsx`: product list with total stock across warehouses. Includes `ProductLocationsModal` ("Where is it?").
- `src/app/(protected)/settings/page.tsx`: Account. It uses `useSearchParams` and **must stay wrapped in Suspense** (`SettingsPageInner`), or the production build fails. Reports are reached at `/settings?section=reports`, admin only.
- `src/components/ui/ReportsContent.tsx`: reports.
- `src/lib/utils.ts`: `formatQty`, `formatQtyPieces`, `formatDate`, `formatDateTime`, `timeAgo`, `getStockStatus`, `getBusinessId`. `formatNaira` still exists but nothing uses it any more.
- Legacy folders that may be unused: `src/app/(protected)/inventory/*` and `src/app/(protected)/reports/page.tsx`. Check before deleting.
- `README.md` and `Todo.md` are **out of date**. They describe the old sales, invoice and debt version.

Roles: **admin** (owner) and **staff**. Admin sees reports and settings management.

## 5. Database (Supabase)

Tables: `users`, `businesses`, `products`, `warehouses`, `warehouse_stock`, `stock_movements`, `suppliers`, `staff_members`. There are also legacy tables from the sales era: `customers`, `payments`, `sales`.

Migrations live in `supabase/` and are run by hand in the Supabase SQL Editor. All are idempotent.
- `01_warehouses_migration.sql`, `02_warehouse_admin_rls.sql` (`is_admin()` SECURITY DEFINER helper), `03_onboarding_flag.sql` (`users.has_onboarded`), `04_suppliers.sql`, `05_product_unit.sql`, `06_product_pack_size.sql`.
- **06 adds `products.pack_size integer default 0`.** Confirm it has been run on the live database. If it hasn't, saving a product will fail.

`products` columns used now: `id, name, category, unit, pack_size, low_stock_threshold, created_at`. `cost_price` and `selling_price` **still exist in the DB and in the TS type** but have been removed from every form and screen.

Lesson from the past: wiping data with `session_replication_role = replica` left orphaned rows in `auth.identities`, which caused "Database error checking email" on signup. Fix: clear the auth child tables too.

## 6. Product rules (decided)

- **Name**: required.
- **Category**: optional. Defaults to **"General"**.
- **Unit**: **required** (bag, carton, piece…). Stock is recorded in this unit.
- **Pieces per unit** (`pack_size`): optional. When it's set and greater than 1, quantities display as **"12 cartons × 40"**. Vector rejected "12 cartons · 480 pieces" because the numbers get long at 10,000 cartons. Helper: `formatQtyPieces(qty, unit, packSize)`.
- **Low stock alert**: a number in the product's unit, compared with total stock across all warehouses.
- **No cost price or selling price.** Removed on purpose, and the ₦ stock-value figures went with them.

## 7. Screens (current behaviour)

**Home / dashboard**
- Welcome line, plus a "View Reports →" link for admins.
- Stat cards: **Warehouses**, **Products in stock** (a count of products), **Low stock** (a count of *products* that are low, not units). The "X out of stock" line is removed.
- Grid: **2 columns on mobile**, 3 from the `sm` breakpoint up (`grid-cols-2 sm:grid-cols-3`).
- Sections: Most stocked items (top 5), Recent movements (6), and a "Running low" cards list.

**Warehouses**: list of warehouse cards (product count and units). A **search bar appears only when there are more than one warehouse** and matches name or location, with a "no match" state. The detail view shows a 2-column summary (stock value card removed), a stock table using `formatQtyPieces`, and a movement log.

**Products**: count summary. A **search bar appears only when there are more than one product** and matches name or category. Table: Product, Category, Total stock (`formatQtyPieces`), Status, and actions ("Where is it?" and Edit). Cost and selling columns are removed.

**Account / Settings**: the Sales Staff Names list is **display-only, with the Active/Inactive toggle kept**. Vector said: *"its main purpose serves who's still working as a staff"*. The Add box and delete were removed.

**Login / Register**: branding removed, content centred.

**Loading screen** (inside the app): full-screen purple `#6C5CE7` with **`/icon-512-nobg.png`** (white R on a transparent background) at **`w-20 h-20`**, pulsing. This replaced the old square-background icon.

## 8. Android APK / TWA

- Package name: **`app.netlify.registrarapp.twa`**
- The URL bar showing at the top of the app means Digital Asset Links verification failed, because the APK's signing key didn't match `assetlinks.json`.
- Fixed by deploying the **new fingerprint** from the latest PWABuilder zip:
  `51:26:94:BF:20:9E:EB:26:DD:87:17:DA:21:73:48:C6:2E:38:52:76:69:D0:17:80:C8:B0:FD:6B:FF:C5:AF:7A`
  in `public/.well-known/assetlinks.json`. It's confirmed on GitHub `main`. The old one was `24:70:04:3C:…:E4`.
- **Keep the `signing.keystore`, its alias and its passwords from that PWABuilder zip safe.** Every future APK must be signed with the same key, or the fingerprint changes and the URL bar returns. If the key ever changes, copy the `assetlinks.json` from the new zip into the repo and redeploy.
- After deploying, **uninstall the old app and then install the new APK**. Android caches the verification at install time.
- To check: https://registrarapp.netlify.app/.well-known/assetlinks.json should show `51:26:…`.
- The native splash (before the web app loads) comes from the manifest `background_color` plus the icon. If a square still shows there, adjust it in PWABuilder's splash/icon settings when packaging.

## 9. Git / deploy workflow

- GitHub `main` at commit `e8bd3fe` ("assetlinks updated") contains **all work up to this handoff**. Nothing is pending.
- In the old chat, Cowork blocked `git push` from Claude's sandbox: GitHub was download-only under the "standard download sites" network setting. Vector changed **Settings → Capabilities → "Which sites to allow" → Any website**. The new chat should test whether Claude can push now.
- Even with network access, Claude's sandbox has **no GitHub login details**. Pushing from it would need a personal access token. Pasting a token into chat isn't a good idea for security.
- The working fallback: Claude edits files in the local folder, then gives Vector a block to paste into Terminal:
  ```bash
  cd "/Users/admin/Desktop/vector-sats/god-tier/Registrar"
  git add -A
  git -c user.name="Vector" -c user.email="vectorsats02ozo@gmail.com" \
    commit --author="Vector <vectorsats02ozo@gmail.com>" -m "<message Claude picks>"
  git push
  ```
- In the old chat Claude's shell could not reach the local folder, though the file tools could. Claude could still clone the public repo into its sandbox (`git clone --depth 1 https://github.com/vectordotsats/registrar`) to run `npm run build`, lint and typecheck before Vector commits.
- Deploy: Netlify builds from GitHub `main`. If something odd happens, redeploy with "Clear cache".

## 10. Open items / next steps

- [ ] Confirm migration `06_product_pack_size.sql` has been run on the live Supabase database.
- [ ] Install the new APK (uninstall the old one first) and confirm the URL bar is gone.
- [ ] In the new chat, test whether Claude can push to GitHub.
- [ ] Vector has **a new batch of updates to build**. They haven't been shared yet, so start the new chat by asking for them.
- [ ] Later: update `README.md` and `Todo.md` to describe the current warehouse-focused product. They still describe sales, invoices and debt.
- [ ] Later: decide whether to delete the legacy `inventory/` and `reports/` routes and the unused `formatNaira`.
- Ideas parked in the old `Todo.md`, from the sales era and not active: overpayment credited against debt, sorting debtors, variable sale prices, dark mode. A dark-mode toggle partly exists via `localStorage` `registrar_dark_mode`.
