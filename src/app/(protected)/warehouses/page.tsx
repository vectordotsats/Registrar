"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { DATA_CHANGED } from "@/lib/offlineQueue";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase-browser";
import { useAuth } from "@/components/layout/AuthProvider";
import {
  formatDate,
  formatQty,
  formatQtyPieces,
  getStockStatus,
  summariseByUnit,
} from "@/lib/utils";
import type { Product, StockMovement, Warehouse, WarehouseStock } from "@/types";
import {
  Plus,
  Search,
  Package,
  Edit2,
  Loader2,
  Warehouse as WarehouseIcon,
  ArrowLeft,
  ArrowRight,
  ArrowDownToLine,
  ArrowRightLeft,
  MapPin,
  History,
} from "lucide-react";
import WarehouseModal from "./WarehouseModal";
import MovementModal from "./MovementModal";
import { useNavHome } from "@/lib/navHome";
import { useToast } from "@/components/ui/Toast";

type Tab = "warehouses" | "movements";

const MOVEMENT_STYLES: Record<string, { label: string; color: string }> = {
  in: { label: "Stock in", color: "text-green-600 bg-green-50" },
  out: { label: "Stock out", color: "text-red-600 bg-red-50" },
  transfer: { label: "Transfer", color: "text-blue-600 bg-blue-50" },
  adjustment: { label: "Adjustment", color: "text-amber-600 bg-amber-50" },
};

interface MovementGroup {
  key: string;
  type: string;
  fromName: string | null;
  toName: string | null;
  movers: string[];
  time: string;
  items: StockMovement[];
}

// Friendly day label for a movement block.
function dayLabel(dateString: string): string {
  const d = new Date(dateString);
  const now = new Date();
  const y = new Date();
  y.setDate(now.getDate() - 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return "Today";
  if (sameDay(d, y)) return "Yesterday";
  return formatDate(dateString);
}

// Group movements by day + route: every move along the same route on the same
// calendar day (local time) sits in one block, whatever the hour.
function groupMovements(movements: StockMovement[]): MovementGroup[] {
  const map = new Map<string, MovementGroup>();
  const order: string[] = [];
  for (const m of movements) {
    const d = new Date(m.created_at);
    const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const key = `${m.type}|${m.from_warehouse_id || ""}|${m.to_warehouse_id || ""}|${dayKey}`;
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        type: m.type,
        fromName: m.from_warehouse?.name || null,
        toName: m.to_warehouse?.name || null,
        movers: [],
        time: m.created_at,
        items: [],
      };
      map.set(key, g);
      order.push(key);
    }
    g.items.push(m);
    if (m.moved_by && !g.movers.includes(m.moved_by)) g.movers.push(m.moved_by);
  }
  return order.map((k) => map.get(k)!);
}

// The open warehouse lives in the URL (/warehouses?w=<id>), so the phone's
// back button returns to the list and a refresh keeps your place.
// useSearchParams needs a Suspense boundary for the static build.
export default function WarehousesPage() {
  return (
    <Suspense fallback={null}>
      <WarehousesPageInner />
    </Suspense>
  );
}

