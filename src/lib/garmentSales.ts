import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { unwrap } from "./queries";

export interface SaleProduct {
  id: string; workspace_id: string; name: string; category: string | null; sku: string | null; size: string | null; color: string | null;
  description: string | null; stock_qty: number; unit_cost: number; price: number; currency_code: string; is_active: boolean; created_at: string;
}
export type SaleStatus = "draft" | "reserved" | "delivered" | "canceled";
export interface GarmentSale {
  id: string; workspace_id: string; number: number; customer_id: string; event_id: string | null; title: string; status: SaleStatus;
  deliver_on: string | null; sold_on: string | null; delivered_at: string | null; received_by: string | null; currency_code: string;
  discount_amount: number; tax_rate: number; advance_pct: number; subtotal: number; tax_amount: number; total: number; cost_total: number;
  notes: string | null; created_at: string;
}
export interface GarmentSaleItem {
  id: string; sale_id: string; product_id: string | null; sort: number; description: string; quantity: number;
  unit_price: number; unit_cost: number; line_total: number; cost_line: number;
}
export interface SaleReturn {
  id: string; sale_id: string; returned_on: string; reason: string; subtotal: number; net_amount: number; tax_amount: number;
  cost_recovered: number; refund_amount: number; payment_id: string | null; created_at: string;
}
export interface SaleReturnItem { id: string; return_id: string; sale_item_id: string; quantity: number; restock: boolean }
export interface SaleStock { product_id: string; stock: number; committed: number; available: number }

export const SALE_STATUS: Record<SaleStatus, { label: string; tone: "neutral" | "info" | "ok" | "warn" | "danger"; hint: string }> = {
  draft: { label: "Borrador", tone: "neutral", hint: "Cotizando: todavía no aparta prendas." },
  reserved: { label: "Apartada", tone: "info", hint: "Las prendas quedan reservadas para este cliente; todavía están en la tienda." },
  delivered: { label: "Entregada", tone: "ok", hint: "Entregada al cliente: las prendas salieron de las existencias." },
  canceled: { label: "Cancelada", tone: "danger", hint: "No aparta prendas." },
};
export const SALE_PREFIX = "VTA";

/** Nombre completo de una prenda: "Vestido Aurora · talla 12 · Rosa palo". */
export const productLabel = (p: Pick<SaleProduct, "name" | "size" | "color">) =>
  [p.name, p.size && `talla ${p.size}`, p.color].filter(Boolean).join(" · ");

export const useSaleProducts = (wsId: string, opts?: { includeInactive?: boolean }) =>
  useQuery({
    queryKey: ["sale-products", wsId, !!opts?.includeInactive],
    queryFn: async () => {
      let q = supabase.from("sale_products").select("*").eq("workspace_id", wsId);
      if (!opts?.includeInactive) q = q.eq("is_active", true);
      return unwrap<SaleProduct[]>(await q.order("category", { nullsFirst: false }).order("name").order("size"));
    },
  });

export const useSaleStock = (wsId: string) =>
  useQuery({ queryKey: ["sale-stock", wsId], queryFn: async () => unwrap<SaleStock[]>(await supabase.rpc("sale_stock", { p_ws: wsId })) });

export const useGarmentSales = (wsId: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: ["garment-sales", wsId],
    queryFn: async () => unwrap<GarmentSale[]>(await supabase.from("garment_sales").select("*").eq("workspace_id", wsId).order("created_at", { ascending: false })),
  });

export const useGarmentSaleItems = (saleId: string | undefined) =>
  useQuery({
    queryKey: ["garment-sale-items", saleId],
    enabled: !!saleId,
    queryFn: async () => unwrap<GarmentSaleItem[]>(await supabase.from("garment_sale_items").select("*").eq("sale_id", saleId!).order("sort").order("id")),
  });

/** Devoluciones del negocio (para Finanzas) o de una venta, con sus líneas. */
export const useSaleReturns = (wsId: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: ["sale-returns", wsId],
    queryFn: async () => unwrap<SaleReturn[]>(await supabase.from("garment_sale_returns").select("*").eq("workspace_id", wsId).order("returned_on")),
  });
export const useSaleReturnItems = (wsId: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: ["sale-return-items", wsId],
    queryFn: async () => unwrap<SaleReturnItem[]>(await supabase.from("garment_sale_return_items").select("*").eq("workspace_id", wsId)),
  });

export const SALE_KEYS = ["garment-sales", "garment-sale", "garment-sale-items", "sale-products", "sale-stock", "sale-returns", "sale-return-items", "payments"];
export function useInvalidateSales() {
  const qc = useQueryClient();
  return () => Promise.all(SALE_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] })));
}
