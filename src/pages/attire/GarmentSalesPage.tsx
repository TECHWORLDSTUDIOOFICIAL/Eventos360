import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Ban, Lock, Pencil, Plus, Printer, RotateCcw, Search, ShoppingBag, Tag, Trash2, Truck, Undo2, Wallet } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/queries";
import { useEvents } from "@/lib/events";
import { PAYMENT_KIND, docNumber, useCustomers, usePayments, type Payment } from "@/lib/pro";
import {
  SALE_PREFIX, SALE_STATUS, productLabel, useGarmentSaleItems, useGarmentSales, useInvalidateSales, useSaleProducts, useSaleReturnItems, useSaleReturns, useSaleStock,
  type GarmentSale, type GarmentSaleItem, type SaleProduct, type SaleReturn, type SaleReturnItem, type SaleStatus,
} from "@/lib/garmentSales";
import { FITTING_KIND, FITTING_STATUS, useAdjustments, useFittings } from "@/lib/attire";
import { formatDate, formatMoney, plural } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { AdjustmentsCard } from "@/pages/attire/FittingsPage";
import { PaymentDialog } from "@/pages/pro/FinancePage";
import { CustomerSelect } from "@/components/QuickCreate";
import { Alert, Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";

const BASE = "m/garment_sales";

export default function GarmentSalesPage() {
  const { itemId } = useParams();
  if (itemId === "nueva") return <NewSale />;
  return itemId ? <SaleEditor id={itemId} /> : <SaleList />;
}

const TABS: { key: string; label: string; statuses: SaleStatus[] | null }[] = [
  { key: "activas", label: "Activas", statuses: ["draft", "reserved"] },
  { key: "entregadas", label: "Entregadas", statuses: ["delivered"] },
  { key: "canceladas", label: "Canceladas", statuses: ["canceled"] },
  { key: "todas", label: "Todas", statuses: null },
  { key: "prendas", label: "Prendas a la venta", statuses: null },
];

const StatusBadge = ({ s }: { s: Pick<GarmentSale, "status"> }) => <Badge tone={SALE_STATUS[s.status].tone}>{SALE_STATUS[s.status].label}</Badge>;

function SaleList() {
  const { ws, region, readOnly } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const { data, isLoading } = useGarmentSales(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const { data: returns } = useSaleReturns(ws.id);
  const [q, setQ] = useState("");
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab")! : "activas";
  const setTab = (k: string) => setParams(k === "activas" ? {} : { tab: k }, { replace: true });
  const cust = (id: string) => customers?.find((c) => c.id === id)?.name ?? "";
  const statuses = TABS.find((t) => t.key === tab)?.statuses;
  const list = useMemo(() => (data ?? []).filter((s) => (!statuses || statuses.includes(s.status))
    && (!q || `${docNumber(SALE_PREFIX, s.number)} ${s.title} ${cust(s.customer_id)}`.toLowerCase().includes(q.toLowerCase()))),
  [data, q, tab, customers]); // eslint-disable-line react-hooks/exhaustive-deps
  const newUrl = workspacePath(ws.kind, ws.id, `${BASE}/nueva`);

  return (
    <div className="animate-rise">
      <PageHeader title="Venta de prendas" description="Vende vestidos, trajes y accesorios: aparta la prenda para el cliente, registra sus pagos y, al entregarla, sale de tus existencias. Separado del alquiler."
        actions={!readOnly && (tab === "prendas" ? null : <Link to={newUrl}><Button variant="accent" icon={<Plus className="size-4" />}>Nueva venta</Button></Link>)} />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", tab === t.key ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-muted hover:text-ink")}>{t.label}</button>))}
      </div>
      {tab === "prendas" ? <ProductsTab /> : (
        <Card>
          <div className="border-b border-line p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por número, título o cliente" className="h-10 pl-9" />
            </div>
          </div>
          {isLoading ? <Spinner /> : !data?.length ? (
            <EmptyState icon={<ShoppingBag className="size-6" />} title="Aún no tienes ventas"
              action={!readOnly && <Link to={newUrl}><Button variant="accent">Crear la primera</Button></Link>}>
              Primero agrega en "Prendas a la venta" lo que tienes para vender, con su costo y precio. Luego crea la venta con el cliente.
            </EmptyState>
          ) : !list.length ? <p className="px-5 py-10 text-center text-sm text-muted">No hay ventas en esta vista.</p> : (
            <ul className="divide-y divide-line">
              {list.map((s) => (
                <li key={s.id}>
                  <Link to={workspacePath(ws.kind, ws.id, `${BASE}/${s.id}`)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:px-5">
                    <span className="w-20 font-mono text-xs text-muted">{docNumber(SALE_PREFIX, s.number)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{s.title}</span>
                      <span className="block truncate text-xs text-muted">{cust(s.customer_id)}{s.status === "delivered" && s.delivered_at ? ` · entregada el ${formatDate(s.delivered_at, { timeZone: region.timezone })}`
                        : s.deliver_on ? ` · entrega ${formatDate(`${s.deliver_on}T12:00:00Z`, { timeZone: "UTC" })}` : ""}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatMoney(Number(s.total), s.currency_code, region.locale)}</span>
                    {returns?.some((r) => r.sale_id === s.id) && <Badge tone="warn">Con devolución</Badge>}
                    <StatusBadge s={s} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Prendas en venta (existencias)
function ProductsTab() {
  const { ws, region, readOnly } = useWorkspace();
  const [archived, setArchived] = useState(false);
  const { data, isLoading } = useSaleProducts(ws.id, { includeInactive: true });
  const { data: stock } = useSaleStock(ws.id);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<SaleProduct | "new" | null>(null);
  const st = (id: string) => stock?.find((s) => s.product_id === id);
  const list = (data ?? []).filter((p) => p.is_active !== archived && (!q || `${p.name} ${p.category ?? ""} ${p.size ?? ""} ${p.color ?? ""} ${p.sku ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const value = (data ?? []).filter((p) => p.is_active && p.currency_code === region.currency_code).reduce((t, p) => t + p.stock_qty * Number(p.unit_cost), 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar prenda, talla o color…" aria-label="Buscar prendas" className="max-w-sm flex-1" />
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Ver archivadas</label>
        {!readOnly && <Button variant="accent" className="ml-auto" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Agregar prenda</Button>}
      </div>
      {value > 0 && <p className="text-sm text-muted">Mercadería en tienda (a costo): <span className="font-semibold text-ink tabular-nums">{formatMoney(value, region.currency_code, region.locale)}</span></p>}
      <Card>
        {isLoading ? <Spinner /> : !list.length ? (
          <EmptyState icon={<Tag className="size-6" />} title={archived ? "Sin prendas archivadas" : "Aún no tienes prendas a la venta"}
            action={!readOnly && !archived && <Button variant="accent" onClick={() => setEditing("new")}>Agregar prenda</Button>}>
            {!archived && "Registra cada prenda por talla y color, con cuántas tienes, lo que te costó y su precio de venta."}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-line text-left text-xs text-muted">
                <tr><th className="px-4 py-2 font-medium">Prenda</th><th className="px-2 py-2 text-right font-medium">En tienda</th><th className="px-2 py-2 text-right font-medium">Apartadas</th>
                  <th className="px-2 py-2 text-right font-medium">Libres</th><th className="px-2 py-2 text-right font-medium">Costo</th><th className="px-2 py-2 text-right font-medium">Precio</th>
                  <th className="px-2 py-2 text-right font-medium">Margen</th><th className="w-10" /></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((p) => {
                  const s = st(p.id);
                  const margin = Number(p.price) > 0 ? Math.round((1 - Number(p.unit_cost) / Number(p.price)) * 100) : null;
                  const money = (n: number) => formatMoney(n, p.currency_code, region.locale);
                  return (
                    <tr key={p.id} className="align-top">
                      <td className="px-4 py-2.5"><div className="font-medium">{productLabel(p)}</div><div className="text-xs text-muted">{[p.category, p.sku].filter(Boolean).join(" · ") || "Sin categoría"}</div></td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{p.stock_qty}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-muted">{s?.committed ?? 0}</td>
                      <td className={cx("px-2 py-2.5 text-right font-semibold tabular-nums", (s?.available ?? p.stock_qty) <= 0 ? "text-danger" : "text-ok")}>{s?.available ?? p.stock_qty}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{Number(p.unit_cost) > 0 ? money(Number(p.unit_cost)) : <span className="text-warn">Sin costo</span>}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{money(Number(p.price))}</td>
                      <td className={cx("px-2 py-2.5 text-right tabular-nums", margin !== null && margin < 20 ? "text-warn" : "text-muted")}>{margin === null ? "—" : `${margin}%`}</td>
                      <td className="px-2 py-2.5">{!readOnly && <button onClick={() => setEditing(p)} className="rounded-lg p-1.5 text-muted hover:text-ink" aria-label={`Editar ${p.name}`}><Pencil className="size-4" /></button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && <ProductDialog product={editing === "new" ? null : editing} committed={editing === "new" ? 0 : st(editing.id)?.committed ?? 0} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ProductDialog({ product: p, committed, onClose }: { product: SaleProduct | null; committed: number; onClose: () => void }) {
  const { ws, region } = useWorkspace();
  const invalidate = useInvalidateSales();
  const [f, setF] = useState({
    name: p?.name ?? "", category: p?.category ?? "", size: p?.size ?? "", color: p?.color ?? "", sku: p?.sku ?? "", description: p?.description ?? "",
    stock_qty: String(p?.stock_qty ?? 1), unit_cost: p ? String(p.unit_cost) : "", price: p ? String(p.price) : "", currency_code: p?.currency_code ?? region.currency_code, is_active: p?.is_active ?? true,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const cost = Number(f.unit_cost) || 0, price = Number(f.price) || 0;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2) return setError("Escribe el nombre de la prenda.");
    const qty = Number(f.stock_qty);
    if (!Number.isInteger(qty) || qty < 0) return setError("Las existencias deben ser un número entero.");
    if (qty < committed) return setError(`Hay ${committed} apartadas de esta prenda: las existencias no pueden ser menos.`);
    if (!(price > 0)) return setError("Escribe el precio de venta.");
    setBusy(true); setError(null);
    const row = { name: f.name.trim(), category: f.category.trim() || null, size: f.size.trim() || null, color: f.color.trim() || null, sku: f.sku.trim() || null,
      description: f.description.trim() || null, stock_qty: qty, unit_cost: cost, price, currency_code: f.currency_code, is_active: f.is_active };
    const res = p ? await supabase.from("sale_products").update(row).eq("id", p.id) : await supabase.from("sale_products").insert({ ...row, workspace_id: ws.id });
    setBusy(false);
    if (res.error) return setError(res.error.code === "23505" ? "Ya tienes otra prenda con ese código." : res.error.message);
    await invalidate(); onClose();
  }
  async function remove() {
    if (!p || !confirm(`¿Eliminar "${p.name}"?`)) return;
    const { error: er } = await supabase.from("sale_products").delete().eq("id", p.id);
    if (er) return setError(er.code === "23503" ? "Esta prenda ya aparece en ventas: no se puede eliminar. Desmarca \"A la venta\" para archivarla." : er.message);
    await invalidate(); onClose();
  }
  return (
    <Dialog open onClose={onClose} title={p ? "Editar prenda" : "Agregar prenda a la venta"} wide
      footer={<>{p && <Button variant="ghost" className="mr-auto text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="product-form" variant="accent" loading={busy}>Guardar</Button></>}>
      <form id="product-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Prenda">{(id) => <Input id={id} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder='Ej. Vestido de novia "Isabella"' autoFocus />}</Field></div>
        <Field label="Categoría" optional>{(id) => <Input id={id} value={f.category} onChange={(e) => set("category", e.target.value)} placeholder="Novia, Caballero, Accesorios…" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Talla" optional>{(id) => <Input id={id} value={f.size} onChange={(e) => set("size", e.target.value)} placeholder="8, M, 40…" />}</Field>
          <Field label="Color" optional>{(id) => <Input id={id} value={f.color} onChange={(e) => set("color", e.target.value)} />}</Field>
        </div>
        <Field label="En tienda" hint={committed ? `${committed} apartadas` : "Unidades que tienes"}>{(id, d) => <Input id={id} aria-describedby={d} type="number" min={0} step={1} value={f.stock_qty} onChange={(e) => set("stock_qty", e.target.value)} />}</Field>
        <Field label="Código" optional>{(id) => <Input id={id} value={f.sku} onChange={(e) => set("sku", e.target.value)} />}</Field>
        <Field label="Costo por unidad" hint="Lo que te costó (compra o confección).">{(id, d) => <Input id={id} aria-describedby={d} type="number" min={0} step="0.01" value={f.unit_cost} onChange={(e) => set("unit_cost", e.target.value)} />}</Field>
        <div className="grid grid-cols-[1fr_140px] gap-2">
          <Field label="Precio de venta">{(id) => <Input id={id} type="number" min={0} step="0.01" value={f.price} onChange={(e) => set("price", e.target.value)} />}</Field>
          <Field label="Moneda">{(id) => <Select id={id} value={f.currency_code} onChange={(e) => set("currency_code", e.target.value)}><option value="NIO">C$</option><option value="USD">US$</option></Select>}</Field>
        </div>
        {price > 0 && <p className={cx("text-sm sm:col-span-2", cost >= price ? "text-danger" : "text-muted")}>
          {cost >= price ? "El precio no cubre el costo: venderías con pérdida." : `Ganancia por unidad: ${formatMoney(price - cost, f.currency_code, region.locale)} (${Math.round((1 - cost / price) * 100)}% del precio, sin IVA).`}</p>}
        <div className="sm:col-span-2"><Field label="Descripción" optional>{(id) => <Textarea id={id} value={f.description} onChange={(e) => set("description", e.target.value)} className="min-h-14" />}</Field></div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.is_active} onChange={(e) => set("is_active", e.target.checked)} />A la venta (si la desmarcas, queda archivada)</label>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Nueva venta
function NewSale() {
  const { ws, region } = useWorkspace();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const invalidate = useInvalidateSales();
  const { data: events } = useEvents(ws.id);
  const [f, setF] = useState({ customer_id: params.get("cliente") ?? "", event_id: "", title: "", deliver_on: "", currency_code: region.currency_code });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.customer_id) return setError("Elige el cliente.");
    if (f.title.trim().length < 2) return setError("Escribe un título.");
    setBusy(true); setError(null);
    const { data, error: err } = await supabase.from("garment_sales").insert({
      workspace_id: ws.id, customer_id: f.customer_id, event_id: f.event_id || null, title: f.title.trim(), deliver_on: f.deliver_on || null,
      currency_code: f.currency_code, tax_rate: region.tax_rate,
    }).select("id").single();
    setBusy(false);
    if (err) return setError(err.message);
    await invalidate();
    navigate(workspacePath(ws.kind, ws.id, `${BASE}/${(data as { id: string }).id}`), { replace: true });
  }
  const evs = (events ?? []).filter((e) => e.customer_id === f.customer_id);
  return (
    <div className="animate-rise mx-auto max-w-xl">
      <PageHeader title="Nueva venta" description="Después agregas las prendas y el sistema verifica que haya existencias." />
      <Card className="p-5">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Cliente">{(id) => <CustomerSelect id={id} value={f.customer_id} onChange={(v) => setF((s) => ({ ...s, customer_id: v, event_id: "" }))} />}</Field>
          {evs.length > 0 && <Field label="Evento" optional>{(id) => <Select id={id} value={f.event_id} onChange={(e) => set("event_id", e.target.value)}><option value="">Sin evento</option>{evs.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}</Select>}</Field>}
          <Field label="Título">{(id) => <Input id={id} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Ej. Vestido de novia de María José" />}</Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Entrega prometida" optional>{(id) => <Input id={id} type="date" value={f.deliver_on} onChange={(e) => set("deliver_on", e.target.value)} />}</Field>
            <Field label="Moneda">{(id) => <Select id={id} value={f.currency_code} onChange={(e) => set("currency_code", e.target.value)}><option value="NIO">Córdobas (C$)</option><option value="USD">Dólares (US$)</option></Select>}</Field>
          </div>
          {error && <Alert tone="danger">{error}</Alert>}
          <Button type="submit" variant="accent" className="w-full" loading={busy}>Crear y agregar prendas</Button>
        </form>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ Editor
function SaleEditor({ id }: { id: string }) {
  const { ws, region, readOnly, modules } = useWorkspace();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const invalidate = useInvalidateSales();
  const { data: customers } = useCustomers(ws.id);
  const sale = useQuery({ queryKey: ["garment-sale", id], queryFn: async () => unwrap<GarmentSale>(await supabase.from("garment_sales").select("*").eq("id", id).single()) });
  const items = useGarmentSaleItems(id);
  const hasFinance = modules.some((m) => m.module_key === "finance");
  const hasFittings = modules.some((m) => m.module_key === "fittings");
  const { data: fittings } = useFittings(ws.id, hasFittings);
  const { data: adjustments } = useAdjustments(ws.id, hasFittings);
  const payments = usePayments(ws.id);
  const { data: allReturns } = useSaleReturns(ws.id);
  const { data: allReturnItems } = useSaleReturnItems(ws.id);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger" | "info"; text: string } | null>(null);
  const [dialog, setDialog] = useState<"deliver" | "pay" | "return" | null>(null);
  const [f, setF] = useState<Partial<GarmentSale>>({});
  useEffect(() => { if (sale.data) setF(sale.data); }, [sale.data]);

  if (sale.isLoading) return <Spinner />;
  const s = sale.data;
  if (!s) return <Card><EmptyState title="Venta no encontrada" /></Card>;
  const base = (p: string) => workspacePath(ws.kind, ws.id, p);
  const customer = customers?.find((c) => c.id === s.customer_id);
  const money = (n: number) => formatMoney(n, s.currency_code, region.locale);
  const editable = !readOnly && (s.status === "draft" || s.status === "reserved");
  const mine = (payments.data ?? []).filter((p: Payment & { garment_sale_id?: string | null }) => p.garment_sale_id === s.id);
  const returns = (allReturns ?? []).filter((r) => r.sale_id === s.id);
  const returnedGross = returns.reduce((t, r) => t + Number(r.net_amount) + Number(r.tax_amount), 0);
  const returnedNet = returns.reduce((t, r) => t + Number(r.net_amount), 0);
  const costRecovered = returns.reduce((t, r) => t + Number(r.cost_recovered), 0);
  const paid = mine.filter((p) => p.currency_code === s.currency_code).reduce((t, p) => t + Number(p.amount), 0);
  const balance = Number(s.total) - returnedGross - paid;
  const advance = Math.round(Number(s.total) * Number(s.advance_pct)) / 100;
  const adjCost = (adjustments ?? []).filter((a) => a.garment_sale_id === s.id && a.currency_code === s.currency_code).reduce((t, a) => t + Number(a.cost), 0);
  const net = Number(s.subtotal) - Math.min(Number(s.discount_amount), Number(s.subtotal)) - returnedNet;
  const cost = Number(s.cost_total) + adjCost - costRecovered;
  const pendingAdj = (adjustments ?? []).filter((a) => a.garment_sale_id === s.id && a.status !== "done").length;

  async function save(patch: Partial<GarmentSale>) {
    const { error } = await supabase.from("garment_sales").update(patch).eq("id", id);
    if (error) { setMsg({ tone: "danger", text: error.message }); await invalidate(); return false; }
    await invalidate();
    return true;
  }
  async function saveHeader() {
    await save({ title: f.title?.trim() || s!.title, deliver_on: f.deliver_on || null, notes: f.notes?.trim() || null,
      ...(editable ? { discount_amount: Number(f.discount_amount) || 0, tax_rate: Number(f.tax_rate) || 0, advance_pct: Number(f.advance_pct) || 0 } : {}) });
  }
  async function setStatus(status: SaleStatus, question?: string) {
    if (question && !confirm(question)) return;
    if ((status === "reserved" || status === "delivered") && !(items.data ?? []).length) return setMsg({ tone: "danger", text: "Agrega al menos una prenda antes." });
    if (await save({ status })) {
      setMsg(status === "reserved" ? { tone: "ok", text: "Prendas apartadas: ya no se pueden vender a otro cliente." } : null);
    }
  }
  async function remove() {
    if (!confirm(`¿Eliminar ${docNumber(SALE_PREFIX, s!.number)}?`)) return;
    const { error } = await supabase.from("garment_sales").delete().eq("id", id);
    if (error) return setMsg({ tone: "danger", text: error.message });
    await invalidate();
    navigate(base(BASE));
  }
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));

  return (
    <div className="animate-rise">
      <Link to={base(BASE)} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />Venta de prendas</Link>
      <PageHeader eyebrow={<span className="inline-flex items-center gap-2">{docNumber(SALE_PREFIX, s.number)} <StatusBadge s={s} /></span>}
        title={s.title}
        description={customer ? <Link to={base(`m/customers/${customer.id}`)} className="hover:underline">{customer.name}</Link> : null}
        actions={<>
          {s.status !== "canceled" && <Link to={base(`imprimir/venta?id=${id}`)}><Button variant="secondary" icon={<Printer className="size-4" />}>Comprobante</Button></Link>}
          {!readOnly && s.status === "delivered" && <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => setDialog("return")}>Registrar devolución</Button>}
          {!readOnly && s.status === "draft" && <Button variant="secondary" icon={<Lock className="size-4" />} onClick={() => void setStatus("reserved")}>Apartar prendas</Button>}
          {!readOnly && (s.status === "draft" || s.status === "reserved") && <Button variant="accent" icon={<Truck className="size-4" />} onClick={() => {
            if (pendingAdj && !confirm(`Hay ${plural(pendingAdj, "ajuste pendiente", "ajustes pendientes")} de sastrería. ¿Entregar de todas formas?`)) return;
            setDialog("deliver");
          }}>Registrar entrega</Button>}
        </>} />
      {msg && <div className="mb-4"><Alert tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Alert></div>}
      {s.status === "delivered" && <div className="mb-4"><Alert tone="ok" title="Entregada">Entregada el {formatDate(s.delivered_at, { timeZone: region.timezone, withTime: true })}{s.received_by ? ` · recibió ${s.received_by}` : ""}. Las prendas ya salieron de tus existencias.</Alert></div>}
      {s.status === "reserved" && <div className="mb-4"><Alert tone="info" title="Apartada">{SALE_STATUS.reserved.hint}{s.deliver_on ? ` Entrega prometida: ${formatDate(`${s.deliver_on}T12:00:00Z`, { timeZone: "UTC" })}.` : ""}</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6 [&>*]:min-w-0">
          <ItemsCard sale={s} items={items.data ?? []} editable={editable} money={money} showCost={hasFinance} onError={(t) => setMsg({ tone: "danger", text: t })} />
          {returns.length > 0 && <ReturnsCard returns={returns} lines={allReturnItems ?? []} items={items.data ?? []} money={money} />}
          {hasFittings && s.status !== "canceled" && <>
            <Card>
              <CardHeader title="Pruebas" description="Citas del cliente para probarse la prenda antes de entregarla."
                action={!readOnly && s.status !== "delivered" && <Link to={base(`m/fittings?venta=${id}`)}><Button size="sm" variant="secondary" icon={<Plus className="size-4" />}>Agendar prueba</Button></Link>} />
              <ul className="divide-y divide-line border-t border-line">{(fittings ?? []).filter((x) => x.garment_sale_id === s.id).map((x) => (
                <li key={x.id}><Link to={base(`m/fittings/${x.id}`)} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-paper">
                  <span className="min-w-0 flex-1"><span className="font-medium">{FITTING_KIND[x.kind]}</span> <span className="text-muted">· {formatDate(x.starts_at, { timeZone: region.timezone, withTime: true })}</span></span>
                  <Badge tone={FITTING_STATUS[x.status].tone}>{FITTING_STATUS[x.status].label}</Badge></Link></li>))}
                {!(fittings ?? []).some((x) => x.garment_sale_id === s.id) && <li className="px-5 py-3 text-sm text-muted">Sin pruebas agendadas.</li>}
              </ul>
            </Card>
            <AdjustmentsCard customerId={s.customer_id} rentalId={null} saleId={s.id} />
          </>}
          <Card>
            <CardHeader title="Entrega" description={SALE_STATUS[s.status].hint} />
            <fieldset disabled={readOnly || s.status === "canceled"} className="grid gap-3 p-4 sm:grid-cols-2">
              <Field label="Título">{(i) => <Input id={i} value={f.title ?? ""} onChange={(e) => set("title", e.target.value)} onBlur={() => void saveHeader()} />}</Field>
              <Field label="Entrega prometida" optional>{(i) => <Input id={i} type="date" value={f.deliver_on ?? ""} onChange={(e) => set("deliver_on", e.target.value)} onBlur={() => void saveHeader()} />}</Field>
              <div className="sm:col-span-2"><Field label="Notas" optional>{(i) => <Textarea id={i} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} onBlur={() => void saveHeader()} placeholder="Ej. entregar planchado y en funda" />}</Field></div>
            </fieldset>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{money(Number(s.subtotal))}</dd></div>
              {Number(s.discount_amount) > 0 && <div className="flex justify-between"><dt className="text-muted">Descuento</dt><dd className="tabular-nums">−{money(Math.min(Number(s.discount_amount), Number(s.subtotal)))}</dd></div>}
              {Number(s.tax_rate) > 0 && <div className="flex justify-between"><dt className="text-muted">IVA ({Number(s.tax_rate)}%)</dt><dd className="tabular-nums">{money(Number(s.tax_amount))}</dd></div>}
              <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Total</dt><dd className="font-display text-2xl tabular-nums">{money(Number(s.total))}</dd></div>
              {returnedGross > 0 && <div className="flex justify-between text-warn"><dt>Devuelto (con IVA)</dt><dd className="tabular-nums">−{money(returnedGross)}</dd></div>}
              {Number(s.advance_pct) > 0 && s.status !== "delivered" && <div className="flex justify-between text-[var(--accent)]"><dt>Anticipo ({Number(s.advance_pct)}%)</dt><dd className="font-semibold tabular-nums">{money(advance)}</dd></div>}
              {hasFinance && <>
                <div className="flex justify-between border-t border-line pt-2"><dt className="text-muted">Pagado</dt><dd className="tabular-nums">{money(paid)}</dd></div>
                <div className={cx("flex justify-between font-semibold", balance > 0.004 ? "text-warn" : "text-ok")}><dt>{balance > 0.004 ? "Saldo pendiente" : balance < -0.004 ? "A favor del cliente" : "Pagado por completo"}</dt><dd className="tabular-nums">{money(Math.abs(balance) > 0.004 ? Math.abs(balance) : 0)}</dd></div>
              </>}
            </dl>
            {hasFinance && !readOnly && s.status !== "canceled" && (
              <Button variant="secondary" className="mt-4 w-full" icon={<Wallet className="size-4" />} onClick={() => setDialog("pay")}>Registrar pago</Button>
            )}
            {hasFinance && mine.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-line pt-3 text-xs text-muted">
                {mine.map((p) => <li key={p.id} className="flex justify-between"><span>{formatDate(`${p.paid_at}T12:00:00Z`, { timeZone: "UTC" })}</span><span className={cx("tabular-nums", Number(p.amount) < 0 && "text-warn")}>{p.kind === "refund" ? `${PAYMENT_KIND.refund} ` : ""}{formatMoney(Number(p.amount), p.currency_code, region.locale)}</span></li>)}
              </ul>
            )}
          </Card>
          {hasFinance && (s.subtotal > 0) && (
            <Card className="p-5">
              <h3 className="mb-3 font-semibold">Ganancia real</h3>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Venta sin IVA</dt><dd className="tabular-nums">{money(net + returnedNet)}</dd></div>
                {returnedNet > 0 && <div className="flex justify-between"><dt className="text-muted">Devoluciones</dt><dd className="tabular-nums text-warn">−{money(returnedNet)}</dd></div>}
                <div className="flex justify-between"><dt className="text-muted">Costo de las prendas y servicios</dt><dd className="tabular-nums">−{money(Number(s.cost_total) - costRecovered)}</dd></div>
                {adjCost > 0 && <div className="flex justify-between"><dt className="text-muted">Ajustes de sastrería</dt><dd className="tabular-nums">−{money(adjCost)}</dd></div>}
                <div className={cx("flex justify-between border-t border-line pt-2 font-semibold", net - cost < 0 ? "text-danger" : "text-ok")}><dt>Ganancia</dt>
                  <dd className="tabular-nums">{money(net - cost)}{net > 0 ? ` · ${Math.round(((net - cost) / net) * 100)}%` : ""}</dd></div>
              </dl>
              <p className="mt-2 text-xs text-muted">El IVA no es ganancia: se le entrega a la DGI.</p>
            </Card>
          )}
          <Card>
            <CardHeader title="Precios" />
            <fieldset disabled={!editable} className="grid grid-cols-2 gap-3 p-4">
              <Field label="Descuento">{(i) => <Input id={i} type="number" min={0} step="0.01" value={f.discount_amount ?? 0} onChange={(e) => set("discount_amount", e.target.value)} onBlur={() => void saveHeader()} />}</Field>
              <Field label="IVA %">{(i) => <Input id={i} type="number" min={0} max={100} step="0.01" value={f.tax_rate ?? 0} onChange={(e) => set("tax_rate", e.target.value)} onBlur={() => void saveHeader()} />}</Field>
              <Field label="Anticipo %">{(i) => <Input id={i} type="number" min={0} max={100} value={f.advance_pct ?? 0} onChange={(e) => set("advance_pct", e.target.value)} onBlur={() => void saveHeader()} />}</Field>
              <Field label="Moneda">{(i) => <Select id={i} value={f.currency_code ?? "NIO"} disabled={!editable || (items.data ?? []).length > 0} onChange={(e) => { set("currency_code", e.target.value); void save({ currency_code: e.target.value }); }}><option value="NIO">Córdobas (C$)</option><option value="USD">Dólares (US$)</option></Select>}</Field>
            </fieldset>
          </Card>
          {!readOnly && (
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
              {s.status === "reserved" && <button className="inline-flex items-center gap-1 text-muted hover:text-ink" onClick={() => void setStatus("draft", "¿Volver a borrador? Las prendas dejarán de estar apartadas.")}><Undo2 className="size-3.5" />Volver a borrador</button>}
              {s.status === "delivered" && !returns.length && <button className="inline-flex items-center gap-1 text-muted hover:text-ink" onClick={() => void setStatus("reserved", "¿Deshacer la entrega? Las prendas vuelven a tus existencias (quedan apartadas). Úsalo solo si se registró por error.")}><Undo2 className="size-3.5" />Deshacer entrega</button>}
              {(s.status === "draft" || s.status === "reserved") && <button className="inline-flex items-center gap-1 text-muted hover:text-danger" onClick={() => void setStatus("canceled", "¿Cancelar la venta? Se liberan las prendas apartadas.")}><Ban className="size-3.5" />Cancelar</button>}
              {s.status === "canceled" && <button className="inline-flex items-center gap-1 text-muted hover:text-ink" onClick={() => void setStatus("draft")}><Undo2 className="size-3.5" />Reabrir como borrador</button>}
              {(s.status === "draft" || s.status === "canceled") && <button className="inline-flex items-center gap-1 text-muted hover:text-danger" onClick={() => void remove()}><Trash2 className="size-3.5" />Eliminar</button>}
            </div>
          )}
        </div>
      </div>

      {dialog === "deliver" && <DeliverDialog sale={s} onClose={() => setDialog(null)} onDone={async (who) => {
        setDialog(null);
        if (await save({ status: "delivered", received_by: who || null })) setMsg({ tone: "ok", text: "Entrega registrada: las prendas salieron de tus existencias." });
      }} />}
      {dialog === "return" && <ReturnDialog sale={s} items={items.data ?? []} lines={allReturnItems ?? []} paid={paid} onClose={() => setDialog(null)}
        onDone={() => { setDialog(null); setMsg({ tone: "ok", text: "Devolución registrada." }); }} />}
      {dialog === "pay" && <PaymentDialog defaults={{ customer_id: s.customer_id, event_id: s.event_id, garment_sale_id: s.id, currency_code: s.currency_code,
        amount: Math.max(0, Math.round((paid > 0 ? balance : advance || balance) * 100) / 100) || undefined, kind: paid > 0 ? "final" : "deposit" }}
        onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void qc.invalidateQueries({ queryKey: ["payments", ws.id] }); setMsg({ tone: "ok", text: "Pago registrado." }); }} />}
    </div>
  );
}

function DeliverDialog({ sale: s, onClose, onDone }: { sale: GarmentSale; onClose: () => void; onDone: (who: string) => void }) {
  const [who, setWho] = useState("");
  return (
    <Dialog open onClose={onClose} title="Registrar entrega"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button variant="accent" icon={<Truck className="size-4" />} onClick={() => onDone(who.trim())}>Entregar</Button></>}>
      <p className="text-sm text-muted">Las prendas de {docNumber(SALE_PREFIX, s.number)} saldrán de tus existencias.{s.status === "draft" ? " Se verifica que todavía haya unidades libres." : ""}</p>
      <div className="mt-4"><Field label="Quién recibe" optional>{(id) => <Input id={id} value={who} onChange={(e) => setWho(e.target.value)} placeholder="Nombre de quien retira" autoFocus />}</Field></div>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Prendas de la venta
function ItemsCard({ sale: s, items, editable, money, showCost, onError }: {
  sale: GarmentSale; items: GarmentSaleItem[]; editable: boolean; money: (n: number) => string; showCost: boolean; onError: (t: string) => void;
}) {
  const { ws, region } = useWorkspace();
  const invalidate = useInvalidateSales();
  const { data: products } = useSaleProducts(ws.id);
  const { data: stock } = useSaleStock(ws.id);
  const [add, setAdd] = useState({ product_id: "", quantity: "1" });
  const [service, setService] = useState({ description: "", price: "", cost: "" });
  const [busy, setBusy] = useState(false);
  const prod = (pid: string | null) => products?.find((x) => x.id === pid);
  // Libres para esta venta: lo libre en tienda + lo que esta misma venta ya tiene apartado
  const usedHere = (pid: string, except?: string) => items.filter((i) => i.product_id === pid && i.id !== except).reduce((t, i) => t + i.quantity, 0);
  const freeFor = (pid: string) => {
    const st = stock?.find((x) => x.product_id === pid);
    if (!st) return undefined;
    return st.available + (s.status === "reserved" ? usedHere(pid) : 0);
  };
  const sel = add.product_id ? prod(add.product_id) : null;
  const selFree = sel ? (freeFor(sel.id) ?? 0) - usedHere(sel.id) : null;
  const shortage = s.status === "draft" ? items.filter((i) => i.product_id).filter((i) => { const f = freeFor(i.product_id!); return f !== undefined && usedHere(i.product_id!) > f; }) : [];
  const nextSort = () => (items.reduce((m, i) => Math.max(m, i.sort), 0) || 0) + 1;

  async function addProduct(e: FormEvent) {
    e.preventDefault();
    const qty = Number(add.quantity);
    if (!sel || !Number.isInteger(qty) || qty < 1) return;
    setBusy(true);
    const existing = items.find((i) => i.product_id === sel.id);
    const resp = existing
      ? await supabase.from("garment_sale_items").update({ quantity: existing.quantity + qty }).eq("id", existing.id)
      : await supabase.from("garment_sale_items").insert({ workspace_id: ws.id, sale_id: s.id, product_id: sel.id, description: productLabel(sel).slice(0, 300), quantity: qty, unit_price: Number(sel.price), sort: nextSort() });
    setBusy(false);
    if (resp.error) onError(resp.error.message);
    else setAdd({ product_id: "", quantity: "1" });
    await invalidate();
  }
  async function addService(e: FormEvent) {
    e.preventDefault();
    if (!service.description.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("garment_sale_items").insert({ workspace_id: ws.id, sale_id: s.id, product_id: null, description: service.description.trim(), quantity: 1,
      unit_price: Number(service.price) || 0, unit_cost: Number(service.cost) || 0, sort: nextSort() });
    setBusy(false);
    if (error) onError(error.message);
    else setService({ description: "", price: "", cost: "" });
    await invalidate();
  }
  async function update(it: GarmentSaleItem, patch: Partial<GarmentSaleItem>) {
    const { error } = await supabase.from("garment_sale_items").update(patch).eq("id", it.id);
    if (error) onError(error.message);
    await invalidate();
  }
  async function remove(it: GarmentSaleItem) {
    const { error } = await supabase.from("garment_sale_items").delete().eq("id", it.id);
    if (error) onError(error.message);
    await invalidate();
  }

  return (
    <Card>
      <CardHeader title="Prendas y servicios" description={s.status === "draft" ? "En borrador no se aparta nada: las existencias se confirman al apartar o entregar." : s.status === "reserved" ? "Estas prendas están apartadas para este cliente." : undefined} />
      {shortage.length > 0 && <div className="px-4 pt-4"><Alert tone="warn" title="No alcanza en tienda">{shortage.map((i) => `${i.description}: pides ${usedHere(i.product_id!)}, hay ${Math.max(0, freeFor(i.product_id!) ?? 0)} libres`).join(" · ")}.</Alert></div>}
      {!items.length ? <p className="px-5 py-6 text-sm text-muted">Sin prendas todavía.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted">
              <tr><th className="px-4 py-2 font-medium">Prenda</th><th className="px-2 py-2 text-right font-medium">Cant.</th><th className="px-2 py-2 text-right font-medium">Precio</th>
                {showCost && <th className="px-2 py-2 text-right font-medium">Costo</th>}<th className="px-2 py-2 text-right font-medium">Total</th><th className="w-10" /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((it) => {
                const p = prod(it.product_id);
                const f = it.product_id ? freeFor(it.product_id) : undefined;
                const live = s.status === "draft" || s.status === "reserved";
                const over = live && f !== undefined && it.product_id ? usedHere(it.product_id) > f : false;
                return (
                  <tr key={it.id} className="align-top">
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{it.description}</div>
                      <div className={cx("text-xs", over ? "font-semibold text-danger" : "text-muted")}>
                        {it.product_id ? (!live ? (p?.category ?? "Prenda de la tienda") : f === undefined ? "Calculando…" : `${Math.max(0, f)} libres en tienda`) : "Servicio (no usa existencias)"}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      {editable && it.product_id ? <Input type="number" min={1} step={1} defaultValue={it.quantity} key={`q${it.quantity}`} className="ml-auto h-8 w-20 text-right" aria-label={`Cantidad de ${it.description}`}
                        onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n !== it.quantity) void update(it, { quantity: n }); }} /> : <span className="tabular-nums">{it.quantity}</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      {editable ? <Input type="number" min={0} step="0.01" defaultValue={it.unit_price} key={`p${it.unit_price}`} className="ml-auto h-8 w-24 text-right" aria-label={`Precio de ${it.description}`}
                        onBlur={(e) => { const n = Number(e.target.value); if (n >= 0 && n !== Number(it.unit_price)) void update(it, { unit_price: n }); }} /> : <span className="tabular-nums">{money(Number(it.unit_price))}</span>}
                    </td>
                    {showCost && <td className="px-2 py-2.5 text-right">
                      {editable && !it.product_id ? <Input type="number" min={0} step="0.01" defaultValue={it.unit_cost} key={`c${it.unit_cost}`} className="ml-auto h-8 w-24 text-right" aria-label={`Costo de ${it.description}`}
                        onBlur={(e) => { const n = Number(e.target.value); if (n >= 0 && n !== Number(it.unit_cost)) void update(it, { unit_cost: n }); }} /> : <span className="tabular-nums text-muted">{money(Number(it.unit_cost))}</span>}
                    </td>}
                    <td className="px-2 py-2.5 text-right font-semibold tabular-nums">{money(Number(it.line_total))}</td>
                    <td className="px-2 py-2.5">{editable && <button onClick={() => void remove(it)} className="rounded-lg p-1.5 text-muted hover:text-danger" aria-label={`Quitar ${it.description}`}><Trash2 className="size-4" /></button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editable && (
        <div className="space-y-3 border-t border-line bg-paper/50 p-4">
          <form onSubmit={addProduct} className="grid gap-2 sm:grid-cols-[1fr_90px_auto]">
            <Select value={add.product_id} onChange={(e) => setAdd((x) => ({ ...x, product_id: e.target.value }))} aria-label="Prenda a la venta">
              <option value="">Agregar prenda de la tienda…</option>
              {(products ?? []).map((x) => {
                const fr = freeFor(x.id);
                return <option key={x.id} value={x.id} disabled={fr !== undefined && fr - usedHere(x.id) <= 0}>{productLabel(x)}{fr !== undefined ? ` — ${Math.max(0, fr - usedHere(x.id))} libres` : ""} · {formatMoney(Number(x.price), x.currency_code, region.locale)}</option>;
              })}
            </Select>
            <Input type="number" min={1} step={1} value={add.quantity} onChange={(e) => setAdd((x) => ({ ...x, quantity: e.target.value }))} aria-label="Cantidad" className="text-right" />
            <Button type="submit" variant="secondary" icon={<Plus className="size-4" />} loading={busy} disabled={!sel}>Agregar</Button>
            {sel && selFree !== null && Number(add.quantity) > selFree && <p className="text-xs font-medium text-danger sm:col-span-3"><AlertTriangle className="mr-1 inline size-3.5" />Solo hay {Math.max(0, selFree)} libres en tienda.</p>}
            {sel && sel.currency_code !== s.currency_code && <p className="text-xs text-warn sm:col-span-3">El precio de esta prenda está en {sel.currency_code}; la venta es en {s.currency_code}. Ajusta el precio y el costo no se tomará de la prenda.</p>}
          </form>
          <form onSubmit={addService} className={cx("grid gap-2", showCost ? "sm:grid-cols-[1fr_110px_110px_auto]" : "sm:grid-cols-[1fr_120px_auto]")}>
            <Input value={service.description} onChange={(e) => setService((x) => ({ ...x, description: e.target.value }))} placeholder="Servicio: bordado, ajuste, envío…" aria-label="Servicio" />
            <Input type="number" min={0} step="0.01" value={service.price} onChange={(e) => setService((x) => ({ ...x, price: e.target.value }))} placeholder="Precio" aria-label="Precio del servicio" className="text-right" />
            {showCost && <Input type="number" min={0} step="0.01" value={service.cost} onChange={(e) => setService((x) => ({ ...x, cost: e.target.value }))} placeholder="Costo" aria-label="Costo del servicio" className="text-right" />}
            <Button type="submit" variant="ghost" icon={<Plus className="size-4" />} disabled={!service.description.trim()}>Servicio</Button>
          </form>
          {!products?.length && <p className="text-xs text-muted">No tienes prendas a la venta. Agrégalas en la pestaña "Prendas a la venta".</p>}
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ Devoluciones
function ReturnsCard({ returns, lines, items, money }: { returns: SaleReturn[]; lines: SaleReturnItem[]; items: GarmentSaleItem[]; money: (n: number) => string }) {
  return (
    <Card>
      <CardHeader title="Devoluciones" description="Lo que el cliente regresó. Lo que vuelve en buen estado regresa a tus existencias." />
      <ul className="divide-y divide-line border-t border-line">{returns.map((r) => (
        <li key={r.id} className="px-5 py-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold">{formatDate(`${r.returned_on}T12:00:00Z`, { timeZone: "UTC" })} · {r.reason}</span>
            <span className="tabular-nums text-muted">{Number(r.refund_amount) > 0 ? `Reembolso ${money(Number(r.refund_amount))}` : "Sin reembolso"}</span>
          </div>
          <ul className="mt-1 text-xs text-muted">{lines.filter((l) => l.return_id === r.id).map((l) => {
            const it = items.find((i) => i.id === l.sale_item_id);
            return <li key={l.id}>{l.quantity} × {it?.description ?? "Prenda"} · {it?.product_id ? (l.restock ? "volvió a la tienda" : "no vuelve a la venta (dañada)") : "servicio"}</li>;
          })}</ul>
        </li>))}
      </ul>
    </Card>
  );
}

const REFUND_METHODS: Record<string, string> = { efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta", deposito: "Depósito", billetera: "Billetera electrónica", otro: "Otro" };

function ReturnDialog({ sale: s, items, lines, paid, onClose, onDone }: {
  sale: GarmentSale; items: GarmentSaleItem[]; lines: SaleReturnItem[]; paid: number; onClose: () => void; onDone: () => void;
}) {
  const { region } = useWorkspace();
  const invalidate = useInvalidateSales();
  const left = (it: GarmentSaleItem) => it.quantity - lines.filter((l) => l.sale_item_id === it.id).reduce((t, l) => t + l.quantity, 0);
  const avail = items.filter((it) => left(it) > 0);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState("");
  const [method, setMethod] = useState("efectivo");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const money = (n: number) => formatMoney(n, s.currency_code, region.locale);
  const ratio = Number(s.subtotal) > 0 ? (Number(s.subtotal) - Math.min(Number(s.discount_amount), Number(s.subtotal))) / Number(s.subtotal) : 0;
  const listValue = avail.reduce((t, it) => t + (Number(qty[it.id]) || 0) * Number(it.unit_price), 0);
  const netValue = Math.round(listValue * ratio * 100) / 100;
  const value = Math.round(netValue * (1 + Number(s.tax_rate) / 100) * 100) / 100;
  const maxRefund = Math.max(0, Math.min(value, paid));
  useEffect(() => { if (!touched) setRefund(maxRefund ? String(maxRefund) : ""); }, [maxRefund, touched]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const sel = avail.filter((it) => Number(qty[it.id]) > 0).map((it) => ({ item: it.id, qty: Number(qty[it.id]), restock: it.product_id ? restock[it.id] ?? true : false }));
    if (!sel.length) return setError("Indica cuántas devuelve de al menos una prenda.");
    if (sel.some((x) => !Number.isInteger(x.qty) || x.qty > left(avail.find((i) => i.id === x.item)!))) return setError("Revisa las cantidades: no pueden ser más de las vendidas.");
    if (reason.trim().length < 2) return setError("Escribe el motivo.");
    const r = Number(refund) || 0;
    if (r > maxRefund + 0.004) return setError(`El reembolso puede ser como máximo ${money(maxRefund)}.`);
    setBusy(true); setError(null);
    const { error: er } = await supabase.rpc("register_sale_return", { p_sale: s.id, p_items: sel, p_reason: reason.trim(), p_refund: r, p_method: method });
    setBusy(false);
    if (er) return setError(er.message);
    await invalidate(); onDone();
  }
  return (
    <Dialog open onClose={onClose} title="Registrar devolución" wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="return-form" variant="accent" loading={busy} icon={<RotateCcw className="size-4" />}>Registrar</Button></>}>
      <form id="return-form" onSubmit={submit} className="space-y-4">
        {!avail.length ? <Alert tone="info">Todo lo de esta venta ya fue devuelto.</Alert> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="border-b border-line text-left text-xs text-muted"><tr><th className="py-2 font-medium">Prenda</th><th className="px-2 py-2 text-right font-medium">Devuelve</th><th className="py-2 pl-3 font-medium">Estado</th></tr></thead>
              <tbody className="divide-y divide-line">{avail.map((it) => (
                <tr key={it.id}>
                  <td className="py-2"><div className="font-medium">{it.description}</div><div className="text-xs text-muted">Vendidas {it.quantity}{left(it) < it.quantity ? ` · ya devueltas ${it.quantity - left(it)}` : ""} · {money(Number(it.unit_price))} c/u</div></td>
                  <td className="px-2 py-2 text-right"><Input type="number" min={0} max={left(it)} step={1} value={qty[it.id] ?? ""} placeholder="0" aria-label={`Cantidad devuelta de ${it.description}`}
                    onChange={(e) => setQty({ ...qty, [it.id]: e.target.value })} className="ml-auto h-8 w-20 text-right" /></td>
                  <td className="py-2 pl-3">{it.product_id ? <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={restock[it.id] ?? true} onChange={(e) => setRestock({ ...restock, [it.id]: e.target.checked })} />Buen estado: vuelve a la tienda</label>
                    : <span className="text-xs text-muted">Servicio</span>}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        )}
        <Field label="Motivo">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. no le quedó la talla, defecto de fábrica…" />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Reembolso al cliente" hint={value > 0 ? `Valor de lo devuelto: ${money(value)} (IVA incluido). Ha pagado ${money(paid)}.` : "Puede ser 0 si se cambia por otra prenda."}>{(id, d) =>
            <Input id={id} aria-describedby={d} type="number" min={0} step="0.01" value={refund} onChange={(e) => { setTouched(true); setRefund(e.target.value); }} />}</Field>
          <Field label="Cómo se le devuelve">{(id) => <Select id={id} value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(REFUND_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        </div>
        <p className="text-xs text-muted">La devolución resta de tus ventas en la fecha de hoy. Lo que vuelve a la tienda se suma a tus existencias y recuperas su costo. Esta acción no se puede deshacer.</p>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}
