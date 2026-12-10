// Format Naira currency
export function formatNaira(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

// Format date for display
export function formatDate(dateString: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(dateString));
}

// Format date + time
export function formatDateTime(dateString: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateString));
}

// Relative time (e.g., "2 hours ago")
export function timeAgo(dateString: string): string {
  const now = new Date();
  const date = new Date(dateString);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return formatDate(dateString);
}

// Units that stay the same in the plural ("5 kg", "3 pcs")
const SAME_PLURAL = new Set([
  "kg", "g", "mg", "l", "ml", "cl", "ltr", "lb", "lbs", "oz",
  "m", "cm", "mm", "pcs", "dozen", "sheep", "fish",
]);

// Plural of a unit or noun for a quantity: bag -> bags, box -> boxes,
// battery -> batteries, "crate of eggs" -> "crates of eggs", kg -> kg.
export function pluralise(word: string, qty: number): string {
  if (Math.abs(qty) === 1 || !word) return word;
  const ofAt = word.toLowerCase().indexOf(" of ");
  if (ofAt > 0) return pluralise(word.slice(0, ofAt), qty) + word.slice(ofAt);
  const lower = word.toLowerCase();
  if (SAME_PLURAL.has(lower) || !/[aeiouy]/.test(lower)) return word;
  if (/ss$/.test(lower)) return word + "es"; // glass -> glasses
  if (/s$/.test(lower)) return word; // already plural ("bags")
  if (/(x|z|ch|sh)$/.test(lower)) return word + "es";
  if (/[^aeiou]y$/.test(lower)) return word.slice(0, -1) + "ies";
  return word + "s";
}

// "1 product", "3 products"
export function countLabel(n: number, noun: string): string {
  return `${n.toLocaleString()} ${pluralise(noun, n)}`;
}

const unitLabel = (unit?: string | null) =>
  unit && unit.trim() ? unit.trim() : "unit";

// Format a quantity with its product unit: "1 bag", "42 bags", "7 units"
export function formatQty(qty: number, unit?: string | null): string {
  return `${qty.toLocaleString()} ${pluralise(unitLabel(unit), qty)}`;
}

// Totals per unit instead of adding bags and cartons together:
// "42 bags · 3 cartons" (biggest first; the rest summarised as "+2 more").
export function summariseByUnit(
  items: { qty: number; unit?: string | null }[],
  max = 2,
): string {
  const totals = new Map<string, { label: string; qty: number }>();
  for (const { qty, unit } of items) {
    if (!qty) continue;
    const label = unitLabel(unit);
    const key = label.toLowerCase();
    const t = totals.get(key) || { label, qty: 0 };
    t.qty += qty;
    totals.set(key, t);
  }
  const sorted = [...totals.values()].sort((a, b) => b.qty - a.qty);
  if (sorted.length === 0) return "Nothing in stock";
  const shown = sorted.slice(0, max).map((t) => formatQty(t.qty, t.label));
  const rest = sorted.length - max;
  return shown.join(" · ") + (rest > 0 ? ` · +${rest} more` : "");
}

// Like formatQty, but shows the pack size when set, e.g. "12 cartons × 40".
export function formatQtyPieces(
  qty: number,
  unit?: string | null,
  packSize?: number | null,
): string {
  const base = formatQty(qty, unit);
  if (packSize && packSize > 1) {
    return `${base} × ${packSize}`;
  }
  return base;
}

// Get stock level status
export function getStockStatus(
  quantity: number,
  threshold: number
): { label: string; color: string } {
  if (quantity <= 0) return { label: "Out of stock", color: "text-red-600 bg-red-50" };
  if (quantity <= threshold) return { label: "Low stock", color: "text-amber-600 bg-amber-50" };
  return { label: "In stock", color: "text-green-600 bg-green-50" };
}

// Get current user's business_id (for client components)
export async function getBusinessId(supabase: any): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("users")
    .select("business_id")
    .eq("id", user.id)
    .single();
  return data?.business_id || null;
}