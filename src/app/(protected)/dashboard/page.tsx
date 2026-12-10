"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase-browser";
import { useAuth } from "@/components/layout/AuthProvider";
import { countLabel, formatQty, timeAgo } from "@/lib/utils";
import MovementModal from "../warehouses/MovementModal";
import { useToast } from "@/components/ui/Toast";
import type { Product, Warehouse as WarehouseRow } from "@/types";
import {
  Package,
  Warehouse,
  AlertTriangle,
  History,
  PackageX,
  Loader2,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowRightLeft,
  ChevronDown,
  Plus,
} from "lucide-react";

const MOVEMENT_STYLES: Record<string, { label: string; color: string }> = {
  in: { label: "Stock in", color: "text-green-600 bg-green-50" },
  out: { label: "Stock out", color: "text-red-600 bg-red-50" },
  transfer: { label: "Transfer", color: "text-blue-600 bg-blue-50" },
  adjustment: { label: "Adjustment", color: "text-amber-600 bg-amber-50" },
};

interface ProductRow {
  id: string;
  name: string;
  category: string;
  selling_price: number;
  low_stock_threshold: number;
  unit?: string;
}
interface Movement {
  id: string;
  type: string;
  quantity: number;
  moved_by: string;
  created_at: string;
  product: { name: string; unit?: string } | null;
  from_warehouse: { name: string } | null;
  to_warehouse: { name: string } | null;
}

