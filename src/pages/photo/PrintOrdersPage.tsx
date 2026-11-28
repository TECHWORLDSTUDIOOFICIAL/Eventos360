import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { MessageCircle, Plus, Printer, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatMoney, plural } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { waNumber } from "@/lib/pro";
import { galleryUrl } from "@/lib/galleries";
import { PRINT_STATUS, useInvalidatePhoto, usePrintItems, usePrintOrders, usePrintProducts, type PrintOrder, type PrintProduct } from "@/lib/photoSessions";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { Alert, Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, cx } from "@/components/ui";

/** Pedidos de impresión que hacen los clientes desde su galería, y la lista de tamaños con precio y costo. */
export default function PrintOrdersPage() {
  const { ws, region } = useWorkspace();
  const { data: orders, isLoading } = usePrintOrders(ws.id);
  const { data: products } = usePrintProducts(ws.id);
  const [tab, setTab] = useState<"open" | "closed" | "products">("open");
  const [open, setOpen] = useState<PrintOrder | null>(null);
  const isOpen = (o: PrintOrder) => !["delivered", "canceled"].includes(o.status);
  const list = (orders ?? []).filter((o) => (tab === "open" ? isOpen(o) : !isOpen(o)));
  const money = (n: number, c: string) => formatMoney(Number(n), c, region.locale);
  return (
    <div className="animate-rise">
      <PageHeader title="Impresiones" description="Tus clientes piden impresiones desde su galería. Aquí confirmas, cobras y marcas la entrega; los pedidos pagados cuentan como venta en Finanzas." />
      {!products?.length && tab !== "products" && <Alert tone="info" title="Primero define tus tamaños">
        Agrega en “Tamaños y precios” lo que ofreces (4×6, 8×10, lienzo…). Luego activa “Permitir pedir impresiones” en la configuración de cada galería.
      </Alert>}
      <div className="mb-5 mt-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {([["open", "En proceso"], ["closed", "Entregados y cancelados"], ["products", "Tamaños y precios"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", tab === k ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-muted hover:text-ink")}>{l}</button>
        ))}
      </div>
      {tab === "products" ? <Products /> : isLoading ? <Spinner /> : !list.length ? (
        <Card><EmptyState icon={<Printer className="size-6" />} title={tab === "open" ? "No hay pedidos en proceso" : "Aún no hay pedidos cerrados"}>
          Cuando un cliente envíe un pedido desde su galería aparecerá aquí.
        </EmptyState></Card>
      ) : (
        <Card><ul className="divide-y divide-line">{list.map((o) => (
          <li key={o.id}><button type="button" onClick={() => setOpen(o)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left text-sm hover:bg-paper">
            <span className="w-14 font-mono text-xs text-muted">IMP-{String(o.number).padStart(3, "0")}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{o.customer_name}</span><span className="block truncate text-xs text-muted">{o.gallery_title ?? "Galería eliminada"} · {new Date(o.created_at).toLocaleDateString(region.locale, { day: "numeric", month: "short" })}</span></span>
            <span className="font-semibold tabular-nums">{money(o.subtotal, o.currency_code)}</span>
            <Badge tone={PRINT_STATUS[o.status]?.tone}>{PRINT_STATUS[o.status]?.label}</Badge>
          </button></li>))}
        </ul></Card>
      )}
      {open && <OrderDialog order={orders?.find((o) => o.id === open.id) ?? open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function OrderDialog({ order, onClose }: { order: PrintOrder; onClose: () => void }) {
  const { ws, region, readOnly } = useWorkspace();
  const { data: all } = usePrintItems(ws.id);
  const invalidate = useInvalidatePhoto();
  const items = (all ?? []).filter((i) => i.order_id === order.id);
  const money = (n: number) => formatMoney(Number(n), order.currency_code, region.locale);
  const [err, setErr] = useState<string | null>(null);
  async function setStatus(status: string) {
    setErr(null);
    const { error } = await supabase.from("print_orders").update({ status }).eq("id", order.id);
    if (error) setErr(error.message); else await invalidate();
  }
  const count = items.reduce((t, i) => t + i.quantity, 0);
  const profit = Number(order.subtotal) - Number(order.cost_total);
  const msg = `Hola ${order.customer_name.split(" ")[0]}, recibimos tu pedido de impresión IMP-${String(order.number).padStart(3, "0")}: ${count} impresiones por ${money(order.subtotal)}.`;
  return (
    <Dialog open onClose={onClose} title={`Pedido IMP-${String(order.number).padStart(3, "0")}`} wide
      footer={<><Button variant="secondary" onClick={onClose}>Cerrar</Button></>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{order.customer_name}</div>
            <div className="text-sm text-muted">{order.phone}{order.gallery_id ? <> · <Link to={workspacePath(ws.kind, ws.id, `m/deliverables/${order.gallery_id}`)} className="underline">{order.gallery_title}</Link></> : ` · ${order.gallery_title ?? ""}`}</div>
            {order.notes && <p className="mt-1 whitespace-pre-line text-sm">{order.notes}</p>}
          </div>
          {order.phone && <a href={`https://wa.me/${waNumber(order.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>WhatsApp</Button></a>}
          <Select value={order.status} onChange={(e) => void setStatus(e.target.value)} disabled={readOnly} className="h-9 w-40" aria-label="Estado del pedido">
            {Object.entries(PRINT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        </div>
        {err && <Alert tone="danger">{err}</Alert>}
        <ul className="divide-y divide-line rounded-xl border border-line">{items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
            {i.thumb_path ? <img src={galleryUrl(i.thumb_path)} alt="" className="size-12 shrink-0 rounded object-cover" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} /> : <span className="size-12 shrink-0 rounded bg-paper" />}
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{i.file_name}</span><span className="block text-xs text-muted">{i.product_name} · {money(i.unit_price)} c/u</span></span>
            <span className="tabular-nums text-muted">×{i.quantity}</span>
            <span className="w-24 text-right font-semibold tabular-nums">{money(i.line_total)}</span>
          </li>))}
        </ul>
        <dl className="ml-auto grid w-full max-w-xs grid-cols-2 gap-y-1 text-sm">
          <dt className="text-muted">{plural(count, "impresión", "impresiones")}</dt><dd className="text-right font-semibold tabular-nums">{money(order.subtotal)}</dd>
          <dt className="text-muted">Costo de laboratorio</dt><dd className="text-right tabular-nums">−{money(order.cost_total)}</dd>
          <dt className="border-t border-line pt-1 font-semibold">Ganancia</dt><dd className={cx("border-t border-line pt-1 text-right font-semibold tabular-nums", profit < 0 && "text-danger")}>{money(profit)}</dd>
        </dl>
        <p className="text-xs text-muted">Los precios quedan fijados al momento del pedido. Al marcarlo como “Pagado” se suma a tus ventas en Finanzas y Reportes.</p>
      </div>
    </Dialog>
  );
}

function Products() {
  const { ws, region, readOnly } = useWorkspace();
  const { data: products, isLoading } = usePrintProducts(ws.id);
  const invalidate = useInvalidatePhoto();
  const [editing, setEditing] = useState<PrintProduct | "new" | null>(null);
  if (isLoading) return <Spinner />;
  return (
    <div className="space-y-3">
      {!readOnly && <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Agregar tamaño</Button>}
      {!products?.length ? <Card><EmptyState icon={<Printer className="size-6" />} title="Sin tamaños todavía">Ej. 4×6 lustre, 5×7, 8×10, 11×14, lienzo 16×20. Pon tu precio de venta y lo que te cobra el laboratorio para ver la ganancia real.</EmptyState></Card> : (
        <Card><ul className="divide-y divide-line">{products.map((p) => {
          const margin = Number(p.price) > 0 ? Math.round(((Number(p.price) - Number(p.cost)) / Number(p.price)) * 100) : 0;
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <span className="min-w-0 flex-1 font-semibold">{p.name}{!p.is_active && <Badge tone="neutral" className="ml-2">Oculto</Badge>}</span>
              <span className="text-muted">Costo {formatMoney(Number(p.cost), p.currency_code, region.locale)}</span>
              <span className="w-24 text-right font-semibold tabular-nums">{formatMoney(Number(p.price), p.currency_code, region.locale)}</span>
              <span className={cx("w-20 text-right text-xs", margin < 30 ? "text-danger" : "text-muted")}>margen {margin}%</span>
              {!readOnly && <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>Editar</Button>}
            </li>);
        })}</ul></Card>
      )}
      {editing && <ProductDialog product={editing === "new" ? null : editing} count={products?.length ?? 0} onClose={() => setEditing(null)} onSaved={invalidate} />}
    </div>
  );
}

function ProductDialog({ product, count, onClose, onSaved }: { product: PrintProduct | null; count: number; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const { ws, region } = useWorkspace();
  const [f, setF] = useState({ name: product?.name ?? "", price: product ? String(product.price) : "", cost: product ? String(product.cost) : "", currency_code: product?.currency_code ?? region.currency_code, is_active: product?.is_active ?? true });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2) return setError("Escribe el nombre del tamaño.");
    if (!(Number(f.price) > 0)) return setError("Escribe el precio de venta.");
    setBusy(true); setError(null);
    const row = { name: f.name.trim(), price: Number(f.price), cost: Number(f.cost) || 0, currency_code: f.currency_code, is_active: f.is_active };
    const { error: er } = product ? await supabase.from("print_products").update(row).eq("id", product.id) : await supabase.from("print_products").insert({ ...row, workspace_id: ws.id, sort: count });
    setBusy(false);
    if (er) return setError(er.message);
    await onSaved(); onClose();
  }
  async function remove() {
    if (!product || !confirm("¿Eliminar este tamaño? Los pedidos anteriores conservan su precio.")) return;
    await supabase.from("print_products").delete().eq("id", product.id); await onSaved(); onClose();
  }
  return (
    <Dialog open onClose={onClose} title={product ? "Editar tamaño" : "Nuevo tamaño"}
      footer={<>{product && <Button variant="ghost" className="mr-auto text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="print-product" variant="accent" loading={busy}>Guardar</Button></>}>
      <form id="print-product" onSubmit={submit} className="space-y-4">
        <Field label="Nombre">{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ej. 8×10 lustre" autoFocus />}</Field>
        <div className="grid grid-cols-[1fr_1fr_90px] gap-3">
          <Field label="Precio de venta">{(id) => <Input id={id} type="number" min="0" step="0.01" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />}</Field>
          <Field label="Costo del laboratorio" optional>{(id) => <Input id={id} type="number" min="0" step="0.01" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} />}</Field>
          <Field label="Moneda">{(id) => <Select id={id} value={f.currency_code} onChange={(e) => setF({ ...f, currency_code: e.target.value })}><option value="NIO">C$</option><option value="USD">US$</option></Select>}</Field>
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} className="mt-0.5 size-4 accent-ink" />
          <span>Disponible para pedir<span className="block text-xs text-muted">Usa una sola moneda para todos los tamaños: un pedido no puede mezclar monedas.</span></span></label>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}
