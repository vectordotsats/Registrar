# Registrar — To do

## Next up
- **Deleting a warehouse that still has stock**: today it silently deletes those stock records (history survives but loses the warehouse name). Block it while stock is left, like products.

## Build plan (one step at a time)
1. ~~Fix migration 10 (old empty phone values)~~ done
2. ~~Safe stock movements: no lost updates, no half-saves, never below 0 (migration 11)~~ done
3. **Record offline, send later**: movements wait on the phone (with their batch id) and sync when back online
4. **Undo / correct a movement**: add a reversing entry, never delete. The original stays, marked "reversed".
5. **Stock count**: count one warehouse at a time, shelf by shelf; the app records the differences with a reason
6. **Customers** (rename "Suppliers"): the semi-wholesalers who buy from the business; pick the customer on stock out and see their history
7. **Summary emails**: admin chooses weekly, monthly, both or none
8. **Import products from Excel**: on the Products page, with a template, a preview and a check before anything is saved
9. **Base database setup in the repo**: the tables, rules and trigger that only exist in Supabase today
10. **Automated tests**: run the browser tests on every push
11. **Error reporting** (e.g. Sentry)
12. **Clean up**: unused tables (expenses, inventory_log, staff_members), lint warnings, old code

Not needed for now: limiting staff to certain warehouses.

## Later
- **Login limits**: cap repeated wrong passwords on phone, email and username login

## Verification and KYC (in the app)
- **Verify phone number**: send a code by SMS (e.g. Termii) from My Profile and on sign-up, and mark the number verified.
  - An unverified phone number can't be used to sign in. Email or username still work.
  - A number only counts as "taken" once it's verified, so nobody can block a number that isn't theirs.
  - Changing the number makes it unverified until the new one is confirmed.
- **Verify email in the app**: sign-up already sends a code. Add the same check when an email is changed, and a "verify now" for accounts that skipped it.
- **KYC for business admins**: identity check for the admin of each business, done inside the app.

## Prices — later
- Record who changed a price and when
- Stock value per warehouse (warehouse detail, admins only)

## Design (from the screen review)
- Products as cards on phones, instead of tables with small icons. Tap a product to see its stock per warehouse and its history.
- Separate "Stock in" and "Stock out" buttons instead of a combined "Stock in / out"
- Placeholder outlines while pages load, and pull down to refresh
- Movement history grouped by Today / Yesterday / Earlier
- Consistent page headers, bigger tap targets, smooth open/close for dialogs

## On hold (from the old sales version)
- When a customer pays more than they owe, subtract the difference from their debt. If they owe nothing, ignore it (a rare tip to the owner).
- Sort debtors by most recent and by highest debt.
- Sale prices can differ from the listed price (wholesale and retail). Handle that inconsistency.

## Done
- Dark mode
- Staff sign-in with business code + username (codes are unique, usernames unique per business)
- Each business only sees its own data (migration 08)
- Safe product removal: archive or delete (migration 09)
- "Done by" = the signed-in user
- Section icons return to that section's main screen
- Accurate Home counts, per-unit totals, plurals
- Quick actions on Home (Stock in / Stock out / Transfer), Running low at the top with one-tap Restock
- Phone back button from a warehouse's detail; refresh keeps your place
- Confirmation messages after actions
- Home summary carousel (moves on by itself, swipeable) and fixed-height lists that scroll inside themselves
- Selling prices: in the product form, on the Products list (tap to change, "No price" filter, Save & next); staff and admins can set them
- Stock value card on Home for admins (selling price × stock, eye toggle, link to missing prices)