export default function DashboardPage() {
  const supabase = createClient();
  const { userName, userRole } = useAuth();
  const isAdmin = userRole === "admin";

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [stockRows, setStockRows] = useState<
    { warehouse_id: string; product_id: string; quantity: number }[]
  >([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  // Quick action open on Home (stock in / out / transfer), optionally for one product
  const [movement, setMovement] = useState<{
    op: "in" | "out" | "transfer";
    productId?: string;
  } | null>(null);
  const [showAllLow, setShowAllLow] = useState(false);

  const load = useCallback(async () => {
      const [productsRes, warehousesRes, stockRes, movementsRes] =
        await Promise.all([
          supabase
            .from("products")
            .select("*"),
          supabase.from("warehouses").select("*").order("name"),
          supabase
            .from("warehouse_stock")
            .select("warehouse_id, product_id, quantity"),
          supabase
            .from("stock_movements")
            .select(
              "id, type, quantity, moved_by, created_at, product:products(name, unit), from_warehouse:warehouses!stock_movements_from_warehouse_id_fkey(name), to_warehouse:warehouses!stock_movements_to_warehouse_id_fkey(name)",
            )
            .order("created_at", { ascending: false })
            .limit(6),
        ]);
      // Skip archived products (no stock, kept only for history)
      setProducts(
        ((productsRes.data as (ProductRow & { archived_at?: string | null })[]) || []).filter(
          (p) => !p.archived_at,
        ),
      );
      setWarehouses(warehousesRes.data || []);
      setStockRows(stockRes.data || []);
      setMovements((movementsRes.data as unknown as Movement[]) || []);
      setLoading(false);
  }, [supabase]);

  // Load on open (load only sets state after its requests finish)
  useEffect(() => {
    const run = async () => {
      await load();
    };
    run();
  }, [load]);

  // Aggregate stock per product across warehouses
  const totalByProduct: Record<string, number> = {};
  stockRows.forEach((row) => {
    totalByProduct[row.product_id] =
      (totalByProduct[row.product_id] || 0) + row.quantity;
  });

  // warehouseId -> productId -> qty (what the stock dialog needs)
  const stockMap: Record<string, Record<string, number>> = {};
  stockRows.forEach((r) => {
    (stockMap[r.warehouse_id] ||= {})[r.product_id] = r.quantity;
  });

  const topStocked = products
    .map((p) => ({ ...p, total: totalByProduct[p.id] || 0 }))
    .filter((p) => p.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);

  // Counts that match the "Running low" list below
  const inStockCount = products.filter((p) => (totalByProduct[p.id] || 0) > 0).length;
  const outOfStockCount = products.filter((p) => (totalByProduct[p.id] || 0) <= 0).length;
  const lowStockCount = products.filter((p) => {
    const t = totalByProduct[p.id] || 0;
    return t > 0 && t <= p.low_stock_threshold;
  }).length;

  // Everything at or below its threshold (combined across all warehouses),
  // most depleted first. Out-of-stock included.
  const restockList = products
    .map((p) => ({ ...p, total: totalByProduct[p.id] || 0 }))
    .filter((p) => p.total <= p.low_stock_threshold)
    .sort((a, b) => a.total - b.total);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 size={24} className="animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">
          Welcome back, {userName || "there"}
        </h1>
        <p className="text-gray-500 text-sm mt-1">
          Here&apos;s your stock overview
        </p>
        {isAdmin && (
          <Link
            href="/settings?section=reports"
            className="inline-flex items-center gap-2 text-sm text-[var(--color-primary)] font-medium hover:underline"
          >
            View Reports →
          </Link>
        )}
      </div>

      {/* Quick actions — the most common jobs, one tap from Home */}
      {warehouses.length > 0 ? (
        <div
          className={`grid ${warehouses.length > 1 ? "grid-cols-3" : "grid-cols-2"} gap-2 sm:gap-3 mb-6 sm:max-w-xl`}
        >
          <QuickAction
            primary
            icon={<ArrowDownToLine size={18} />}
            label="Stock in"
            onClick={() => setMovement({ op: "in" })}
          />
          <QuickAction
            icon={<ArrowUpFromLine size={18} />}
            label="Stock out"
            onClick={() => setMovement({ op: "out" })}
          />
          {warehouses.length > 1 && (
            <QuickAction
              icon={<ArrowRightLeft size={18} />}
              label="Transfer"
              onClick={() => setMovement({ op: "transfer" })}
            />
          )}
        </div>
      ) : (
        <Link
          href="/warehouses"
          className="flex items-center gap-3 mb-6 p-4 rounded-2xl border border-dashed border-gray-300 text-sm text-gray-600 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
        >
          <Plus size={18} /> Add your first warehouse to start recording stock
        </Link>
      )}

      {/* Main stat cards — 2×2 on phones, one row on wider screens */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-8">
        <StatTile
          icon={<Warehouse size={16} className="text-[var(--color-primary)]" />}
          iconBg="bg-[var(--color-primary-light)]"
          label="Warehouses"
          value={warehouses.length}
        />
        <StatTile
          icon={<Package size={16} className="text-green-600" />}
          iconBg="bg-green-50"
          label="Products in stock"
          value={inStockCount}
          sub={`of ${countLabel(products.length, "product")}`}
        />
        <StatTile
          icon={<AlertTriangle size={16} className="text-amber-600" />}
          iconBg="bg-amber-50"
          label="Low stock"
          value={lowStockCount}
          valueClass={lowStockCount ? "text-amber-600" : undefined}
          href={lowStockCount ? "#running-low" : undefined}
        />
        <StatTile
          icon={<PackageX size={16} className="text-red-500" />}
          iconBg="bg-red-50"
          label="Out of stock"
          value={outOfStockCount}
          valueClass={outOfStockCount ? "text-red-500" : undefined}
          href={outOfStockCount ? "#running-low" : undefined}
        />
      </div>

      {/* Running low — first thing to act on; combined across all warehouses */}
      {restockList.length > 0 && (
        <div id="running-low" className="mb-8 scroll-mt-6">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-900">Running low</h2>
            <span className="text-xs text-gray-400">
              {countLabel(restockList.length, "product")}
            </span>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
            {(showAllLow ? restockList : restockList.slice(0, 5)).map((p) => {
              const out = p.total <= 0;
              return (
                <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      out ? "bg-red-50" : "bg-amber-50"
                    }`}
                  >
                    {out ? (
                      <PackageX size={17} className="text-red-500" />
                    ) : (
                      <AlertTriangle size={17} className="text-amber-500" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {p.name}
                    </p>
                    <p
                      className={`text-xs font-medium ${
                        out ? "text-red-500" : "text-amber-600"
                      }`}
                    >
                      {out ? "Out of stock" : `${formatQty(p.total, p.unit)} left`}
                    </p>
                  </div>
                  {warehouses.length > 0 && (
                    <button
                      onClick={() => setMovement({ op: "in", productId: p.id })}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--color-primary)] bg-[var(--color-primary-light)] hover:opacity-90 active:scale-95 transition cursor-pointer"
                    >
                      <ArrowDownToLine size={14} /> Restock
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {restockList.length > 5 && (
            <button
              onClick={() => setShowAllLow((v) => !v)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-700 cursor-pointer"
            >
              {showAllLow ? "Show less" : `Show all ${restockList.length}`}
              <ChevronDown
                size={14}
                className={`transition-transform ${showAllLow ? "rotate-180" : ""}`}
              />
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Top 5 most stocked items */}
        <div>
          <h2 className="text-sm font-semibold text-gray-900 mb-3">
            Most stocked items
          </h2>
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            {topStocked.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-10">
                No stock recorded yet
              </p>
            ) : (
              <div>
                {topStocked.map((p, i) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 px-4 py-3.5 border-b border-gray-50 last:border-0"
                  >
                    <span className="w-6 h-6 rounded-lg bg-[var(--color-primary-light)] flex items-center justify-center text-xs font-medium text-[var(--color-primary)]">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {p.name}
                      </p>
                      <p className="text-xs text-gray-400">{p.category}</p>
                    </div>
                    <p className="text-sm font-semibold text-gray-900">
                      {formatQty(p.total, p.unit)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recent movements */}
        <div>
          <h2 className="text-sm font-semibold text-gray-900 mb-3">
            Recent movements
          </h2>
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            {movements.length === 0 ? (
              <div className="flex flex-col items-center py-10">
                <History size={28} className="text-gray-300 mb-2" />
                <p className="text-sm text-gray-400">No movements yet</p>
              </div>
            ) : (
              <div>
                {movements.map((m) => {
                  const style =
                    MOVEMENT_STYLES[m.type] || MOVEMENT_STYLES.adjustment;
                  const route =
                    m.type === "transfer"
                      ? `${m.from_warehouse?.name || "?"} → ${m.to_warehouse?.name || "?"}`
                      : m.type === "in"
                        ? m.to_warehouse?.name || "?"
                        : m.from_warehouse?.name || "?";
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between px-4 py-3.5 border-b border-gray-50 last:border-0"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`px-2 py-1 rounded-lg text-xs font-medium flex-shrink-0 ${style.color}`}
                        >
                          {style.label}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {m.product?.name || "Unknown product"}
                          </p>
                          <p className="text-xs text-gray-400 truncate">
                            {route}
                            {m.moved_by ? ` — ${m.moved_by}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0 ml-3">
                        <p className="text-sm font-semibold text-gray-900">
                          {formatQty(m.quantity, m.product?.unit)}
                        </p>
                        <p className="text-xs text-gray-400">
                          {timeAgo(m.created_at)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

      </div>

      {movement && (
        <MovementModal
          warehouses={warehouses}
          products={products as unknown as Product[]}
          stock={stockMap}
          defaultOperation={movement.op}
          defaultWarehouseId={warehouses.length === 1 ? warehouses[0].id : ""}
          defaultProductId={movement.productId}
          onClose={() => setMovement(null)}
          onSuccess={(summary) => {
            setMovement(null);
            load();
            toast(summary);
          }}
        />
      )}
    </div>
  );
}

function StatTile({
  icon,
  iconBg,
  label,
  value,
  sub,
  valueClass,
  href,
}: {
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  value: number;
  sub?: string;
  valueClass?: string;
  href?: string;
}) {
  const body = (
    <>
      <div
        className={`w-8 h-8 rounded-xl ${iconBg} flex items-center justify-center mb-2`}
      >
        {icon}
      </div>
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className={`text-2xl font-bold ${valueClass || "text-gray-900"}`}>
        {value.toLocaleString()}
      </p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </>
  );
  const cls = "bg-white rounded-2xl border border-gray-200 p-5 block";
  return href ? (
    <a href={href} className={`${cls} hover:border-gray-300 transition-colors`}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function QuickAction({
  icon,
  label,
  onClick,
  primary,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 py-3 px-2 rounded-2xl text-xs sm:text-sm font-medium transition active:scale-95 cursor-pointer ${
        primary
          ? "bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white shadow-sm"
          : "bg-white border border-gray-200 text-gray-700 hover:border-gray-300"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
