import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Pencil, Plus, Ruler, Scissors, Shirt, Trash2, MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { fromLocalInput, toLocalInput } from "@/lib/events";
import { formatMoney, plural } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { docNumber, useCustomers, waNumber } from "@/lib/pro";
import { useRentalItems, useRentals } from "@/lib/rental";
import { SALE_PREFIX, useGarmentSaleItems, useGarmentSales } from "@/lib/garmentSales";
import {
  ADJ_STATUS, ADJ_SUGGESTIONS, FITTING_KIND, FITTING_STATUS, PROFILES, useAdjustments, useFittings, useInvalidateAttire, useMeasurements,
  type Adjustment, type Fitting, type Measurement, type Profile,
} from "@/lib/attire";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { CustomerSelect } from "@/components/QuickCreate";
import { Alert, Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";

export default function FittingsPage() {
  const { itemId } = useParams();
  return itemId ? <FittingDetail id={itemId} /> : <FittingList />;
}

function useFmt() {
  const { region } = useWorkspace();
  return (iso: string, o: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) =>
    new Intl.DateTimeFormat(region.locale, { timeZone: region.timezone, ...o }).format(new Date(iso));
}

function FittingList() {
  const { ws, region, readOnly } = useWorkspace();
  const { data: fittings, isLoading } = useFittings(ws.id);
  const { data: adjustments } = useAdjustments(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const [params, setParams] = useSearchParams();
  const fromRental = params.get("reserva");
  const fromSale = params.get("venta");
  const [tab, setTab] = useState<"proximas" | "ajustes" | "medidas" | "pasadas">(params.get("tab") === "ajustes" ? "ajustes" : "proximas");
  const [creating, setCreating] = useState(!!fromRental || !!fromSale);
  const fmt = useFmt();
  const now = Date.now();
  const cname = (id: string) => customers?.find((c) => c.id === id)?.name ?? "";
  const pending = (adjustments ?? []).filter((a) => a.status !== "done");
  const list = (fittings ?? []).filter((f) => (tab === "proximas" ? f.status === "scheduled" && new Date(f.ends_at).getTime() >= now - 36e5 * 12 : tab === "pasadas" && !(f.status === "scheduled" && new Date(f.ends_at).getTime() >= now - 36e5 * 12)));
  if (tab === "pasadas") list.reverse();
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: region.timezone }).format(new Date(iso));
  const days = [...new Set(list.map((f) => day(f.starts_at)))];
  return (
    <div className="animate-rise">
      <PageHeader title="Pruebas y ajustes" description="Citas de prueba, medidas de cada persona y los ajustes de sastrería con su costo. Todo ligado a la reservación o a la venta de la prenda."
        actions={!readOnly && <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Agendar prueba</Button>} />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {([["proximas", "Próximas"], ["ajustes", `Ajustes pendientes${pending.length ? ` (${pending.length})` : ""}`], ["medidas", "Medidas"], ["pasadas", "Pasadas"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", tab === k ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-muted hover:text-ink")}>{l}</button>))}
      </div>
      {tab === "ajustes" ? <PendingAdjustments list={pending} cname={cname} /> : tab === "medidas" ? <MeasurementsTab /> : isLoading ? <Spinner /> : !list.length ? (
        <Card><EmptyState icon={<Shirt className="size-6" />} title={tab === "proximas" ? "No hay pruebas agendadas" : "Sin pruebas pasadas"}
          action={tab === "proximas" && !readOnly && <Button variant="accent" onClick={() => setCreating(true)}>Agendar prueba</Button>}>
          {tab === "proximas" && "Agenda la primera prueba al apartar la prenda, toma las medidas y anota los ajustes para el sastre."}
        </EmptyState></Card>
      ) : (
        <div className="space-y-5">{days.map((d) => (
          <section key={d}>
            <h2 className="mb-2 text-sm font-semibold text-muted first-letter:uppercase">{new Intl.DateTimeFormat(region.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}</h2>
            <Card><ul className="divide-y divide-line">{list.filter((f) => day(f.starts_at) === d).map((f) => {
              const adj = (adjustments ?? []).filter((a) => (f.rental_id ? a.rental_id === f.rental_id : f.garment_sale_id ? a.garment_sale_id === f.garment_sale_id : a.fitting_id === f.id) && a.status !== "done").length;
              return (
                <li key={f.id}><Link to={workspacePath(ws.kind, ws.id, `m/fittings/${f.id}`)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:px-5">
                  <span className="w-20 text-sm tabular-nums text-muted">{fmt(f.starts_at, { hour: "numeric", minute: "2-digit" })}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{cname(f.customer_id)}</span><span className="block text-xs text-muted">{FITTING_KIND[f.kind]}</span></span>
                  {adj > 0 && <Badge tone="warn">{plural(adj, "ajuste pendiente", "ajustes pendientes")}</Badge>}
                  <Badge tone={FITTING_STATUS[f.status].tone}>{FITTING_STATUS[f.status].label}</Badge>
                </Link></li>);
            })}</ul></Card>
          </section>))}
        </div>
      )}
      {creating && <FittingDialog fitting={null} rentalId={fromRental} saleId={fromSale} onClose={() => { setCreating(false); if (fromRental || fromSale) setParams({}, { replace: true }); }} />}
    </div>
  );
}

function FittingDialog({ fitting, rentalId, saleId, onClose }: { fitting: Fitting | null; rentalId?: string | null; saleId?: string | null; onClose: () => void }) {
  const { ws, region, modules } = useWorkspace();
  const hasSales = modules.some((m) => m.module_key === "garment_sales");
  const navigate = useNavigate();
  const invalidate = useInvalidateAttire();
  const { data: rentals } = useRentals(ws.id, { statuses: ["draft", "reserved", "out"] });
  const { data: sales } = useGarmentSales(ws.id, hasSales);
  const preRental = rentals?.find((r) => r.id === rentalId);
  const preSale = sales?.find((s) => s.id === saleId);
  const mins = fitting ? Math.round((new Date(fitting.ends_at).getTime() - new Date(fitting.starts_at).getTime()) / 60000) : 30;
  // Vínculo: "r:<id>" = reservación de alquiler, "v:<id>" = venta de prendas
  const initLink = fitting?.rental_id ? `r:${fitting.rental_id}` : fitting?.garment_sale_id ? `v:${fitting.garment_sale_id}` : rentalId ? `r:${rentalId}` : saleId ? `v:${saleId}` : "";
  const [f, setF] = useState({ customer_id: fitting?.customer_id ?? "", link: initLink, kind: fitting?.kind ?? "first",
    when: fitting ? toLocalInput(fitting.starts_at, region.timezone) : "", minutes: String(mins), notes: fitting?.notes ?? "" });
  const customerId = f.customer_id || preRental?.customer_id || preSale?.customer_id || "";
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = (rentals ?? []).filter((r) => r.customer_id === customerId);
  const mySales = (sales ?? []).filter((s) => s.customer_id === customerId && (s.status === "draft" || s.status === "reserved" || s.id === fitting?.garment_sale_id));
  const linkRental = f.link.startsWith("r:") && mine.some((r) => `r:${r.id}` === f.link) ? f.link.slice(2) : null;
  const linkSale = f.link.startsWith("v:") && mySales.some((s) => `v:${s.id}` === f.link) ? f.link.slice(2) : null;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!customerId) return setError("Elige el cliente.");
    const starts = f.when ? fromLocalInput(f.when, region.timezone) : null;
    if (!starts) return setError("Elige fecha y hora.");
    const ends = new Date(new Date(starts).getTime() + Number(f.minutes) * 60000).toISOString();
    setBusy(true); setError(null);
    const row = { customer_id: customerId, rental_id: linkRental, garment_sale_id: linkSale, kind: f.kind, starts_at: starts, ends_at: ends, notes: f.notes.trim() || null };
    const res = fitting ? await supabase.from("fittings").update(row).eq("id", fitting.id).select("id").single() : await supabase.from("fittings").insert({ ...row, workspace_id: ws.id }).select("id").single();
    setBusy(false);
    if (res.error) return setError(res.error.message);
    await invalidate(); onClose();
    if (!fitting) navigate(workspacePath(ws.kind, ws.id, `m/fittings/${(res.data as { id: string }).id}`));
  }
  return (
    <Dialog open onClose={onClose} title={fitting ? "Editar prueba" : "Agendar prueba"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="fitting-form" variant="accent" loading={busy}>Guardar</Button></>}>
      <form id="fitting-form" onSubmit={submit} className="space-y-3">
        <Field label="Cliente">{(id) => <CustomerSelect id={id} value={customerId} onChange={(v) => setF({ ...f, customer_id: v, link: "" })} />}</Field>
        <Field label={hasSales ? "Alquiler o venta" : "Reservación"} optional hint="Liga la prueba a la prenda apartada.">{(id, d) => <Select id={id} aria-describedby={d} value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} disabled={!customerId}>
          <option value="">{mine.length || mySales.length ? "Sin vincular" : "Este cliente no tiene reservaciones ni ventas activas"}</option>
          {mine.length > 0 && <optgroup label="Alquiler">{mine.map((r) => <option key={r.id} value={`r:${r.id}`}>{docNumber("RES", r.number)} · {r.title}</option>)}</optgroup>}
          {mySales.length > 0 && <optgroup label="Venta">{mySales.map((s) => <option key={s.id} value={`v:${s.id}`}>{docNumber(SALE_PREFIX, s.number)} · {s.title}</option>)}</optgroup>}</Select>}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo">{(id) => <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Fitting["kind"] })}>{Object.entries(FITTING_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
          <Field label="Duración">{(id) => <Select id={id} value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })}>{[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`}</option>)}</Select>}</Field>
        </div>
        <Field label="Fecha y hora">{(id) => <Input id={id} type="datetime-local" value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} />}</Field>
        <Field label="Notas" optional>{(id) => <Textarea id={id} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-14" placeholder="Que traiga los zapatos que usará, viene con el padrino…" />}</Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}

function FittingDetail({ id }: { id: string }) {
  const { ws, readOnly } = useWorkspace();
  const navigate = useNavigate();
  const invalidate = useInvalidateAttire();
  const { data: fittings, isLoading } = useFittings(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const { data: rentals } = useRentals(ws.id);
  const { data: sales } = useGarmentSales(ws.id);
  const [editing, setEditing] = useState(false);
  const fmt = useFmt();
  const f = fittings?.find((x) => x.id === id);
  if (isLoading) return <Spinner />;
  if (!f) return <EmptyState title="Prueba no encontrada"><Link to={workspacePath(ws.kind, ws.id, "m/fittings")} className="underline">Volver</Link></EmptyState>;
  const fit = f;
  const customer = customers?.find((c) => c.id === fit.customer_id);
  const rental = rentals?.find((r) => r.id === fit.rental_id);
  const sale = sales?.find((x) => x.id === fit.garment_sale_id);
  const msg = `Hola ${customer?.name.split(" ")[0] ?? ""}, te recordamos tu ${FITTING_KIND[fit.kind].toLowerCase()} el ${fmt(fit.starts_at, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}. ¡Te esperamos!`;
  async function setStatus(status: string) { await supabase.from("fittings").update({ status }).eq("id", fit.id); await invalidate(); }
  async function remove() {
    if (!confirm("¿Eliminar esta prueba? Los ajustes anotados se conservan.")) return;
    await supabase.from("fittings").delete().eq("id", fit.id); await invalidate(); navigate(workspacePath(ws.kind, ws.id, "m/fittings"));
  }
  return (
    <div className="animate-rise">
      <Link to={workspacePath(ws.kind, ws.id, "m/fittings")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />Pruebas y ajustes</Link>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">{FITTING_KIND[fit.kind]}</div>
          <h1 className="font-display text-3xl font-semibold leading-tight">{customer?.name}</h1>
          <p className="mt-1 text-sm text-muted first-letter:uppercase">{fmt(fit.starts_at, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}
            {rental && <> · <Link to={workspacePath(ws.kind, ws.id, `m/reservations/${rental.id}`)} className="underline">{docNumber("RES", rental.number)} {rental.title}</Link></>}
            {sale && <> · <Link to={workspacePath(ws.kind, ws.id, `m/garment_sales/${sale.id}`)} className="underline">{docNumber(SALE_PREFIX, sale.number)} {sale.title}</Link></>}</p>
          {fit.notes && <p className="mt-2 text-sm">{fit.notes}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={fit.status} onChange={(e) => void setStatus(e.target.value)} disabled={readOnly} className="h-10 w-36" aria-label="Estado de la prueba">
            {Object.entries(FITTING_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          {customer?.phone && <a href={`https://wa.me/${waNumber(customer.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><Button variant="secondary" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>Recordatorio</Button></a>}
          {!readOnly && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Editar</Button>}
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <CustomerMeasurements customerId={fit.customer_id} />
        <AdjustmentsCard customerId={fit.customer_id} rentalId={fit.rental_id} saleId={fit.garment_sale_id} fittingId={fit.id} />
      </div>
      {!readOnly && <div className="mt-8 border-t border-line pt-4"><Button variant="ghost" className="text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar prueba</Button></div>}
      {editing && <FittingDialog fitting={fit} onClose={() => setEditing(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------ Medidas
function CustomerMeasurements({ customerId }: { customerId: string }) {
  const { ws, readOnly } = useWorkspace();
  const { data } = useMeasurements(ws.id);
  const [editing, setEditing] = useState<Measurement | "new" | null>(null);
  const list = (data ?? []).filter((m) => m.customer_id === customerId);
  return (
    <Card>
      <CardHeader title="Medidas" description="Una ficha por persona (novio, padrinos, damas…), en centímetros."
        action={!readOnly && <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Tomar medidas</Button>} />
      {!list.length ? <p className="border-t border-line px-5 py-4 text-sm text-muted">Aún no hay medidas de este cliente.</p> : (
        <ul className="divide-y divide-line border-t border-line">{list.map((m) => <MeasurementRow key={m.id} m={m} onEdit={() => setEditing(m)} />)}</ul>)}
      {editing && <MeasurementDialog customerId={customerId} m={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function MeasurementRow({ m, onEdit, showCustomer }: { m: Measurement; onEdit: () => void; showCustomer?: string }) {
  const { readOnly } = useWorkspace();
  const fields = PROFILES[m.profile].fields.filter(([k]) => m.measures[k] != null);
  return (
    <li className="px-5 py-3 text-sm">
      <div className="flex items-start gap-2">
        <Ruler className="mt-0.5 size-4 shrink-0 text-muted" />
        <div className="min-w-0 flex-1"><div className="font-semibold">{showCustomer ? `${showCustomer} · ` : ""}{m.person} <span className="font-normal text-muted">· {PROFILES[m.profile].label} · {new Date(`${m.taken_on}T12:00:00Z`).toLocaleDateString("es-NI", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span></div>
          <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-3">{fields.map(([k, l]) => <div key={k} className="flex justify-between gap-2"><dt className="text-muted">{l}</dt><dd className="tabular-nums">{m.measures[k]}{k === "zapato" ? "" : " cm"}</dd></div>)}</dl>
          {m.notes && <p className="mt-1 text-xs text-muted">{m.notes}</p>}</div>
        {!readOnly && <button onClick={onEdit} className="rounded p-1 text-muted hover:text-ink" aria-label={`Editar medidas de ${m.person}`}><Pencil className="size-4" /></button>}
      </div>
    </li>
  );
}

function MeasurementDialog({ customerId, m, onClose }: { customerId: string; m: Measurement | null; onClose: () => void }) {
  const { ws } = useWorkspace();
  const invalidate = useInvalidateAttire();
  const [person, setPerson] = useState(m?.person ?? "");
  const [profile, setProfile] = useState<Profile>(m?.profile ?? "caballero");
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(Object.entries(m?.measures ?? {}).map(([k, v]) => [k, String(v)])));
  const [notes, setNotes] = useState(m?.notes ?? "");
  const [takenOn, setTakenOn] = useState(m?.taken_on ?? new Date().toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!person.trim()) return setError("Escribe para quién son (ej. Novio, Padrino Juan).");
    const measures: Record<string, number> = {};
    for (const [k] of PROFILES[profile].fields) { const v = vals[k]?.replace(",", "."); if (v) { const n = Number(v); if (!(n > 0 && n < 400)) return setError("Revisa las medidas: deben ser números en centímetros."); measures[k] = n; } }
    const row = { person: person.trim(), profile, measures, notes: notes.trim() || null, taken_on: takenOn };
    const { error: er } = m ? await supabase.from("customer_measurements").update(row).eq("id", m.id) : await supabase.from("customer_measurements").insert({ ...row, workspace_id: ws.id, customer_id: customerId });
    if (er) return setError(er.message);
    await invalidate(); onClose();
  }
  async function remove() {
    if (!m || !confirm(`¿Eliminar las medidas de ${m.person}?`)) return;
    await supabase.from("customer_measurements").delete().eq("id", m.id); await invalidate(); onClose();
  }
  return (
    <Dialog open onClose={onClose} title={m ? `Medidas de ${m.person}` : "Tomar medidas"} wide
      footer={<>{m && <Button variant="ghost" className="mr-auto text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="measure-form" variant="accent">Guardar</Button></>}>
      <form id="measure-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Para quién">{(id) => <Input id={id} value={person} onChange={(e) => setPerson(e.target.value)} placeholder="Novio, Padrino Juan…" autoFocus />}</Field>
          <Field label="Ficha">{(id) => <Select id={id} value={profile} onChange={(e) => setProfile(e.target.value as Profile)}>{Object.entries(PROFILES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>}</Field>
          <Field label="Fecha">{(id) => <Input id={id} type="date" value={takenOn} onChange={(e) => setTakenOn(e.target.value)} />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{PROFILES[profile].fields.map(([k, l]) => (
          <Field key={k} label={k === "zapato" ? l : `${l} (cm)`} optional>{(id) => <Input id={id} inputMode="decimal" value={vals[k] ?? ""} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />}</Field>))}</div>
        <Field label="Notas" optional>{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-14" placeholder="Hombro derecho más bajo, prefiere el pantalón sin quiebre…" />}</Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}

function MeasurementsTab() {
  const { ws } = useWorkspace();
  const { data, isLoading } = useMeasurements(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Measurement | null>(null);
  if (isLoading) return <Spinner />;
  const cname = (id: string) => customers?.find((c) => c.id === id)?.name ?? "";
  const list = (data ?? []).filter((m) => !q || `${cname(m.customer_id)} ${m.person}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-3">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por cliente o persona…" aria-label="Buscar medidas" className="max-w-sm" />
      {!list.length ? <Card><EmptyState icon={<Ruler className="size-6" />} title="Sin medidas">Las medidas se toman desde cada prueba y quedan guardadas para el próximo alquiler del cliente.</EmptyState></Card> : (
        <Card><ul className="divide-y divide-line">{list.map((m) => <MeasurementRow key={m.id} m={m} showCustomer={cname(m.customer_id)} onEdit={() => setEditing(m)} />)}</ul></Card>)}
      {editing && <MeasurementDialog customerId={editing.customer_id} m={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

// ------------------------------------------------------------------ Ajustes
/** Ajustes de una reservación, de una venta o de una prueba suelta. Se usa también dentro de la reservación y de la venta. */
export function AdjustmentsCard({ customerId, rentalId, saleId, fittingId }: { customerId: string; rentalId: string | null; saleId?: string | null; fittingId?: string | null }) {
  const { ws, region, readOnly } = useWorkspace();
  const invalidate = useInvalidateAttire();
  const { data: all } = useAdjustments(ws.id);
  const { data: rentals } = useRentals(ws.id);
  const { data: sales } = useGarmentSales(ws.id, !!saleId);
  const items = useRentalItems(rentalId ?? undefined);
  const saleItems = useGarmentSaleItems(saleId ?? undefined);
  const rental = rentals?.find((r) => r.id === rentalId);
  const sale = sales?.find((s) => s.id === saleId);
  const currency = rental?.currency_code ?? sale?.currency_code ?? region.currency_code;
  const list = (all ?? []).filter((a) => (rentalId ? a.rental_id === rentalId : saleId ? a.garment_sale_id === saleId : a.fitting_id === fittingId));
  const garments: { id: string; description: string; resource_id: string | null }[] = saleId
    ? (saleItems.data ?? []).filter((i) => i.product_id).map((i) => ({ id: i.id, description: i.description, resource_id: null }))
    : (items.data ?? []).filter((i) => i.resource_id);
  const [f, setF] = useState({ garment: "", description: "", assignee: "", due_on: "", cost: "" });
  const [error, setError] = useState<string | null>(null);
  const money = (n: number, c = currency) => formatMoney(Number(n), c, region.locale);
  const pending = list.filter((a) => a.status !== "done");
  const byAssignee = [...new Set(pending.map((a) => a.assignee ?? ""))];
  async function add(e: FormEvent) {
    e.preventDefault();
    const g = garments.find((i) => i.id === f.garment);
    const garment = g ? g.description : f.garment.trim();
    if (!garment) return setError("Elige o escribe la prenda.");
    if (!f.description.trim()) return setError("Escribe qué hay que ajustar.");
    setError(null);
    const { error: er } = await supabase.from("fitting_adjustments").insert({ workspace_id: ws.id, customer_id: customerId, rental_id: rentalId, garment_sale_id: rentalId ? null : saleId ?? null, fitting_id: fittingId ?? null,
      resource_id: g?.resource_id ?? null, garment: garment.slice(0, 160), description: f.description.trim(), assignee: f.assignee.trim() || null, due_on: f.due_on || null,
      cost: Number(f.cost) || 0, currency_code: currency });
    if (er) return setError(er.message);
    setF({ ...f, description: "", cost: "" }); await invalidate();
  }
  async function patch(a: Adjustment, p: Partial<Adjustment>) { const { error: er } = await supabase.from("fitting_adjustments").update(p).eq("id", a.id); if (er) setError(er.message); await invalidate(); }
  const tailorMsg = (who: string) => `Hola${who ? ` ${who}` : ""}, estos son los ajustes${rental ? ` de ${rental.title}` : sale ? ` de ${sale.title}` : ""}:\n${pending.filter((a) => (a.assignee ?? "") === who)
    .map((a) => `• ${a.garment}: ${a.description}${a.due_on ? ` (para el ${new Date(`${a.due_on}T12:00:00Z`).toLocaleDateString("es-NI", { day: "numeric", month: "short", timeZone: "UTC" })})` : ""}`).join("\n")}`;
  return (
    <Card>
      <CardHeader title="Ajustes" description={`${pending.length ? plural(pending.length, "pendiente", "pendientes") : "Nada pendiente"} · costo ${money(list.reduce((t, a) => t + Number(a.cost), 0))}${rentalId ? " (se suma al costo de la reservación)" : saleId ? " (se resta de la ganancia de la venta)" : ""}`} />
      <ul className="divide-y divide-line border-t border-line">{list.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
          <Scissors className="size-4 shrink-0 text-muted" />
          <span className="min-w-0 flex-1"><span className={cx("font-medium", a.status === "done" && "text-muted line-through")}>{a.garment}: {a.description}</span>
            <span className="block text-xs text-muted">{[a.assignee, a.due_on && `para el ${new Date(`${a.due_on}T12:00:00Z`).toLocaleDateString("es-NI", { day: "numeric", month: "short", timeZone: "UTC" })}`, Number(a.cost) > 0 && money(a.cost, a.currency_code)].filter(Boolean).join(" · ")}</span></span>
          <Select value={a.status} onChange={(e) => void patch(a, { status: e.target.value as Adjustment["status"] })} disabled={readOnly} className="h-9 w-36 text-sm" aria-label={`Estado de ${a.description}`}>
            {Object.entries(ADJ_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          {!readOnly && <button onClick={async () => { if (confirm("¿Quitar este ajuste?")) { await supabase.from("fitting_adjustments").delete().eq("id", a.id); await invalidate(); } }} className="text-muted hover:text-danger" aria-label={`Quitar ${a.description}`}><Trash2 className="size-4" /></button>}
        </li>))}
        {!list.length && <li className="px-5 py-3 text-sm text-muted">Sin ajustes anotados.</li>}
      </ul>
      {pending.length > 0 && <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">{byAssignee.map((who) => (
        <a key={who || "_"} href={`https://wa.me/?text=${encodeURIComponent(tailorMsg(who))}`} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>Enviar a {who || "sastrería"}</Button></a>))}</div>}
      {!readOnly && <form onSubmit={add} className="space-y-3 border-t border-line p-4">
        <div className="flex flex-wrap gap-1.5">{ADJ_SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => setF({ ...f, description: s })} className="rounded-full border border-line px-2.5 py-0.5 text-xs hover:border-ink">{s}</button>)}</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {garments.length ? <Field label="Prenda">{(id) => <Select id={id} value={f.garment} onChange={(e) => setF({ ...f, garment: e.target.value })}><option value="">Elegir…</option>{garments.map((g) => <option key={g.id} value={g.id}>{g.description}</option>)}</Select>}</Field>
            : <Field label="Prenda">{(id) => <Input id={id} value={f.garment} onChange={(e) => setF({ ...f, garment: e.target.value })} placeholder="Ej. Saco negro talla 40" />}</Field>}
          <Field label="Qué ajustar">{(id) => <Input id={id} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Ej. Acortar mangas 2 cm" />}</Field>
          <Field label="Sastre o modista" optional>{(id) => <Input id={id} value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value })} />}</Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Para el" optional>{(id) => <Input id={id} type="date" value={f.due_on} onChange={(e) => setF({ ...f, due_on: e.target.value })} />}</Field>
            <Field label={`Costo (${currency === "USD" ? "US$" : "C$"})`} optional>{(id) => <Input id={id} type="number" min="0" step="0.01" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} />}</Field>
          </div>
        </div>
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" size="sm" variant="secondary" icon={<Plus className="size-4" />}>Agregar ajuste</Button>
      </form>}
    </Card>
  );
}

function PendingAdjustments({ list, cname }: { list: Adjustment[]; cname: (id: string) => string }) {
  const { ws, region, readOnly } = useWorkspace();
  const invalidate = useInvalidateAttire();
  const { data: rentals } = useRentals(ws.id);
  const { data: sales } = useGarmentSales(ws.id);
  if (!list.length) return <Card><EmptyState icon={<Scissors className="size-6" />} title="No hay ajustes pendientes">Cuando anotes un ajuste en una prueba o reservación, aparecerá aquí hasta que esté listo.</EmptyState></Card>;
  const sorted = [...list].sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: region.timezone }).format(new Date());
  return (
    <Card><ul className="divide-y divide-line">{sorted.map((a) => {
      const r = rentals?.find((x) => x.id === a.rental_id);
      const sv = sales?.find((x) => x.id === a.garment_sale_id);
      const late = a.due_on && a.due_on < today;
      return (
        <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
          <span className="min-w-0 flex-1"><span className="font-medium">{a.garment}: {a.description}</span>
            <span className="block text-xs text-muted">{[cname(a.customer_id), r && `${docNumber("RES", r.number)}`, sv && `${docNumber(SALE_PREFIX, sv.number)}`, a.assignee].filter(Boolean).join(" · ")}
              {r && <> · <Link to={workspacePath(ws.kind, ws.id, `m/reservations/${r.id}`)} className="underline">ver reservación</Link></>}
              {sv && <> · <Link to={workspacePath(ws.kind, ws.id, `m/garment_sales/${sv.id}`)} className="underline">ver venta</Link></>}</span></span>
          {a.due_on && <Badge tone={late ? "danger" : "neutral"}>{late ? "Atrasado · " : ""}{new Date(`${a.due_on}T12:00:00Z`).toLocaleDateString("es-NI", { day: "numeric", month: "short", timeZone: "UTC" })}</Badge>}
          <Select value={a.status} onChange={async (e) => { await supabase.from("fitting_adjustments").update({ status: e.target.value }).eq("id", a.id); await invalidate(); }} disabled={readOnly} className="h-9 w-36 text-sm" aria-label={`Estado de ${a.description}`}>
            {Object.entries(ADJ_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        </li>);
    })}</ul></Card>
  );
}
