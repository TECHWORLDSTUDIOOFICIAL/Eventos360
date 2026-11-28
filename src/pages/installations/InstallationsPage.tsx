import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Hammer, Plus, Trash2, Truck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { fromLocalInput, toLocalInput, useEvents } from "@/lib/events";
import { workspacePath } from "@/lib/modalities";
import { docNumber, useCustomers, useQuotes, type QuoteItem } from "@/lib/pro";
import { useResources } from "@/lib/rental";
import { DESIGN_STATUS, INSTALL_STATUS, installNumber, scheduleWarnings, useInstallVehicles, useInstallations, useInvalidateInstall, useVehicles, type Installation, type Vehicle } from "@/lib/installations";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { CustomerSelect } from "@/components/QuickCreate";
import { Alert, Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";
import InstallationDetail from "./InstallationDetail";

export default function InstallationsPage() {
  const { itemId } = useParams();
  return itemId ? <InstallationDetail id={itemId} /> : <InstallationList />;
}

function InstallationList() {
  const { ws, region, readOnly } = useWorkspace();
  const { data, isLoading } = useInstallations(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const { data: vehicles } = useVehicles(ws.id);
  const { data: iv } = useInstallVehicles(ws.id);
  const [params, setParams] = useSearchParams();
  const fromQuote = params.get("cotizacion");
  const [tab, setTab] = useState<"proximos" | "pasados" | "vehiculos">("proximos");
  const [creating, setCreating] = useState(!!fromQuote);
  const now = Date.now();
  const active = (i: Installation) => i.status !== "dismantled" && i.status !== "canceled" && (new Date(i.ends_at).getTime() >= now || i.status === "installed" || i.status === "installing");
  const list = (data ?? []).filter((i) => (tab === "proximos" ? active(i) : !active(i)));
  if (tab === "pasados") list.reverse();
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: region.timezone }).format(new Date(iso));
  const days = [...new Set(list.map((i) => day(i.starts_at)))];
  const tomorrow = day(new Date(now + 864e5).toISOString()), today = day(new Date(now).toISOString());
  const out = (d: string) => (data ?? []).filter((i) => day(i.starts_at) === d && i.status !== "canceled" && i.status !== "draft");
  const time = (iso: string) => new Intl.DateTimeFormat(region.locale, { hour: "numeric", minute: "2-digit", timeZone: region.timezone }).format(new Date(iso));
  return (
    <div className="animate-rise">
      <PageHeader title="Montajes" description="Cada montaje con su diseño por zonas, lista de carga, cuadrilla, vehículos y fotos del resultado. Los artículos confirmados quedan apartados en el inventario."
        actions={!readOnly && <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Nuevo montaje</Button>} />
      {tab === "proximos" && (out(today).length > 0 || out(tomorrow).length > 0) && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          {([["Hoy", today], ["Mañana", tomorrow]] as const).map(([l, d]) => out(d).length > 0 && (
            <Card key={d} className="p-4"><div className="text-xs font-semibold uppercase tracking-wide text-muted">{l} salen</div>
              <ul className="mt-1 space-y-1 text-sm">{out(d).map((i) => <li key={i.id}><span className="tabular-nums text-muted">{time(i.starts_at)}</span> · <Link to={workspacePath(ws.kind, ws.id, `m/installations/${i.id}`)} className="font-medium hover:underline">{i.title}</Link>
                {(iv ?? []).filter((x) => x.installation_id === i.id).map((x) => <span key={x.id} className="text-muted"> · {vehicles?.find((v) => v.id === x.vehicle_id)?.name}</span>)}</li>)}</ul></Card>
          ))}
        </div>
      )}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {([["proximos", "Próximos"], ["pasados", "Terminados y cancelados"], ["vehiculos", "Vehículos"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", tab === k ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-muted hover:text-ink")}>{l}</button>
        ))}
      </div>
      {tab === "vehiculos" ? <Vehicles /> : isLoading ? <Spinner /> : !list.length ? (
        <Card><EmptyState icon={<Hammer className="size-6" />} title={tab === "proximos" ? "No hay montajes próximos" : "Aún no hay montajes terminados"}
          action={tab === "proximos" && !readOnly && <Button variant="accent" onClick={() => setCreating(true)}>Crear montaje</Button>}>
          {tab === "proximos" && "Crea el montaje desde una cotización aceptada (trae los artículos) o desde cero."}
        </EmptyState></Card>
      ) : (
        <div className="space-y-5">{days.map((d) => (
          <section key={d}>
            <h2 className="mb-2 text-sm font-semibold text-muted first-letter:uppercase">{new Intl.DateTimeFormat(region.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}</h2>
            <Card><ul className="divide-y divide-line">{list.filter((i) => day(i.starts_at) === d).map((i) => {
              const warn = scheduleWarnings(i).length > 0 && holds(i.status);
              return (
                <li key={i.id}><Link to={workspacePath(ws.kind, ws.id, `m/installations/${i.id}`)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:px-5">
                  <span className="w-28 text-sm tabular-nums text-muted">Sale {time(i.starts_at)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{i.title} <span className="font-mono text-xs font-normal text-muted">{installNumber(i.number)}</span></span>
                    <span className="block truncate text-xs text-muted">{[customers?.find((c) => c.id === i.customer_id)?.name, i.venue_name, `listo ${time(i.ready_by)}`].filter(Boolean).join(" · ")}</span></span>
                  {warn && <Badge tone="danger">Revisar horario</Badge>}
                  {i.design_shared && <Badge tone={DESIGN_STATUS[i.design_status].tone}>{DESIGN_STATUS[i.design_status].label}</Badge>}
                  <Badge tone={INSTALL_STATUS[i.status].tone}>{INSTALL_STATUS[i.status].label}</Badge>
                </Link></li>);
            })}</ul></Card>
          </section>
        ))}</div>
      )}
      {creating && <InstallationDialog installation={null} quoteId={fromQuote} onClose={() => { setCreating(false); if (fromQuote) setParams({}, { replace: true }); }} />}
    </div>
  );
}
const holds = (s: Installation["status"]) => s === "confirmed" || s === "installing" || s === "installed";

/** Crear o editar los datos generales y el horario del montaje. */
export function InstallationDialog({ installation, quoteId, onClose }: { installation: Installation | null; quoteId?: string | null; onClose: () => void }) {
  const { ws, region, modules } = useWorkspace();
  const navigate = useNavigate();
  const invalidate = useInvalidateInstall();
  const { data: quotes } = useQuotes(ws.id);
  const { data: events } = useEvents(ws.id);
  const hasEvents = modules.some((m) => m.module_key === "events");
  const tz = region.timezone;
  const L = (iso: string | null | undefined) => (iso ? toLocalInput(iso, tz) : "");
  const [f, setF] = useState({
    quote_id: installation?.quote_id ?? quoteId ?? "", customer_id: installation?.customer_id ?? "", event_id: installation?.event_id ?? "", title: installation?.title ?? "",
    venue_name: installation?.venue_name ?? "", venue_address: installation?.venue_address ?? "", map_url: installation?.map_url ?? "",
    venue_contact: installation?.venue_contact ?? "", venue_phone: installation?.venue_phone ?? "", venue_rules: installation?.venue_rules ?? "",
    starts_at: L(installation?.starts_at), access_at: L(installation?.access_at), ready_by: L(installation?.ready_by), event_at: L(installation?.event_at),
    teardown_at: L(installation?.teardown_at), ends_at: L(installation?.ends_at), setup_minutes: installation?.setup_minutes ? String(installation.setup_minutes) : "",
    price: installation ? String(installation.price) : "", currency_code: installation?.currency_code ?? region.currency_code,
    power_available_w: installation?.power_available_w ? String(installation.power_available_w) : "", soundcheck_at: L(installation?.soundcheck_at), stage_notes: installation?.stage_notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const accepted = (quotes ?? []).filter((q) => q.status === "accepted");
  const quote = accepted.find((q) => q.id === f.quote_id);
  const { data: resources } = useResources(ws.id);
  // Sección eléctrica solo para quien la usa: sonido e iluminación o inventario con consumo en watts
  const isSound = /sonido|ilumin|audio/i.test(ws.primary_specialty ?? "") || !!installation?.power_available_w || (resources ?? []).some((r) => Number(r.power_w) > 0);

  // Al elegir cotización o evento, completar lo que se pueda
  useEffect(() => {
    if (installation || !quote) return;
    setF((s) => ({ ...s, customer_id: quote.customer_id, event_id: quote.event_id ?? s.event_id, title: s.title || quote.title, currency_code: quote.currency_code }));
  }, [quote?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const ev = events?.find((e) => e.id === f.event_id);
  useEffect(() => {
    if (installation || !ev) return;
    setF((s) => ({ ...s, venue_name: s.venue_name || ev.venue_name || "", venue_address: s.venue_address || ev.venue_address || "", map_url: s.map_url || ev.venue_map_url || "",
      event_at: s.event_at || L(ev.starts_at), title: s.title || ev.name }));
  }, [ev?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sugerir horario a partir de la hora del evento
  function suggest() {
    const e = f.event_at ? new Date(fromLocalInput(f.event_at, tz)!).getTime() : null;
    if (!e) return setError("Primero escribe la hora del evento.");
    const h = 36e5, iso = (t: number) => L(new Date(t).toISOString());
    setF((s) => ({ ...s, starts_at: iso(e - 6 * h), access_at: iso(e - 5 * h), ready_by: iso(e - h), teardown_at: iso(e + 6 * h), ends_at: iso(e + 9 * h) }));
    setError(null);
  }

  async function submit(ev2: FormEvent) {
    ev2.preventDefault();
    const D = (v: string) => (v ? fromLocalInput(v, tz) : null);
    if (!f.customer_id) return setError("Elige el cliente.");
    if (f.title.trim().length < 2) return setError("Escribe un nombre para el montaje.");
    const s = D(f.starts_at), a = D(f.access_at), r = D(f.ready_by), e = D(f.event_at), t = D(f.teardown_at), b = D(f.ends_at);
    if (!s || !r || !t || !b) return setError("Completa la salida de bodega, la hora de listo, el desmontaje y el regreso.");
    if (!(r > s)) return setError("La hora de listo debe ser después de la salida.");
    if (a && (a < s || a >= r)) return setError("La entrada al local debe estar entre la salida y la hora de listo.");
    if (e && (e < r || e > t)) return setError("El evento debe empezar después de “listo” y antes del desmontaje.");
    if (!(t >= r) || !(b > t)) return setError("El desmontaje debe ser después de “listo” y el regreso después del desmontaje.");
    if (f.map_url && !/^https:\/\//.test(f.map_url)) return setError("El enlace del mapa debe empezar con https://");
    setBusy(true); setError(null);
    const row = {
      customer_id: f.customer_id, event_id: f.event_id || null, quote_id: f.quote_id || null, title: f.title.trim(),
      venue_name: f.venue_name.trim() || null, venue_address: f.venue_address.trim() || null, map_url: f.map_url.trim() || null,
      venue_contact: f.venue_contact.trim() || null, venue_phone: f.venue_phone.trim() || null, venue_rules: f.venue_rules.trim() || null,
      starts_at: s, access_at: a, ready_by: r, event_at: e, teardown_at: t, ends_at: b, setup_minutes: f.setup_minutes ? Number(f.setup_minutes) : null,
      price: f.quote_id ? 0 : Number(f.price) || 0, currency_code: f.currency_code,
      power_available_w: f.power_available_w ? Number(f.power_available_w) : null, soundcheck_at: D(f.soundcheck_at), stage_notes: f.stage_notes.trim() || null,
    };
    try {
      if (installation) {
        const { error: er } = await supabase.from("installations").update(row).eq("id", installation.id);
        if (er) throw new Error(er.message);
        await invalidate(); onClose(); return;
      }
      const { data, error: er } = await supabase.from("installations").insert({ ...row, workspace_id: ws.id }).select("id").single();
      if (er) throw new Error(er.message);
      const id = (data as { id: string }).id;
      // Desde una cotización: traer los artículos del inventario a una zona "General"
      if (f.quote_id) {
        const { data: qi } = await supabase.from("quote_items").select("*").eq("quote_id", f.quote_id).order("sort");
        const fromInv = ((qi ?? []) as QuoteItem[]).filter((x) => x.resource_id);
        if (fromInv.length) {
          const { data: z } = await supabase.from("installation_zones").insert({ workspace_id: ws.id, installation_id: id, name: "General", sort: 0 }).select("id").single();
          await supabase.from("installation_items").insert(fromInv.map((x, k) => ({ workspace_id: ws.id, installation_id: id, zone_id: (z as { id: string } | null)?.id ?? null,
            resource_id: x.resource_id, label: x.description.slice(0, 200), quantity: Math.max(1, Math.round(Number(x.quantity))), sort: k })));
        }
      }
      await invalidate(); onClose();
      navigate(workspacePath(ws.kind, ws.id, `m/installations/${id}`));
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  const dt = (k: "starts_at" | "access_at" | "ready_by" | "event_at" | "teardown_at" | "ends_at" | "soundcheck_at", label: string, optional = false, hint?: string) => (
    <Field label={label} optional={optional} hint={hint}>{(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" value={f[k]} onChange={(e) => set(k, e.target.value)} />}</Field>);
  return (
    <Dialog open onClose={onClose} title={installation ? `Editar ${installNumber(installation.number)}` : "Nuevo montaje"} wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="installation-form" variant="accent" loading={busy}>{installation ? "Guardar" : "Crear montaje"}</Button></>}>
      <form id="installation-form" onSubmit={submit} className="space-y-5">
        <section className="grid gap-3 sm:grid-cols-2">
          {!installation && <div className="sm:col-span-2"><Field label="Desde una cotización aceptada" optional hint="Trae el cliente y los artículos del inventario que vendiste.">{(id, d) => (
            <Select id={id} aria-describedby={d} value={f.quote_id} onChange={(e) => set("quote_id", e.target.value)}>
              <option value="">Sin cotización (le pones precio aquí)</option>
              {accepted.map((q) => <option key={q.id} value={q.id}>{docNumber("COT", q.number)} · {q.title}</option>)}</Select>)}</Field></div>}
          <Field label="Cliente">{(id) => <CustomerSelect id={id} value={f.customer_id} onChange={(v) => set("customer_id", v)} disabled={!!quote} />}</Field>
          {hasEvents ? <Field label="Evento" optional>{(id) => <Select id={id} value={f.event_id} onChange={(e) => set("event_id", e.target.value)}>
            <option value="">Sin evento</option>{(events ?? []).filter((e) => e.status !== "canceled").map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select>}</Field> : <div />}
          <div className="sm:col-span-2"><Field label="Nombre del montaje">{(id) => <Input id={id} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Ej. Boda Andrea y Carlos – decoración" />}</Field></div>
          {!f.quote_id && <div className="grid grid-cols-[1fr_110px] gap-2">
            <Field label="Precio (sin IVA)" hint="Lo que cobras por el montaje.">{(id, d) => <Input id={id} aria-describedby={d} type="number" min="0" step="0.01" value={f.price} onChange={(e) => set("price", e.target.value)} />}</Field>
            <Field label="Moneda">{(id) => <Select id={id} value={f.currency_code} onChange={(e) => set("currency_code", e.target.value)}><option value="NIO">C$</option><option value="USD">US$</option></Select>}</Field>
          </div>}
        </section>
        <section className="grid gap-3 sm:grid-cols-2">
          <h3 className="font-semibold sm:col-span-2">Lugar</h3>
          <Field label="Local" optional>{(id) => <Input id={id} value={f.venue_name} onChange={(e) => set("venue_name", e.target.value)} placeholder="Ej. Hotel Real Intercontinental" />}</Field>
          <Field label="Dirección" optional>{(id) => <Input id={id} value={f.venue_address} onChange={(e) => set("venue_address", e.target.value)} />}</Field>
          <Field label="Enlace de Google Maps" optional>{(id) => <Input id={id} value={f.map_url} onChange={(e) => set("map_url", e.target.value)} placeholder="https://maps.app.goo.gl/…" />}</Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Contacto del local" optional>{(id) => <Input id={id} value={f.venue_contact} onChange={(e) => set("venue_contact", e.target.value)} />}</Field>
            <Field label="Teléfono" optional>{(id) => <Input id={id} type="tel" value={f.venue_phone} onChange={(e) => set("venue_phone", e.target.value)} />}</Field>
          </div>
          <div className="sm:col-span-2"><Field label="Reglas del local" optional>{(id) => <Textarea id={id} value={f.venue_rules} onChange={(e) => set("venue_rules", e.target.value)} className="min-h-14" placeholder="No clavos ni cinta en paredes, solo ascensor de carga, entrada por el parqueo…" />}</Field></div>
        </section>
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="flex items-end justify-between gap-2 sm:col-span-3"><h3 className="font-semibold">Horario</h3>
            <Button type="button" size="sm" variant="ghost" onClick={suggest}>Sugerir según la hora del evento</Button></div>
          {dt("event_at", "Inicio del evento", true)}
          {dt("starts_at", "Salida de bodega", false, "Desde aquí se aparta el inventario.")}
          {dt("access_at", "Entrada al local", true)}
          {dt("ready_by", "Debe quedar listo")}
          <Field label="Tiempo de montaje" optional hint="Para avisarte si no alcanza.">{(id, d) => <Select id={id} aria-describedby={d} value={f.setup_minutes} onChange={(e) => set("setup_minutes", e.target.value)}>
            <option value="">Sin estimar</option>{[60, 90, 120, 180, 240, 300, 360, 480, 600, 720].map((m) => <option key={m} value={m}>{m / 60} h</option>)}</Select>}</Field>
          {dt("teardown_at", "Inicio del desmontaje")}
          {dt("ends_at", "Regreso a bodega", false, "Hasta aquí se aparta el inventario.")}
        </section>
        {isSound && <section className="grid gap-3 sm:grid-cols-3">
          <h3 className="font-semibold sm:col-span-3">Sonido e iluminación</h3>
          <Field label="Corriente disponible (watts)" optional hint="Lo que soporta el local.">{(id, d) => <Input id={id} aria-describedby={d} type="number" min="0" value={f.power_available_w} onChange={(e) => set("power_available_w", e.target.value)} placeholder="Ej. 6000" />}</Field>
          {dt("soundcheck_at", "Prueba de sonido", true)}
          <div className="sm:col-span-3"><Field label="Plano de escenario / rider" optional>{(id) => <Textarea id={id} value={f.stage_notes} onChange={(e) => set("stage_notes", e.target.value)} className="min-h-14" placeholder="Ubicación de bocinas, consola, tarima 6×4 m, tomas de 220 V…" />}</Field></div>
        </section>}
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}

function Vehicles() {
  const { ws, region, readOnly } = useWorkspace();
  const { data, isLoading } = useVehicles(ws.id);
  const { data: iv } = useInstallVehicles(ws.id);
  const { data: inst } = useInstallations(ws.id);
  const [editing, setEditing] = useState<Vehicle | "new" | null>(null);
  if (isLoading) return <Spinner />;
  const fmt = (iso: string) => new Intl.DateTimeFormat(region.locale, { timeZone: region.timezone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  return (
    <div className="space-y-3">
      {!readOnly && <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Agregar vehículo</Button>}
      {!data?.length ? <Card><EmptyState icon={<Truck className="size-6" />} title="Sin vehículos">Agrega tus camiones o camionetas. Al asignarlos a un montaje, el sistema no deja usarlos en dos lugares a la misma hora.</EmptyState></Card> : (
        <div className="grid gap-3 sm:grid-cols-2">{data.map((v) => {
          const next = (iv ?? []).filter((x) => x.vehicle_id === v.id && new Date(x.back_at).getTime() > Date.now())
            .filter((x) => { const i = inst?.find((n) => n.id === x.installation_id); return i && i.status !== "canceled" && i.status !== "dismantled"; });
          return (
            <Card key={v.id} className="p-4">
              <div className="flex items-start gap-3"><Truck className="mt-0.5 size-5 text-muted" />
                <div className="min-w-0 flex-1"><div className="font-semibold">{v.name}{!v.is_active && <Badge tone="neutral" className="ml-2">Inactivo</Badge>}</div>
                  <div className="text-xs text-muted">{[v.plate, v.capacity].filter(Boolean).join(" · ")}</div></div>
                {!readOnly && <Button size="sm" variant="ghost" onClick={() => setEditing(v)}>Editar</Button>}</div>
              <div className="mt-3 text-sm">{next.length ? <ul className="space-y-1">{next.slice(0, 4).map((x) => {
                const i = inst?.find((n) => n.id === x.installation_id)!;
                return <li key={x.id} className="text-muted"><span className="tabular-nums">{fmt(x.out_at)}</span> → <Link to={workspacePath(ws.kind, ws.id, `m/installations/${i.id}`)} className="text-ink hover:underline">{i.title}</Link></li>;
              })}</ul> : <span className="text-muted">Libre: sin montajes próximos.</span>}</div>
            </Card>);
        })}</div>
      )}
      {editing && <VehicleDialog vehicle={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function VehicleDialog({ vehicle, onClose }: { vehicle: Vehicle | null; onClose: () => void }) {
  const { ws } = useWorkspace();
  const invalidate = useInvalidateInstall();
  const [f, setF] = useState({ name: vehicle?.name ?? "", plate: vehicle?.plate ?? "", capacity: vehicle?.capacity ?? "", notes: vehicle?.notes ?? "", is_active: vehicle?.is_active ?? true });
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2) return setError("Escribe el nombre del vehículo.");
    const row = { name: f.name.trim(), plate: f.plate.trim() || null, capacity: f.capacity.trim() || null, notes: f.notes.trim() || null, is_active: f.is_active };
    const { error: er } = vehicle ? await supabase.from("vehicles").update(row).eq("id", vehicle.id) : await supabase.from("vehicles").insert({ ...row, workspace_id: ws.id });
    if (er) return setError(er.message);
    await invalidate(); onClose();
  }
  async function remove() {
    if (!vehicle || !confirm(`¿Eliminar "${vehicle.name}"? Se quitará de los montajes donde esté asignado.`)) return;
    await supabase.from("vehicles").delete().eq("id", vehicle.id); await invalidate(); onClose();
  }
  return (
    <Dialog open onClose={onClose} title={vehicle ? "Editar vehículo" : "Nuevo vehículo"}
      footer={<>{vehicle && <Button variant="ghost" className="mr-auto text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="vehicle-form" variant="accent">Guardar</Button></>}>
      <form id="vehicle-form" onSubmit={submit} className="space-y-3">
        <Field label="Nombre">{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ej. Camión Hino blanco" autoFocus />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Placa" optional>{(id) => <Input id={id} value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} />}</Field>
          <Field label="Capacidad" optional>{(id) => <Input id={id} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} placeholder="3 ton, caja de 4 m" />}</Field>
        </div>
        <Field label="Notas" optional>{(id) => <Textarea id={id} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-14" />}</Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} className="size-4 accent-ink" />Disponible para asignar</label>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}
