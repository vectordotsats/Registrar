"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase-browser";
import { getBusinessId, formatNaira, formatQtyPieces } from "@/lib/utils";
import PriceInput from "@/components/ui/PriceInput";
import type { Product } from "@/types";
import { X, Loader2, Trash2, Archive } from "lucide-react";
import { useAuth } from "@/components/layout/AuthProvider";

interface Props {
  product?: Product | null;
  onClose: () => void;
  onSuccess: (summary?: string) => void;
}

export default function ProductModal({ product, onClose, onSuccess }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { userRole } = useAuth();
  const isAdmin = userRole === "admin";

  // Removing a product (admins only):
  //   still has stock -> blocked; has history -> archive; never used -> delete
  type RemoveMode = "checking" | "has-stock" | "archive" | "delete";
  const [removeMode, setRemoveMode] = useState<RemoveMode | null>(null);
  const [stockLeft, setStockLeft] = useState(0);
  const [removing, setRemoving] = useState(false);

  const startRemove = async () => {
    if (!product) return;
    setError("");
    setRemoveMode("checking");
    const [stockRes, historyRes] = await Promise.all([
      supabase
        .from("warehouse_stock")
        .select("quantity")
        .eq("product_id", product.id),
      supabase
        .from("stock_movements")
        .select("id")
        .eq("product_id", product.id)
        .limit(1),
    ]);
    if (stockRes.error || historyRes.error) {
      setError((stockRes.error || historyRes.error)!.message);
      setRemoveMode(null);
      return;
    }
    const left = (stockRes.data || []).reduce((sum, r) => sum + r.quantity, 0);
    setStockLeft(left);
    setRemoveMode(
      left > 0 ? "has-stock" : historyRes.data?.length ? "archive" : "delete",
    );
  };

  const confirmRemove = async () => {
    if (!product || (removeMode !== "archive" && removeMode !== "delete")) return;
    setRemoving(true);
    setError("");
    // .select() returns the rows actually changed, so a blocked change is
    // reported instead of silently "succeeding"
    const res =
      removeMode === "archive"
        ? await supabase
            .from("products")
            .update({ archived_at: new Date().toISOString() })
            .eq("id", product.id)
            .select("id")
        : await supabase
            .from("products")
            .delete()
            .eq("id", product.id)
            .select("id");
    setRemoving(false);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    if (!res.data?.length) {
      setError("Couldn't remove this product. Refresh and try again.");
      return;
    }
    onSuccess(
      `${removeMode === "archive" ? "Archived" : "Deleted"} ${product.name}`,
    );
  };

  const [form, setForm] = useState({
    name: product?.name || "",
    category: product?.category || "General",
    unit: product?.unit || "",
    pack_size: product?.pack_size ? String(product.pack_size) : "",
    low_stock_threshold: product ? String(product.low_stock_threshold) : "10",
    // Selling price per unit, whole naira; "" = no price yet
    selling_price: product?.selling_price ? String(Math.round(product.selling_price)) : "",
  });

  const isEdit = !!product;

  const updateField = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Product name is required");
      return;
    }
    if (!form.unit.trim()) {
      setError("Unit is required (e.g. bag, carton, piece)");
      return;
    }
    setLoading(true);
    setError("");

    const payload = {
      name: form.name.trim(),
      category: form.category.trim() || "General",
      unit: form.unit.trim(),
      pack_size: parseInt(form.pack_size) || 0,
      low_stock_threshold: parseInt(form.low_stock_threshold) || 10,
      selling_price: parseInt(form.selling_price) || 0,
    };

    let dbError;
    if (isEdit) {
      ({ error: dbError } = await supabase
        .from("products")
        .update(payload)
        .eq("id", product.id));
    } else {
      const businessId = await getBusinessId(supabase);
      ({ error: dbError } = await supabase
        .from("products")
        .insert({ business_id: businessId, ...payload }));
    }

    if (dbError) {
      setError(dbError.message);
      setLoading(false);
    } else {
      onSuccess(`${isEdit ? "Saved" : "Added"} ${form.name.trim()}`);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-900">
            {isEdit ? "Edit product" : "Add new product"}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Product name *
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g. Bag of Rice (50kg)"
              required
              className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Category <span className="text-gray-400">(optional)</span>
            </label>
            <input
              type="text"
              value={form.category}
              onChange={(e) => updateField("category", e.target.value)}
              placeholder="e.g. Grains, Beverages, Electronics"
              className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Unit *
            </label>
            <input
              type="text"
              value={form.unit}
              onChange={(e) => updateField("unit", e.target.value)}
              placeholder="e.g. bag, carton, piece"
              required
              className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
            />
            <p className="text-xs text-gray-400 mt-1">
              How you count this product — you&apos;ll record stock in this unit.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Pieces per unit{" "}
              <span className="text-gray-400">(optional)</span>
            </label>
            <input
              type="number"
              value={form.pack_size}
              onChange={(e) => updateField("pack_size", e.target.value)}
              placeholder="e.g. 40"
              min="0"
              className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
            />
            <p className="text-xs text-gray-400 mt-1">
              If a {form.unit.trim() || "unit"}{" "}holds a fixed number of pieces
              (e.g. a carton of 40), enter it and we&apos;ll show the piece total
              too.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Selling price per {form.unit.trim() || "unit"}{" "}
              <span className="text-gray-400">(optional)</span>
            </label>
            <PriceInput
              value={form.selling_price}
              onChange={(v) => updateField("selling_price", v)}
              placeholder="e.g. 85,000"
            />
            <p className="text-xs text-gray-400 mt-1">
              {parseInt(form.selling_price) > 0 && parseInt(form.pack_size) > 0
                ? `About ${formatNaira(
                    parseInt(form.selling_price) / parseInt(form.pack_size),
                  )} per piece.`
                : "Used to work out what your stock is worth. You can add it later."}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Low stock alert{" "}
              <span className="text-gray-400">
                (in {form.unit.trim() || "units"})
              </span>
            </label>
            <input
              type="number"
              value={form.low_stock_threshold}
              onChange={(e) =>
                updateField("low_stock_threshold", e.target.value)
              }
              placeholder="10"
              min="0"
              className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
            />
            <p className="text-xs text-gray-400 mt-1">
              Alert when total stock across warehouses drops below this number
            </p>
          </div>

          <div className="bg-gray-50 rounded-xl px-4 py-3">
            <p className="text-xs text-gray-500">
              Stock quantities are managed per warehouse. Use &quot;Stock
              in&quot; on a warehouse to add stock for this product.
            </p>
          </div>

          {error && (
            <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-xl border border-red-100">
              {error}
            </div>
          )}

          {isEdit && isAdmin && removeMode === null && (
            <button
              type="button"
              onClick={startRemove}
              className="inline-flex items-center gap-2 text-sm font-medium text-red-500 hover:text-red-600 cursor-pointer"
            >
              <Trash2 size={15} /> Remove this product
            </button>
          )}

          {removeMode === "checking" && (
            <p className="flex items-center gap-2 text-sm text-gray-500">
              <Loader2 size={15} className="animate-spin" /> Checking stock and
              history…
            </p>
          )}

          {removeMode === "has-stock" && (
            <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 space-y-2">
              <p className="text-sm text-amber-700 dark:text-amber-300">
                <span className="font-semibold">{product?.name}</span> still
                has{" "}
                <span className="font-semibold">
                  {formatQtyPieces(stockLeft, product?.unit, product?.pack_size)}
                </span>{" "}
                in stock. Stock it out or transfer it before removing.
              </p>
              <button
                type="button"
                onClick={() => setRemoveMode(null)}
                className="text-xs font-medium text-amber-700 dark:text-amber-300 underline cursor-pointer"
              >
                OK
              </button>
            </div>
          )}

          {(removeMode === "archive" || removeMode === "delete") && (
            <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-3 space-y-3">
              <p className="text-sm text-red-600">
                {removeMode === "archive" ? (
                  <>
                    Archive{" "}
                    <span className="font-semibold">{product?.name}</span>? It
                    will be hidden from lists and pickers. Its stock history
                    stays in your records, and you can restore it from Products
                    → Archived.
                  </>
                ) : (
                  <>
                    Delete <span className="font-semibold">{product?.name}</span>
                    ? It has never been used, so nothing else is affected. This
                    can&apos;t be undone.
                  </>
                )}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setRemoveMode(null)}
                  className="flex-1 py-2 rounded-lg border border-red-200 text-xs font-medium text-red-500 hover:bg-red-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmRemove}
                  disabled={removing}
                  className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white text-xs font-medium cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
                >
                  {removing ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : removeMode === "archive" ? (
                    <Archive size={13} />
                  ) : (
                    <Trash2 size={13} />
                  )}
                  {removeMode === "archive" ? "Yes, archive" : "Yes, delete"}
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 px-4 rounded-xl border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white font-medium py-3 px-4 rounded-xl transition-colors disabled:opacity-60 flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Saving...
                </>
              ) : isEdit ? (
                "Save changes"
              ) : (
                "Add product"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
