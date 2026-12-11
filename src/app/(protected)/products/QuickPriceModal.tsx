"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase-browser";
import { formatNaira, pluralise } from "@/lib/utils";
import PriceInput from "@/components/ui/PriceInput";
import type { Product } from "@/types";

// Set one product's selling price without opening the full form.
// "Save & next" moves straight on to the next product without a price.
export default function QuickPriceModal({
  product,
  remaining,
  onClose,
  onSaved,
}: {
  product: Product;
  remaining: number; // other products still without a price
  onClose: () => void;
  onSaved: (product: Product, price: number, goNext: boolean) => void;
}) {
  const supabase = createClient();
  const [value, setValue] = useState(
    product.selling_price ? String(Math.round(product.selling_price)) : "",
  );
  const [saving, setSaving] = useState<"save" | "next" | null>(null);
  const [error, setError] = useState("");
  const unit = product.unit?.trim() || "unit";
  const price = parseInt(value) || 0;

  const save = async (goNext: boolean) => {
    setError("");
    setSaving(goNext ? "next" : "save");
    const { data, error: dbError } = await supabase
      .from("products")
      .update({ selling_price: price })
      .eq("id", product.id)
      .select("id");
    setSaving(null);
    if (dbError || !data?.length) {
      setError(dbError?.message || "Couldn't save the price. Try again.");
      return;
    }
    onSaved(product, price, goNext);
  };

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl shadow-xl p-5 pb-8 sm:pb-5"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <p className="text-xs text-gray-500">Selling price per {unit}</p>
            <h2 className="text-base font-semibold text-gray-900 truncate">
              {product.name}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 -mr-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <PriceInput
          value={value}
          onChange={setValue}
          autoFocus
          ariaLabel={`Selling price per ${unit}`}
          placeholder="e.g. 85,000"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !saving) save(remaining > 0);
          }}
        />
        <p className="text-xs text-gray-400 mt-1.5 min-h-4">
          {price > 0 && (product.pack_size ?? 0) > 0
            ? `About ${formatNaira(price / (product.pack_size as number))} per piece`
            : price > 0
              ? `${formatNaira(price)} per ${unit}`
              : `Leave empty if this ${pluralise(unit, 1)} has no price yet`}
        </p>

        {error && <p className="text-xs text-red-500 mt-2">{error}</p>}

        <div className="flex gap-2 mt-4">
          <button
            onClick={() => save(false)}
            disabled={!!saving}
            className={`flex-1 py-3 rounded-xl text-sm font-medium cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2 ${
              remaining > 0
                ? "border border-gray-200 text-gray-700 hover:bg-gray-50"
                : "bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white"
            }`}
          >
            {saving === "save" && <Loader2 size={15} className="animate-spin" />}
            Save
          </button>
          {remaining > 0 && (
            <button
              onClick={() => save(true)}
              disabled={!!saving}
              className="flex-1 py-3 rounded-xl text-sm font-medium bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {saving === "next" && <Loader2 size={15} className="animate-spin" />}
              Save &amp; next ({remaining})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
