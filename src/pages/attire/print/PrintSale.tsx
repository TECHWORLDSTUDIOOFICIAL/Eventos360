import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/queries";
import { PAYMENT_KIND, docNumber, type Customer, type Payment } from "@/lib/pro";
import { SALE_PREFIX, SALE_STATUS, type GarmentSale, type GarmentSaleItem, type SaleReturn, type SaleReturnItem } from "@/lib/garmentSales";
import { formatDate, formatMoney } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { PrintLayout, Sheet } from "@/components/PrintLayout";
import { Spinner } from "@/components/ui";
import NotFound from "@/pages/NotFound";
import { HeaderClassic } from "@/pages/pro/print/documents";
import { toDocBusiness, useBusiness } from "@/pages/pro/print/PrintQuote";

type SaleRow = GarmentSale & { customers: Pick<Customer, "name" | "phone" | "tax_id" | "address"> };

/** Comprobante de venta de prendas: detalle, pagos, devoluciones y firma de recibido. */
export default function PrintSale({ id }: { id: string }) {
  const { ws, region } = useWorkspace();
  const biz = useBusiness(ws.id);
  const q = useQuery({
    queryKey: ["print-sale", id],
    queryFn: async () => {
      const s = unwrap<SaleRow>(await supabase.from("garment_sales").select("*, customers(name, phone, tax_id, address)").eq("id", id).single());
      const [items, pays, rets, retItems] = await Promise.all([
        supabase.from("garment_sale_items").select("*").eq("sale_id", id).order("sort").order("id"),
        supabase.from("customer_payments").select("*").eq("garment_sale_id", id).order("paid_at"),
        supabase.from("garment_sale_returns").select("*").eq("sale_id", id).order("returned_on"),
        supabase.from("garment_sale_return_items").select("*").eq("workspace_id", s.workspace_id),
      ]);
      return { s, items: unwrap<GarmentSaleItem[]>(items), pays: unwrap<Payment[]>(pays), rets: unwrap<SaleReturn[]>(rets), retItems: unwrap<SaleReturnItem[]>(retItems) };
    },
  });
  if (q.isLoading || biz.isLoading) return <Spinner />;
  if (!q.data || !biz.data) return <NotFound />;
  const { s, items, pays, rets, retItems } = q.data;
  const b = toDocBusiness(biz.data);
  const accent = b.brand_color || "#012050";
  const number = docNumber(SALE_PREFIX, s.number);
  const m = (n: number) => formatMoney(Number(n), s.currency_code, region.locale);
  const disc = Math.min(Number(s.discount_amount), Number(s.subtotal));
  const returned = rets.reduce((t, r) => t + Number(r.net_amount) + Number(r.tax_amount), 0);
  const paid = pays.filter((p) => p.currency_code === s.currency_code).reduce((t, p) => t + Number(p.amount), 0);
  const balance = Number(s.total) - returned - paid;
  const c = s.customers;
  const date = s.delivered_at ? formatDate(s.delivered_at, { timeZone: region.timezone, locale: region.locale })
    : s.sold_on ? formatDate(`${s.sold_on}T12:00:00Z`, { timeZone: "UTC", locale: region.locale }) : formatDate(s.created_at, { timeZone: region.timezone, locale: region.locale });

  return (
    <PrintLayout title={`Comprobante de venta ${number}`} backTo={workspacePath(ws.kind, ws.id, `m/garment_sales/${id}`)} paper="letter">
      <Sheet paper="letter" className="px-10 py-9 print:p-0">
        <HeaderClassic b={b} kind={s.status === "draft" ? "Cotización de venta" : "Comprobante de venta"} number={number} />
        <h1 className="mt-6 font-display text-[22px] font-semibold leading-tight">{s.title}</h1>
        <div className="mt-6 grid grid-cols-2 gap-6 text-[12.5px] leading-relaxed">
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>Cliente</div>
            <div className="mt-1 text-[14px] font-semibold text-ink">{c.name}</div>
            <div className="text-ink-soft">{[c.tax_id && `Cédula / RUC: ${c.tax_id}`, c.phone, c.address].filter(Boolean).map((l) => <div key={l as string}>{l}</div>)}</div>
          </div>
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>Venta</div>
            <table className="mt-1 w-full"><tbody className="align-top">
              <tr><td className="pr-3 text-ink-soft">Fecha</td><td className="font-semibold text-ink">{date}</td></tr>
              <tr><td className="pr-3 text-ink-soft">Estado</td><td>{SALE_STATUS[s.status].label}</td></tr>
              {s.status !== "delivered" && s.deliver_on && <tr><td className="pr-3 text-ink-soft">Entrega</td><td>{formatDate(`${s.deliver_on}T12:00:00Z`, { timeZone: "UTC", locale: region.locale })}</td></tr>}
              {s.received_by && <tr><td className="pr-3 text-ink-soft">Recibió</td><td>{s.received_by}</td></tr>}
            </tbody></table>
          </div>
        </div>

        <table className="mt-7 w-full text-[12.5px]">
          <thead>
            <tr className="text-left text-[10.5px] uppercase tracking-[0.15em] text-white" style={{ background: accent }}>
              <th className="px-3 py-2 text-right font-semibold">Cant.</th><th className="px-3 py-2 font-semibold">Prenda / servicio</th>
              <th className="px-3 py-2 text-right font-semibold">Precio</th><th className="px-3 py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={it.id} className={i % 2 ? "bg-paper/70" : ""}>
                <td className="px-3 py-2 text-right tabular-nums">{it.quantity}</td>
                <td className="px-3 py-2">{it.description}</td>
                <td className="px-3 py-2 text-right tabular-nums">{m(Number(it.unit_price))}</td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{m(Number(it.line_total))}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="no-break mt-4 flex justify-end">
          <dl className="w-80 space-y-1.5 text-[13px]">
            <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd className="tabular-nums">{m(Number(s.subtotal))}</dd></div>
            {disc > 0 && <div className="flex justify-between"><dt className="text-ink-soft">Descuento</dt><dd className="tabular-nums">−{m(disc)}</dd></div>}
            {Number(s.tax_rate) > 0 && <div className="flex justify-between"><dt className="text-ink-soft">IVA ({Number(s.tax_rate)}%)</dt><dd className="tabular-nums">{m(Number(s.tax_amount))}</dd></div>}
            <div className="flex justify-between border-t-2 pt-2 text-[15px] font-semibold" style={{ borderColor: accent }}><dt>Total</dt><dd className="font-display text-[20px] tabular-nums">{m(Number(s.total))}</dd></div>
            {returned > 0 && <div className="flex justify-between"><dt className="text-ink-soft">Devoluciones</dt><dd className="tabular-nums">−{m(returned)}</dd></div>}
            {s.status !== "draft" && <>
              <div className="flex justify-between"><dt className="text-ink-soft">Pagado</dt><dd className="tabular-nums">{m(paid)}</dd></div>
              <div className="flex justify-between font-semibold" style={{ color: accent }}><dt>{balance < -0.004 ? "A favor del cliente" : "Saldo pendiente"}</dt><dd className="tabular-nums">{m(Math.abs(balance) > 0.004 ? Math.abs(balance) : 0)}</dd></div>
            </>}
          </dl>
        </div>

        {pays.length > 0 && (
          <section className="no-break mt-6">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: accent }}>Pagos</h2>
            <table className="mt-2 w-full text-[12px]"><tbody className="divide-y divide-line">{pays.map((p) => (
              <tr key={p.id}><td className="py-1 pr-3 text-ink-soft">{formatDate(`${p.paid_at}T12:00:00Z`, { timeZone: "UTC", locale: region.locale })}</td><td className="py-1">{PAYMENT_KIND[p.kind]}</td>
                <td className="py-1 text-right tabular-nums">{formatMoney(Number(p.amount), p.currency_code, region.locale)}</td></tr>))}</tbody></table>
          </section>
        )}
        {rets.length > 0 && (
          <section className="no-break mt-6">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: accent }}>Devoluciones</h2>
            <ul className="mt-2 space-y-1 text-[12px]">{rets.map((r) => (
              <li key={r.id}><b>{formatDate(`${r.returned_on}T12:00:00Z`, { timeZone: "UTC", locale: region.locale })}</b> · {r.reason} ·{" "}
                {retItems.filter((x) => x.return_id === r.id).map((x) => `${x.quantity} × ${items.find((i) => i.id === x.sale_item_id)?.description ?? "prenda"}`).join(", ")}
                {Number(r.refund_amount) > 0 ? ` · reembolso ${m(Number(r.refund_amount))}` : ""}</li>))}</ul>
          </section>
        )}
        {s.notes && <p className="mt-6 whitespace-pre-line rounded-lg border border-line px-4 py-3 text-[12.5px]"><b>Notas:</b> {s.notes}</p>}

        {s.status !== "draft" && (
          <div className="no-break mt-12 grid grid-cols-2 gap-10">
            {[{ role: `Entregado por ${b.name}`, name: b.signer_name }, { role: "Recibido conforme (cliente)", name: s.received_by || c.name }].map((x) => (
              <div key={x.role} className="text-center">
                <div className="h-14" />
                <div className="border-t-[1.5px] border-ink pt-2 text-[12.5px] font-semibold">{x.name || "Nombre: ____________________________"}</div>
                <div className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>{x.role}</div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-8 text-center text-[10.5px] text-ink-soft">Conserve este comprobante. Es necesario para cualquier cambio, ajuste o devolución.</p>
      </Sheet>
    </PrintLayout>
  );
}