function WarehousesPageInner() {
  const supabase = createClient();
  const { userRole } = useAuth();
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("warehouses");

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockRows, setStockRows] = useState<WarehouseStock[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  const searchParams = useSearchParams();
  const selectedId = searchParams.get("w");
  // Always the current record (e.g. after a rename); null if it was deleted
  const selectedWarehouse =
    warehouses.find((w) => w.id === selectedId) || null;
  // Opened from the list in this visit -> "back" can simply go back in history
  const openedHere = useRef(false);
  const [search, setSearch] = useState("");
  const [warehouseSearch, setWarehouseSearch] = useState("");

  // Modals
  const [showWarehouseModal, setShowWarehouseModal] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<Warehouse | null>(
    null,
  );
  const [movement, setMovement] = useState<{
    op: "in" | "out" | "transfer";
    productId?: string;
  } | null>(null);

  const fetchData = useCallback(async () => {
    const [warehousesRes, productsRes, stockRes, movementsRes] =
      await Promise.all([
        supabase.from("warehouses").select("*").order("name"),
        supabase.from("products").select("*").order("name"),
        supabase.from("warehouse_stock").select("*"),
        supabase
          .from("stock_movements")
          .select(
            "*, product:products(name, unit), from_warehouse:warehouses!stock_movements_from_warehouse_id_fkey(name), to_warehouse:warehouses!stock_movements_to_warehouse_id_fkey(name)",
          )
          .order("created_at", { ascending: false })
          .limit(50),
      ]);
    setWarehouses(warehousesRes.data || []);
    // Archived products are hidden from lists and pickers
    setProducts(
      ((productsRes.data as Product[]) || []).filter((p) => !p.archived_at),
    );
    setStockRows(stockRes.data || []);
    setMovements((movementsRes.data as unknown as StockMovement[]) || []);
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

  // ---- Derived data ----

  // stock[warehouse_id][product_id] = qty
  const stockMap: Record<string, Record<string, number>> = {};
  stockRows.forEach((row) => {
    if (!stockMap[row.warehouse_id]) stockMap[row.warehouse_id] = {};
    stockMap[row.warehouse_id][row.product_id] = row.quantity;
  });

  const productById: Record<string, Product> = {};
  products.forEach((p) => (productById[p.id] = p));

  const isAdmin = userRole === "admin";
  const toast = useToast();

  const closeModals = () => {
    setShowWarehouseModal(false);
    setEditingWarehouse(null);
    setMovement(null);
  };

  const openWarehouse = (w: Warehouse) => {
    setSearch("");
    openedHere.current = true;
    window.history.pushState(null, "", `/warehouses?w=${w.id}`);
  };

  const closeWarehouse = () => {
    setSearch("");
    if (openedHere.current) {
      openedHere.current = false;
      window.history.back();
    } else {
      // Arrived straight on a warehouse (refresh / link): don't leave the app
      window.history.replaceState(null, "", "/warehouses");
    }
  };

  // Warehouses icon tapped while already here -> back to the warehouse list
  useNavHome("/warehouses", () => {
    closeModals();
    setSearch("");
    setWarehouseSearch("");
    setTab("warehouses");
  });

  const onModalSuccess = (summary?: string) => {
    closeModals();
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

  // ============================================
  // Warehouse detail view
  // ============================================
  if (selectedWarehouse) {
    const wStock = stockMap[selectedWarehouse.id] || {};
    const rows = Object.entries(wStock)
      .map(([productId, qty]) => ({ product: productById[productId], qty }))
      .filter((r) => r.product)
      .filter((r) =>
        r.product.name.toLowerCase().includes(search.toLowerCase()),
      )
      .sort((a, b) => a.product.name.localeCompare(b.product.name));
    // Per-unit totals ("42 bags · 3 cartons"), never bags + cartons added up
    const stockedHere = Object.entries(wStock).filter(
      ([productId, qty]) => qty > 0 && productById[productId],
    );
    const stockSummary = summariseByUnit(
      stockedHere.map(([productId, qty]) => ({
        qty,
        unit: productById[productId].unit,
      })),
    );

    return (
      <div>
        <button
          onClick={closeWarehouse}
          className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900 mb-4 cursor-pointer"
        >
          <ArrowLeft size={18} /> All warehouses
        </button>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {selectedWarehouse.name}
            </h1>
            {selectedWarehouse.location && (
              <p className="text-gray-500 text-sm mt-1 flex items-center gap-1">
                <MapPin size={14} /> {selectedWarehouse.location}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMovement({ op: "in" })}
              className="inline-flex items-center gap-2 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white font-medium py-2.5 px-4 rounded-xl transition-colors text-sm shadow-sm cursor-pointer"
            >
              <ArrowDownToLine size={16} /> Stock in / out
            </button>
            {warehouses.length > 1 && (
              <button
                onClick={() => setMovement({ op: "transfer" })}
                className="inline-flex items-center gap-2 border border-gray-300 hover:bg-gray-50 text-gray-700 font-medium py-2.5 px-4 rounded-xl transition-colors text-sm cursor-pointer"
              >
                <ArrowRightLeft size={16} /> Transfer
              </button>
            )}
          </div>
        </div>

        {/* Summary */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs text-gray-500 mb-1">Products in stock</p>
            <p className="text-xl font-bold text-gray-900">
              {stockedHere.length}
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs text-gray-500 mb-1">Holding</p>
            <p className="text-sm font-semibold text-gray-900 leading-snug">
              {stockSummary}
            </p>
          </div>
        </div>

        {/* Search */}
        <div className="mb-4">
          <div className="relative max-w-md">
            <Search
              size={18}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              placeholder="Search products..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
            />
          </div>
        </div>

        {/* Stock table */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 px-4">
              <Package size={40} className="text-gray-300 mb-3" />
              <p className="text-gray-500 text-sm font-medium">
                {search
                  ? "No products match your search"
                  : "No stock in this warehouse yet"}
              </p>
              {!search && (
                <p className="text-gray-400 text-xs mt-1">
                  Use &quot;Stock in / out&quot; to add stock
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
                    <th className="text-right py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                      Quantity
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
                  {rows.map(({ product, qty }) => {
                    const status = getStockStatus(
                      qty,
                      product.low_stock_threshold,
                    );
                    return (
                      <tr
                        key={product.id}
                        className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-gray-900">
                            {product.name}
                          </p>
                          <p className="text-xs text-gray-400 md:hidden">
                            {product.category}
                          </p>
                          <span
                            className={`sm:hidden inline-block mt-1 px-2 py-0.5 rounded-md text-[10px] font-medium ${status.color}`}
                          >
                            {status.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-gray-600 hidden md:table-cell">
                          {product.category}
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-gray-900 whitespace-nowrap">
                          {formatQtyPieces(qty, product.unit, product.pack_size)}
                        </td>
                        <td className="py-3.5 px-4 text-center hidden sm:table-cell">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-lg text-xs font-medium ${status.color}`}
                          >
                            {status.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() =>
                              setMovement({ op: "in", productId: product.id })
                            }
                            className="p-2 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors cursor-pointer"
                            title="Stock in / out"
                          >
                            <ArrowDownToLine size={16} />
                          </button>
                          {warehouses.length > 1 && (
                            <button
                              onClick={() =>
                                setMovement({
                                  op: "transfer",
                                  productId: product.id,
                                })
                              }
                              className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              title="Transfer"
                            >
                              <ArrowRightLeft size={16} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {movement && (
          <MovementModal
            warehouses={warehouses}
            products={products}
            stock={stockMap}
            defaultOperation={movement.op}
            defaultWarehouseId={selectedWarehouse.id}
            defaultProductId={movement.productId}
            onClose={closeModals}
            onSuccess={onModalSuccess}
          />
        )}
      </div>
    );
  }

  // ============================================
  // Main view with tabs
  // ============================================
  const movementGroups = groupMovements(movements);
  const filteredWarehouses = warehouses.filter(
    (w) =>
      w.name.toLowerCase().includes(warehouseSearch.toLowerCase()) ||
      (w.location || "").toLowerCase().includes(warehouseSearch.toLowerCase()),
  );

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Warehouses</h1>
          <p className="text-gray-500 text-sm mt-1">
            Track stock across your locations
          </p>
        </div>
        {tab === "warehouses" && isAdmin && (
          <button
            onClick={() => setShowWarehouseModal(true)}
            className="inline-flex items-center gap-2 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white font-medium py-2.5 px-5 rounded-xl transition-colors text-sm shadow-sm cursor-pointer"
          >
            <Plus size={18} /> Add warehouse
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 mb-6">
        {(
          [
            { id: "warehouses", label: "Warehouses", icon: <WarehouseIcon size={15} /> },
            { id: "movements", label: "Movements", icon: <History size={15} /> },
          ] as { id: Tab; label: string; icon: React.ReactNode }[]
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setTab(t.id);
              setSearch("");
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
              tab === t.id
                ? "bg-[var(--color-primary)] text-white"
                : "border border-gray-300 text-gray-600 hover:bg-gray-50"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* ---- WAREHOUSES TAB ---- */}
      {tab === "warehouses" && (
        <>
          {warehouses.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-200 flex flex-col items-center justify-center py-20 px-4">
              <WarehouseIcon size={40} className="text-gray-300 mb-3" />
              <p className="text-gray-500 text-sm font-medium">
                No warehouses yet
              </p>
              <p className="text-gray-400 text-xs mt-1">
                Click &quot;Add warehouse&quot; to create your first location
              </p>
            </div>
          ) : (
            <>
              {warehouses.length > 1 && (
                <div className="mb-4">
                  <div className="relative max-w-md">
                    <Search
                      size={18}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      type="text"
                      placeholder="Search warehouses..."
                      value={warehouseSearch}
                      onChange={(e) => setWarehouseSearch(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
                    />
                  </div>
                </div>
              )}
              {filteredWarehouses.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-200 flex flex-col items-center justify-center py-16 px-4">
                  <WarehouseIcon size={36} className="text-gray-300 mb-3" />
                  <p className="text-gray-500 text-sm font-medium">
                    No warehouses match your search
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredWarehouses.map((w) => {
                const wStock = stockMap[w.id] || {};
                const inStock = Object.entries(wStock).filter(
                  ([productId, qty]) => qty > 0 && productById[productId],
                );
                const productCount = inStock.length;
                const holding = summariseByUnit(
                  inStock.map(([productId, qty]) => ({
                    qty,
                    unit: productById[productId].unit,
                  })),
                );
                return (
                  <div
                    key={w.id}
                    onClick={() => openWarehouse(w)}
                    className="bg-white rounded-2xl border border-gray-200 p-5 hover:border-[var(--color-primary)] hover:shadow-sm transition-all cursor-pointer group"
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div className="w-10 h-10 rounded-xl bg-[var(--color-primary-light)] flex items-center justify-center">
                        <WarehouseIcon
                          size={20}
                          className="text-[var(--color-primary)]"
                        />
                      </div>
                      {isAdmin && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingWarehouse(w);
                          }}
                          className="p-2 text-gray-300 hover:text-[var(--color-primary)] hover:bg-[var(--color-primary-light)] rounded-lg transition-colors cursor-pointer sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Edit2 size={15} />
                        </button>
                      )}
                    </div>
                    <p className="text-base font-semibold text-gray-900">
                      {w.name}
                    </p>
                    {w.location && (
                      <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                        <MapPin size={12} /> {w.location}
                      </p>
                    )}
                    <div className="flex items-center gap-4 mt-4 pt-4 border-t border-gray-50">
                      <div className="shrink-0">
                        <p className="text-xs text-gray-400">Products</p>
                        <p className="text-sm font-semibold text-gray-900">
                          {productCount}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-gray-400">Holding</p>
                        <p className="text-sm font-semibold text-gray-900 truncate">
                          {holding}
                        </p>
                      </div>
                    </div>
                  </div>
                );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ---- MOVEMENTS TAB ---- */}
      {tab === "movements" && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          {movements.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 px-4">
              <History size={40} className="text-gray-300 mb-3" />
              <p className="text-gray-500 text-sm font-medium">
                No movements yet
              </p>
              <p className="text-gray-400 text-xs mt-1">
                Stock in, stock out, and transfers will show here
              </p>
            </div>
          ) : (
            <div>
              {movementGroups.map((g) => {
                const style =
                  MOVEMENT_STYLES[g.type] || MOVEMENT_STYLES.adjustment;
                const left = g.type === "in" ? "Stock in" : g.fromName || "?";
                const right =
                  g.type === "out"
                    ? "Stock out"
                    : g.type === "adjustment"
                      ? null
                      : g.toName || "?";
                return (
                  <div
                    key={g.key}
                    className="px-4 py-3.5 border-b border-gray-50 last:border-0"
                  >
                    {/* Route header */}
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-lg text-xs font-medium flex-shrink-0 ${style.color}`}
                        >
                          {style.label}
                        </span>
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-900 min-w-0">
                          <span className="truncate">{left}</span>
                          {right && (
                            <>
                              <ArrowRight
                                size={14}
                                className="text-gray-400 flex-shrink-0"
                              />
                              <span className="truncate">{right}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="text-xs text-gray-400 flex-shrink-0">
                        {dayLabel(g.time)}
                      </span>
                    </div>
                    {/* Items moved in this trip */}
                    <div className="space-y-1 pl-0.5">
                      {g.items.map((m) => (
                        <p key={m.id} className="text-sm text-gray-600">
                          <span className="font-medium text-gray-900">
                            {formatQty(m.quantity, m.product?.unit)}
                          </span>{" "}
                          of {m.product?.name || "Unknown product"}
                          {(m.shortfall ?? 0) > 0 && (
                            <span className="ml-1.5 text-xs text-amber-600">
                              · {formatQty(m.shortfall as number, m.product?.unit)} more
                              than recorded
                            </span>
                          )}
                        </p>
                      ))}
                    </div>
                    {g.movers.length > 0 && (
                      <p className="text-xs text-gray-400 mt-1.5">
                        by {g.movers.join(", ")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---- Modals ---- */}
      {(showWarehouseModal || editingWarehouse) && (
        <WarehouseModal
          warehouse={editingWarehouse}
          onClose={closeModals}
          onSuccess={onModalSuccess}
        />
      )}
    </div>
  );
}
