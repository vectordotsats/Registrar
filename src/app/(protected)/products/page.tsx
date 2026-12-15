"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { DATA_CHANGED } from "@/lib/offlineQueue";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase-browser";
import { formatNaira, formatQtyPieces, getStockStatus } from "@/lib/utils";
import type { Product } from "@/types";
import {
  Plus,
  Search,
  Package,
  Edit2,
  Loader2,
  MapPin,
  Archive,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import { useAuth } from "@/components/layout/AuthProvider";
import { useNavHome } from "@/lib/navHome";
import { useToast } from "@/components/ui/Toast";
import ProductModal from "../warehouses/ProductModal";
import QuickPriceModal from "./QuickPriceModal";
import ProductLocationsModal, {
  type ProductLocation,
} from "./ProductLocationsModal";

// useSearchParams (the "No price" filter lives in the URL) needs a Suspense
// boundary for the static build.
export default function ProductsPage() {
  return (
    <Suspense fallback={null}>
      <ProductsPageInner />
    </Suspense>
  );
}

function ProductsPageInner() {
  const supabase = createClient();
  const { userRole } = useAuth();
  const isAdmin = userRole === "admin";
  const toast = useToast();

  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [stockRows, setStockRows] = useState<
    { warehouse_id: string; product_id: string; quantity: number }[]
  >([]);
  const [warehouses, setWarehouses] = useState<
    { id: string; name: string; location: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  // "No price" filter lives in the URL: /products?filter=noprice (Home links here)
  const searchParams = useSearchParams();
  const noPriceOnly = searchParams.get("filter") === "noprice";
  const [pricing, setPricing] = useState<Product | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);

  const fetchData = useCallback(async () => {
    const [productsRes, stockRes, warehousesRes] = await Promise.all([
      supabase.from("products").select("*").order("name"),
      supabase
        .from("warehouse_stock")
        .select("warehouse_id, product_id, quantity"),
      supabase.from("warehouses").select("id, name, location").order("name"),
    ]);
    setAllProducts(productsRes.data || []);
    setStockRows(stockRes.data || []);
    setWarehouses(warehousesRes.data || []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Movements saved offline just reached the server -> show the new numbers
  useEffect(() => {
    const refresh = () => fetchData();
    window.addEventListener(DATA_CHANGED, refresh);
    return () => window.removeEventListener(DATA_CHANGED, refresh);
  }, [fetchData]);

  // Archived products are hidden everywhere except the Archived list below
  const products = allProducts.filter((p) => !p.archived_at);
  const archived = allProducts.filter((p) => p.archived_at);
  const [showArchived, setShowArchived] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState("");

  const restore = async (id: string) => {
    setArchiveError("");
    setRestoringId(id);
    const { data, error } = await supabase
      .from("products")
      .update({ archived_at: null })
      .eq("id", id)
      .select("id");
    setRestoringId(null);
    if (error || !data?.length) {
      setArchiveError(error?.message || "Couldn't restore this product");
      return;
    }
    fetchData();
    toast(`Restored ${allProducts.find((p) => p.id === id)?.name || "product"}`);
  };

  // Total stock per product across all warehouses
  const totalByProduct: Record<string, number> = {};
  stockRows.forEach((row) => {
    totalByProduct[row.product_id] =
      (totalByProduct[row.product_id] || 0) + row.quantity;
  });

  // Which warehouse holds how much of each product
  const warehouseById: Record<
    string,
    { id: string; name: string; location: string }
  > = {};
  warehouses.forEach((w) => (warehouseById[w.id] = w));
  const locationsByProduct: Record<string, ProductLocation[]> = {};
  stockRows.forEach((row) => {
    const w = warehouseById[row.warehouse_id];
    if (!w) return;
    if (!locationsByProduct[row.product_id])
      locationsByProduct[row.product_id] = [];
    locationsByProduct[row.product_id].push({
      id: w.id,
      name: w.name,
      location: w.location,
      quantity: row.quantity,
    });
  });

  const hasPrice = (p: Product) => (p.selling_price ?? 0) > 0;
  const noPriceCount = products.filter((p) => !hasPrice(p)).length;
  const filteredProducts = products.filter(
    (p) =>
      (!noPriceOnly || !hasPrice(p)) &&
      (p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.category.toLowerCase().includes(search.toLowerCase())),
  );

  const setFilter = (on: boolean) =>
    window.history.replaceState(
      null,
      "",
      on ? "/products?filter=noprice" : "/products",
    );

  // After a quick price: refresh, confirm, and (Save & next) open the next
  // product in the list that still has no price
  const onPriceSaved = (p: Product, price: number, goNext: boolean) => {
    const next = goNext
      ? filteredProducts.find((x) => x.id !== p.id && !hasPrice(x))
      : undefined;
    setPricing(next || null);
    fetchData();
    toast(
      price > 0
        ? `${p.name}: ${formatNaira(price)} per ${p.unit?.trim() || "unit"}`
        : `Removed the price for ${p.name}`,
    );
  };

  const closeModal = () => {
    setShowProductModal(false);
    setEditingProduct(null);
  };

  // Products icon tapped while already here -> clear search, close dialogs
  useNavHome("/products", () => {
    closeModal();
    setViewingProduct(null);
    setSearch("");
    setShowArchived(false);
    setPricing(null);
    if (noPriceOnly) setFilter(false);
  });
  const onSuccess = (summary?: string) => {
    closeModal();
    fetchData();
    if (summary) toast(summary);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 size={24} className="animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Products</h1>
          <p className="text-gray-500 text-sm mt-1">
            Everything you stock, and how much of it you hold in total
          </p>
        </div>
        <button
          onClick={() => setShowProductModal(true)}
          className="inline-flex items-center gap-2 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white font-medium py-2.5 px-5 rounded-xl transition-colors text-sm shadow-sm cursor-pointer"
        >
          <Plus size={18} /> Add product
        </button>
      </div>

      {/* Summary */}
      <div className="inline-flex items-baseline gap-2 bg-white rounded-2xl border border-gray-200 px-4 py-3 mb-6">
        <span className="text-xl font-bold text-gray-900">
          {products.length}
        </span>
        <span className="text-xs text-gray-500">
          {products.length === 1 ? "product" : "products"}
        </span>
      </div>

      {/* Filter: all / without a price */}
      {products.length > 0 && (noPriceCount > 0 || noPriceOnly) && (
        <div className="flex gap-2 mb-3">
          <FilterChip active={!noPriceOnly} onClick={() => setFilter(false)}>
            All ({products.length})
          </FilterChip>
          <FilterChip active={noPriceOnly} onClick={() => setFilter(true)} warn>
            No price ({noPriceCount})
          </FilterChip>
        </div>
      )}

      {/* Search — only once there's more than one product */}
      {products.length > 1 && (
        <div className="mb-4">
          <div className="relative max-w-md">
            <Search
              size={18}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              placeholder="Search products or categories..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
            />
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-4">
            <Package size={40} className="text-gray-300 mb-3" />
            <p className="text-gray-500 text-sm font-medium">
              {noPriceOnly && !search
                ? "Every product has a price 🎉"
                : search
                  ? "No products match your search"
                  : "No products yet"}
            </p>
            {!search && !noPriceOnly && (
              <p className="text-gray-400 text-xs mt-1">
                Click &quot;Add product&quot; to get started
              </p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                    Product
                  </th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider hidden md:table-cell">
                    Category
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider hidden sm:table-cell">
                    Price
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                    Total stock
                  </th>
                  <th className="text-center py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider hidden sm:table-cell">
                    Status
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => {
                  const total = totalByProduct[product.id] || 0;
                  const status = getStockStatus(
                    total,
                    product.low_stock_threshold,
                  );
                  return (
                    <tr
                      key={product.id}
                      onClick={() => setViewingProduct(product)}
                      className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-gray-900">
                          {product.name}
                        </p>
                        <p className="text-xs text-gray-400 md:hidden">
                          {product.category}
                        </p>
                        <div className="sm:hidden mt-1 flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-medium ${status.color}`}
                          >
                            {status.label}
                          </span>
                          <PriceTag product={product} onEdit={() => setPricing(product)} />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-gray-600 hidden md:table-cell">
                        {product.category}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap hidden sm:table-cell">
                        <PriceTag product={product} onEdit={() => setPricing(product)} />
                      </td>
                      <td className="py-3.5 px-4 text-right font-medium text-gray-900 whitespace-nowrap">
                        {formatQtyPieces(total, product.unit, product.pack_size)}
                      </td>
                      <td className="py-3.5 px-4 text-center hidden sm:table-cell">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg text-xs font-medium ${status.color}`}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewingProduct(product);
                          }}
                          className="p-2 text-gray-400 hover:text-[var(--color-primary)] hover:bg-[var(--color-primary-light)] rounded-lg transition-colors cursor-pointer"
                          title="Where is it?"
                        >
                          <MapPin size={16} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingProduct(product);
                          }}
                          className="p-2 text-gray-400 hover:text-[var(--color-primary)] hover:bg-[var(--color-primary-light)] rounded-lg transition-colors cursor-pointer"
                          title="Edit product"
                        >
                          <Edit2 size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Archived products (admins) */}
      {isAdmin && archived.length > 0 && (
        <div className="mt-6">
          <button
            onClick={() => setShowArchived((v) => !v)}
            className="flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-700 cursor-pointer"
          >
            <Archive size={15} />
            Archived ({archived.length})
            <ChevronDown
              size={15}
              className={`transition-transform ${showArchived ? "rotate-180" : ""}`}
            />
          </button>
          {showArchived && (
            <div className="mt-3 bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
              {archived.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-700 truncate">
                      {p.name}
                    </p>
                    <p className="text-xs text-gray-400">
                      Archived{" "}
                      {new Date(p.archived_at as string).toLocaleDateString(
                        "en-NG",
                        { day: "numeric", month: "short", year: "numeric" },
                      )}
                    </p>
                  </div>
                  <button
                    onClick={() => restore(p.id)}
                    disabled={restoringId === p.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--color-primary)] bg-[var(--color-primary-light)] cursor-pointer disabled:opacity-60"
                  >
                    {restoringId === p.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <RotateCcw size={13} />
                    )}
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
          {archiveError && (
            <p className="mt-2 text-xs text-red-500">{archiveError}</p>
          )}
        </div>
      )}

      {pricing && (
        <QuickPriceModal
          key={pricing.id}
          product={pricing}
          remaining={
            filteredProducts.filter((x) => x.id !== pricing.id && !hasPrice(x))
              .length
          }
          onClose={() => setPricing(null)}
          onSaved={onPriceSaved}
        />
      )}

      {(showProductModal || editingProduct) && (
        <ProductModal
          product={editingProduct}
          onClose={closeModal}
          onSuccess={onSuccess}
        />
      )}
      {viewingProduct && (
        <ProductLocationsModal
          product={viewingProduct}
          locations={locationsByProduct[viewingProduct.id] || []}
          onClose={() => setViewingProduct(null)}
        />
      )}
    </div>
  );
}

// Price on a product row: tap to change it. Products without one get an
// "Add price" tag.
function PriceTag({ product, onEdit }: { product: Product; onEdit: () => void }) {
  const price = product.selling_price ?? 0;
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onEdit();
      }}
      title="Change price"
      className={
        price > 0
          ? "inline-flex items-baseline gap-1 px-2 py-0.5 -mx-2 rounded-md text-xs sm:text-sm font-medium text-gray-900 hover:bg-gray-100 cursor-pointer"
          : "inline-block px-2 py-0.5 rounded-md text-[10px] sm:text-xs font-medium bg-amber-50 text-amber-700 dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
      }
    >
      {price > 0 ? (
        <>
          {formatNaira(price)}
          <span className="text-[10px] sm:text-xs font-normal text-gray-400">
            / {product.unit?.trim() || "unit"}
          </span>
        </>
      ) : (
        "+ Add price"
      )}
    </button>
  );
}

function FilterChip({
  active,
  onClick,
  warn,
  children,
}: {
  active: boolean;
  onClick: () => void;
  warn?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
        active
          ? warn
            ? "bg-amber-50 border-amber-200 text-amber-700 dark:text-amber-300"
            : "bg-[var(--color-primary-light)] border-transparent text-[var(--color-primary)]"
          : "bg-white border-gray-200 text-gray-600 hover:border-gray-300"
      }`}
    >
      {children}
    </button>
  );
}
