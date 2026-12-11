# Registrar — To do

## Next up
- **Prices and stock value** (plan below)
- **Deleting a warehouse that still has stock**: today it silently deletes those stock records (history survives but loses the warehouse name). Block it while stock is left, like products.

## Prices and stock value
- **Where prices are set**: in the Add / Edit product form, under an optional "Prices" part:
  - Cost price (what you pay per unit) and selling price (per unit), with a ₦ sign and commas as you type
  - Prices are per unit (per bag, per carton). With a pack size, also show the price per piece.
- **Who**: staff and admins can both add and change prices (products are already editable by everyone in the business).
- **Keeping up as the list grows**:
  - A "No price" tag on products without one
  - A filter to show only those
  - Tap a price on the Products list to change it right there
- **Stock value on Home (admins only)** — a new card in the Home carousel (`hideable: true` gives it the eye toggle):
  - "Stock value" = quantity × cost price; "Sells for" = quantity × selling price
  - Compact numbers (₦1.2M), full value on tap, never a large figure
  - Eye toggle to hide the values (remembered on the device)
  - A note when some products have no price, e.g. "3 products have no price yet"
- Later: record who changed a price and when; cost per delivery at stock-in.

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
