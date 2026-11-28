import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowLeft, Camera, CheckCircle2, Copy, ExternalLink, ImagePlus, MapPin, MessageCircle, Package, Pencil, Phone, Plus, Send, Trash2, Truck, Users, X, Zap,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { publicMediaUrl } from "@/lib/events";
import { formatMoney, plural } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { docNumber, useCustomers, useQuotes, waNumber } from "@/lib/pro";
import { useAvailability, useResources } from "@/lib/rental";
import { useAssignments, useShifts } from "@/lib/staff";
import { useAlbums } from "@/lib/photoSessions";
import {
  DESIGN_STATUS, INSTALL_STATUS, SHIFT_POSITIONS, ZONE_SUGGESTIONS, designUrl, holds, installNumber, minutesText, scheduleWarnings, uploadInstallPhoto,
  useInstallParts, useInstallVehicles, useInstallations, useInvalidateInstall, useVehicles,
  type InstallItem, type InstallPhoto, type InstallStatus, type Installation, type Zone,
} from "@/lib/installations";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { Alert, Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, Select, Spinner, Textarea, cx } from "@/components/ui";
import { InstallationDialog } from "./InstallationsPage";

type Tab = "resumen" | "diseno" | "carga" | "dia" | "desmontaje";
type Parts = { zones: Zone[]; items: InstallItem[]; photos: InstallPhoto[]; notes: import("@/lib/installations").InstallNote[] };

export default function InstallationDetail({ id }: { id: string }) {
  const { ws, region, readOnly } = useWorkspace();
  const navigate = useNavigate();
  const invalidate = useInvalidateInstall();
  const { data: all, isLoading } = useInstallations(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const { data: quotes } = useQuotes(ws.id);
  const parts = useInstallParts(id);
  const [tab, setTab] = useState<Tab>("resumen");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = all?.find((x) => x.id === id);
  if (isLoading) return <Spinner />;
  if (!n) return <EmptyState title="Montaje no encontrado"><Link to={workspacePath(ws.kind, ws.id, "m/installations")} className="underline">Volver</Link></EmptyState>;
  const inst = n;
  const customer = customers?.find((c) => c.id === inst.customer_id);
  const quote = quotes?.find((q) => q.id === inst.quote_id);
  const editable = !readOnly && inst.status !== "dismantled";
  const fmt = (iso: string, o: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) =>
    new Intl.DateTimeFormat(region.locale, { timeZone: region.timezone, ...o }).format(new Date(iso));

  async function setStatus(status: InstallStatus, ask?: string) {
    if (ask && !confirm(ask)) return;
    setBusy(true); setError(null);
    const { error: e } = await supabase.from("installations").update({ status }).eq("id", inst.id);
    setBusy(false);
    if (e) return setError(e.message);
    await invalidate();
  }
  async function remove() {
    if (!confirm("¿Eliminar este montaje? Se borran sus zonas, artículos y fotos.")) return;
    const paths = (parts.data?.photos ?? []).map((p) => p.path);
    const { error: e } = await supabase.from("installations").delete().eq("id", inst.id);
    if (e) return setError(e.message);
    if (paths.length) await supabase.storage.from("event-media").remove(paths);
    await invalidate(); navigate(workspacePath(ws.kind, ws.id, "m/installations"));
  }
  const actions: ReactNode = readOnly ? null : (
    <div className="flex flex-wrap gap-2">
      {inst.status === "draft" && <Button variant="accent" loading={busy} onClick={() => void setStatus("confirmed")}>Confirmar y apartar</Button>}
      {inst.status === "confirmed" && <Button variant="accent" loading={busy} onClick={() => void setStatus("installing")}>Empezar montaje</Button>}
      {inst.status === "installing" && <Button variant="accent" loading={busy} icon={<CheckCircle2 className="size-4" />} onClick={() => void setStatus("installed")}>Montaje terminado</Button>}
      {inst.status === "installed" && <Button variant="accent" onClick={() => setTab("desmontaje")}>Registrar desmontaje</Button>}
      {inst.status === "canceled" && <Button variant="secondary" onClick={() => void setStatus("draft")}>Reabrir</Button>}
      {editable && inst.status !== "canceled" && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Editar</Button>}
    </div>
  );
  const TABS: [Tab, string][] = [["resumen", "Resumen"], ["diseno", "Diseño"], ["carga", "Lista de carga"], ["dia", "Día del montaje"], ["desmontaje", "Desmontaje"]];
  return (
    <div className="animate-rise">
      <Link to={workspacePath(ws.kind, ws.id, "m/installations")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />Montajes</Link>
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-xs font-semibold tracking-wide text-[var(--accent)]">{installNumber(inst.number)}</div>
          <h1 className="font-display text-3xl font-semibold leading-tight">{inst.title}</h1>
          <p className="mt-1 text-sm text-muted">{[customer?.name, inst.venue_name, `listo ${fmt(inst.ready_by)}`].filter(Boolean).join(" · ")}</p>
          <div className="mt-2 flex flex-wrap gap-2"><Badge tone={INSTALL_STATUS[inst.status].tone}>{INSTALL_STATUS[inst.status].label}</Badge>
            {inst.design_shared && <Badge tone={DESIGN_STATUS[inst.design_status].tone}>{DESIGN_STATUS[inst.design_status].label}</Badge>}
            {quote && <Link to={workspacePath(ws.kind, ws.id, `m/quotes/${quote.id}`)}><Badge tone="neutral">{docNumber("COT", quote.number)}</Badge></Link>}</div>
        </div>
        {actions}
      </div>
      <p className="-mt-2 mb-4 text-xs text-muted">{INSTALL_STATUS[inst.status].hint}</p>
      {error && <div className="mb-4"><Alert tone="danger" onClose={() => setError(null)}>{error}</Alert></div>}
      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
          className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", tab === k ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-muted hover:text-ink")}>{l}</button>)}
      </div>
      {!parts.data ? <Spinner /> : <>
        {tab === "resumen" && <Summary inst={inst} parts={parts.data} editable={editable} onError={setError} />}
        {tab === "diseno" && <Design inst={inst} parts={parts.data} editable={editable && inst.status !== "canceled"} />}
        {tab === "carga" && <LoadList inst={inst} parts={parts.data} editable={editable && inst.status !== "canceled"} onError={setError} />}
        {tab === "dia" && <DayOf inst={inst} parts={parts.data} editable={editable} />}
        {tab === "desmontaje" && <Teardown inst={inst} parts={parts.data} editable={!readOnly} onError={setError} />}
      </>}
      {!readOnly && <div className="mt-8 flex flex-wrap gap-2 border-t border-line pt-4">
        {(inst.status === "draft" || inst.status === "confirmed") && <Button variant="ghost" onClick={() => void setStatus("canceled", "¿Cancelar el montaje? Se liberan los artículos y vehículos apartados.")}>Cancelar montaje</Button>}
        {inst.status === "confirmed" && <Button variant="ghost" onClick={() => void setStatus("draft")}>Volver a borrador</Button>}
        {inst.status === "installing" && <Button variant="ghost" onClick={() => void setStatus("confirmed")}>Deshacer “empezar”</Button>}
        {inst.status === "installed" && <Button variant="ghost" onClick={() => void setStatus("installing")}>Deshacer “terminado”</Button>}
        {(inst.status === "draft" || inst.status === "canceled") && <Button variant="ghost" className="text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar</Button>}
      </div>}
      {editing && <InstallationDialog installation={inst} onClose={() => setEditing(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------ Resumen
function Summary({ inst, parts, editable, onError }: { inst: Installation; parts: Parts; editable: boolean; onError: (m: string) => void }) {
  const { ws, region, modules } = useWorkspace();
  const invalidate = useInvalidateInstall();
  const { data: vehicles } = useVehicles(ws.id);
  const { data: iv } = useInstallVehicles(ws.id);
  const { data: resources } = useResources(ws.id);
  const hasShifts = modules.some((m) => m.module_key === "shifts");
  const { data: shifts } = useShifts(ws.id);
  const { data: assignments } = useAssignments(ws.id);
  const [veh, setVeh] = useState({ vehicle_id: "", driver: "" });
  const fmt = (iso: string) => new Intl.DateTimeFormat(region.locale, { timeZone: region.timezone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const money = (x: number) => formatMoney(Number(x), inst.currency_code, region.locale);
  const mine = (iv ?? []).filter((x) => x.installation_id === inst.id);
  const crew = (shifts ?? []).filter((s) => (s as { installation_id?: string | null }).installation_id === inst.id);
  const staffCost = (assignments ?? []).filter((a) => crew.some((s) => s.id === a.shift_id) && ["assigned", "confirmed", "attended"].includes(a.status) && a.currency_code === inst.currency_code)
    .reduce((t, a) => t + Number(a.pay_amount), 0);
  const warnings = scheduleWarnings(inst);
  const watts = parts.items.reduce((t, i) => t + (Number(resources?.find((r) => r.id === i.resource_id)?.power_w) || 0) * i.quantity, 0);
  const rows: [string, string | null][] = [
    ["Salida de bodega", inst.starts_at], ["Entrada al local", inst.access_at], ["Debe quedar listo", inst.ready_by], ["Prueba de sonido", inst.soundcheck_at],
    ["Inicio del evento", inst.event_at], ["Desmontaje", inst.teardown_at], ["Regreso a bodega", inst.ends_at],
  ];
  async function addVehicle() {
    if (!veh.vehicle_id) return;
    const { error } = await supabase.from("installation_vehicles").insert({ workspace_id: ws.id, installation_id: inst.id, vehicle_id: veh.vehicle_id, driver: veh.driver.trim() || null, out_at: inst.starts_at, back_at: inst.ends_at });
    if (error) return onError(error.message);
    setVeh({ vehicle_id: "", driver: "" }); await invalidate();
  }
  async function addShift(kind: "setup" | "teardown") {
    const row = kind === "setup"
      ? { starts_at: inst.access_at ?? inst.starts_at, ends_at: inst.ready_by }
      : { starts_at: inst.teardown_at, ends_at: inst.ends_at };
    const { error } = await supabase.from("shifts").insert({ workspace_id: ws.id, installation_id: inst.id, event_id: inst.event_id, position: SHIFT_POSITIONS[kind], needed: 2,
      location: inst.venue_name, instructions: inst.venue_rules, ...row });
    if (error) return onError(error.message);
    await invalidate();
  }
  const resultNoQuote = Number(inst.price) + Number(inst.damage_total) - Number(inst.consumables_cost) - staffCost;
  return (
    <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
      <Card>
        <CardHeader title="Horario" />
        <dl className="divide-y divide-line border-t border-line text-sm">{rows.filter(([, v]) => v).map(([l, v]) => (
          <div key={l} className="flex justify-between gap-3 px-5 py-2"><dt className="text-muted">{l}</dt><dd className="tabular-nums first-letter:uppercase">{fmt(v!)}</dd></div>))}
          {inst.setup_minutes && <div className="flex justify-between gap-3 px-5 py-2"><dt className="text-muted">Tiempo de montaje estimado</dt><dd>{minutesText(inst.setup_minutes)}</dd></div>}
        </dl>
        {warnings.length > 0 && <div className="space-y-2 border-t border-line p-4">{warnings.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}</div>}
      </Card>
      <Card>
        <CardHeader title="Lugar" />
        <div className="space-y-2 border-t border-line px-5 py-4 text-sm">
          {inst.venue_name ? <div className="font-semibold">{inst.venue_name}</div> : <div className="text-muted">Sin lugar definido.</div>}
          {inst.venue_address && <div className="text-muted">{inst.venue_address}</div>}
          <div className="flex flex-wrap gap-2">
            {inst.map_url && <a href={inst.map_url} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" icon={<MapPin className="size-4" />}>Mapa</Button></a>}
            {inst.venue_phone && <a href={`tel:${inst.venue_phone}`}><Button size="sm" variant="secondary" icon={<Phone className="size-4" />}>{inst.venue_contact ?? "Llamar"}</Button></a>}
            {inst.venue_phone && <a href={`https://wa.me/${waNumber(inst.venue_phone)}`} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>WhatsApp</Button></a>}
          </div>
          {inst.venue_rules && <Alert tone="info" title="Reglas del local">{inst.venue_rules}</Alert>}
        </div>
      </Card>
      <Card>
        <CardHeader title="Vehículos" description="Salen y regresan con el montaje; un vehículo no puede estar en dos lugares a la vez." />
        <ul className="divide-y divide-line border-t border-line">{mine.map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-5 py-2.5 text-sm"><Truck className="size-4 text-muted" />
            <span className="min-w-0 flex-1"><span className="font-medium">{vehicles?.find((v) => v.id === x.vehicle_id)?.name}</span>{x.driver && <span className="text-muted"> · {x.driver}</span>}</span>
            {editable && <button onClick={async () => { await supabase.from("installation_vehicles").delete().eq("id", x.id); await invalidate(); }} className="text-muted hover:text-danger" aria-label="Quitar vehículo"><X className="size-4" /></button>}
          </li>))}
          {!mine.length && <li className="px-5 py-3 text-sm text-muted">Ningún vehículo asignado.</li>}
        </ul>
        {editable && (vehicles ?? []).some((v) => v.is_active) && <div className="flex flex-wrap gap-2 border-t border-line p-3">
          <Select value={veh.vehicle_id} onChange={(e) => setVeh({ ...veh, vehicle_id: e.target.value })} className="h-9 min-w-0 flex-1" aria-label="Vehículo">
            <option value="">Elegir vehículo…</option>{(vehicles ?? []).filter((v) => v.is_active && !mine.some((m) => m.vehicle_id === v.id)).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
          <Input value={veh.driver} onChange={(e) => setVeh({ ...veh, driver: e.target.value })} placeholder="Chofer" className="h-9 w-36" aria-label="Chofer" />
          <Button size="sm" variant="secondary" className="h-9" onClick={() => void addVehicle()}>Asignar</Button>
        </div>}
        {editable && !(vehicles ?? []).length && <p className="border-t border-line px-5 py-3 text-xs text-muted">Agrega tus vehículos en la pestaña “Vehículos” de Montajes.</p>}
      </Card>
      {hasShifts && <Card>
        <CardHeader title="Cuadrilla" description="Turnos de montaje y desmontaje. Asigna a las personas en Turnos." />
        <ul className="divide-y divide-line border-t border-line">{crew.map((s) => {
          const taken = (assignments ?? []).filter((a) => a.shift_id === s.id && ["assigned", "confirmed", "attended"].includes(a.status)).length;
          return (<li key={s.id}><Link to={workspacePath(ws.kind, ws.id, `m/shifts/${s.id}`)} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-paper"><Users className="size-4 text-muted" />
            <span className="min-w-0 flex-1"><span className="font-medium">{s.position}</span><span className="text-muted"> · {fmt(s.starts_at)}</span></span>
            <Badge tone={taken >= s.needed ? "ok" : "warn"}>{taken} de {s.needed}</Badge></Link></li>);
        })}{!crew.length && <li className="px-5 py-3 text-sm text-muted">Sin turnos todavía.</li>}</ul>
        {editable && <div className="flex flex-wrap gap-2 border-t border-line p-3">
          {!crew.some((s) => s.position === SHIFT_POSITIONS.setup) && <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => void addShift("setup")}>Turno de montaje</Button>}
          {!crew.some((s) => s.position === SHIFT_POSITIONS.teardown) && <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => void addShift("teardown")}>Turno de desmontaje</Button>}
        </div>}
      </Card>}
      <Card>
        <CardHeader title="Números del montaje" description={inst.quote_id ? "La venta está en la cotización; aquí ves lo que este montaje suma al costo." : "Venta sin IVA menos lo que de verdad costó."} />
        <dl className="grid grid-cols-2 gap-y-1.5 border-t border-line px-5 py-4 text-sm">
          {!inst.quote_id && <><dt className="text-muted">Precio</dt><dd className="text-right tabular-nums">{money(inst.price)}</dd></>}
          {Number(inst.damage_total) > 0 && <><dt className="text-muted">Cargos por daños</dt><dd className="text-right tabular-nums">{money(inst.damage_total)}</dd></>}
          <dt className="text-muted">Consumibles</dt><dd className="text-right tabular-nums">−{money(inst.consumables_cost)}</dd>
          {hasShifts && <><dt className="text-muted">Cuadrilla</dt><dd className="text-right tabular-nums">−{money(staffCost)}</dd></>}
          {!inst.quote_id && <><dt className="border-t border-line pt-1.5 font-semibold">Te queda</dt><dd className={cx("border-t border-line pt-1.5 text-right font-semibold tabular-nums", resultNoQuote < 0 && "text-danger")}>{money(resultNoQuote)}</dd></>}
        </dl>
      </Card>
      {(inst.power_available_w || watts > 0 || inst.stage_notes) && <Card>
        <CardHeader title="Sonido e iluminación" />
        <div className="space-y-2 border-t border-line px-5 py-4 text-sm">
          {watts > 0 && <div className="flex items-center gap-2"><Zap className="size-4 text-[var(--accent)]" />Consumo del equipo: <b className="tabular-nums">{watts.toLocaleString(region.locale)} W</b>
            {inst.power_available_w ? <span className="text-muted">de {inst.power_available_w.toLocaleString(region.locale)} W disponibles</span> : null}</div>}
          {inst.power_available_w && watts > inst.power_available_w && <Alert tone="danger">El equipo consume más de lo que soporta el local. Pide más corriente, lleva planta eléctrica o reduce equipo.</Alert>}
          {inst.power_available_w && watts > inst.power_available_w * 0.8 && watts <= inst.power_available_w && <Alert tone="warn">Vas por encima del 80 % de la corriente disponible.</Alert>}
          {inst.stage_notes && <p className="whitespace-pre-line">{inst.stage_notes}</p>}
        </div>
      </Card>}
      <Notes inst={inst} notes={parts.notes} editable={editable} />
    </div>
  );
}

function Notes({ inst, notes, editable }: { inst: Installation; notes: Parts["notes"]; editable: boolean }) {
  const { ws, region } = useWorkspace();
  const invalidate = useInvalidateInstall();
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"note" | "incident">("note");
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    await supabase.from("installation_notes").insert({ workspace_id: ws.id, installation_id: inst.id, kind, body: body.trim() });
    setBody(""); await invalidate();
  }
  return (
    <Card className="lg:col-span-2">
      <CardHeader title="Notas e incidencias" description="Lo que pasó en el lugar: un faltante, un daño del local, un cambio de último momento." />
      <ul className="divide-y divide-line border-t border-line">{notes.map((x) => (
        <li key={x.id} className="flex items-start gap-3 px-5 py-2.5 text-sm">
          {x.kind === "incident" ? <AlertTriangle className={cx("mt-0.5 size-4 shrink-0", x.resolved ? "text-muted" : "text-danger")} /> : <Pencil className="mt-0.5 size-4 shrink-0 text-muted" />}
          <span className={cx("min-w-0 flex-1 whitespace-pre-line", x.resolved && "text-muted line-through")}>{x.body}<span className="block text-xs text-muted no-underline">{new Date(x.created_at).toLocaleString(region.locale, { timeZone: region.timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></span>
          {editable && x.kind === "incident" && <button onClick={async () => { await supabase.from("installation_notes").update({ resolved: !x.resolved }).eq("id", x.id); await invalidate(); }} className="text-xs text-muted hover:text-ink">{x.resolved ? "Reabrir" : "Resuelta"}</button>}
        </li>))}
        {!notes.length && <li className="px-5 py-3 text-sm text-muted">Sin notas.</li>}
      </ul>
      {editable && <form onSubmit={add} className="flex flex-wrap gap-2 border-t border-line p-3">
        <Select value={kind} onChange={(e) => setKind(e.target.value as "note" | "incident")} className="h-9 w-36" aria-label="Tipo de nota"><option value="note">Nota</option><option value="incident">Incidencia</option></Select>
        <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Escribe…" className="h-9 min-w-0 flex-1" aria-label="Nueva nota" />
        <Button type="submit" size="sm" variant="secondary" className="h-9">Agregar</Button>
      </form>}
    </Card>
  );
}

// ------------------------------------------------------------------ Diseño
function Design({ inst, parts, editable }: { inst: Installation; parts: Parts; editable: boolean }) {
  const { ws, region } = useWorkspace();
  const invalidate = useInvalidateInstall();
  const { data: customers } = useCustomers(ws.id);
  const [f, setF] = useState({ palette: inst.palette ?? "", design_notes: inst.design_notes ?? "" });
  const [zoneName, setZoneName] = useState("");
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const customer = customers?.find((c) => c.id === inst.customer_id);
  const link = designUrl(inst.design_token);
  const msg = `Hola ${customer?.name.split(" ")[0] ?? ""}, te comparto el diseño de la decoración para “${inst.title}”. Puedes aprobarlo o pedir cambios aquí: ${link}`;
  async function saveText() {
    const { error } = await supabase.from("installations").update({ palette: f.palette.trim() || null, design_notes: f.design_notes.trim() || null }).eq("id", inst.id);
    if (error) return setErr(error.message);
    setSaved(true); setTimeout(() => setSaved(false), 2000); await invalidate();
  }
  async function addZone(name: string) {
    if (!name.trim()) return;
    const { error } = await supabase.from("installation_zones").insert({ workspace_id: ws.id, installation_id: inst.id, name: name.trim(), sort: parts.zones.length });
    if (error) return setErr(error.message);
    setZoneName(""); await invalidate();
  }
  async function upload(zoneId: string | null, files: File[]) {
    setErr(null); setUploading(zoneId ?? "general");
    try {
      for (const file of files) {
        const up = await uploadInstallPhoto(ws.id, inst.id, file);
        const { error } = await supabase.from("installation_photos").insert({ workspace_id: ws.id, installation_id: inst.id, zone_id: zoneId, kind: "reference", ...up });
        if (error) { await supabase.storage.from("event-media").remove([up.path]); throw new Error(error.message); }
      }
    } catch (e) { setErr((e as Error).message); }
    setUploading(null); await invalidate();
  }
  const refs = parts.photos.filter((p) => p.kind === "reference");
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Aprobación del cliente" description="Comparte un enlace con las zonas, fotos de referencia y artículos (sin precios). El cliente aprueba o pide cambios." />
        <div className="space-y-3 border-t border-line px-5 py-4">
          {!inst.design_shared ? (editable && <Button variant="accent" icon={<Send className="size-4" />} onClick={async () => { await supabase.from("installations").update({ design_shared: true }).eq("id", inst.id); await invalidate(); }}>Activar enlace para el cliente</Button>) : <>
            <div className="flex flex-wrap items-center gap-2">
              <Input readOnly value={link} onFocus={(e) => e.target.select()} className="h-9 min-w-0 flex-1 text-xs" aria-label="Enlace del diseño" />
              <Button size="sm" variant="secondary" className="h-9" icon={<Copy className="size-4" />} onClick={() => { void navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>{copied ? "Copiado" : "Copiar"}</Button>
              {customer?.phone && <a href={`https://wa.me/${waNumber(customer.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" className="h-9" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>Enviar por WhatsApp</Button></a>}
              <a href={link} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost" className="h-9" icon={<ExternalLink className="size-4" />}>Ver</Button></a>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm"><Badge tone={DESIGN_STATUS[inst.design_status].tone}>{DESIGN_STATUS[inst.design_status].label}</Badge>
              {inst.design_responded_at && <span className="text-muted">{inst.design_responder} · {new Date(inst.design_responded_at).toLocaleString(region.locale, { timeZone: region.timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>}</div>
            {inst.design_response && <Alert tone={inst.design_status === "changes" ? "warn" : "ok"}>{inst.design_response}</Alert>}
            {editable && <div className="flex flex-wrap gap-2">
              {inst.design_status !== "pending" && <Button size="sm" variant="secondary" onClick={async () => { await supabase.from("installations").update({ design_status: "pending" }).eq("id", inst.id); await invalidate(); }}>Hice los cambios: pedir aprobación otra vez</Button>}
              <Button size="sm" variant="ghost" onClick={async () => { await supabase.from("installations").update({ design_shared: false }).eq("id", inst.id); await invalidate(); }}>Desactivar enlace</Button>
            </div>}
          </>}
        </div>
      </Card>
      <Card className="space-y-3 p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
          <Field label="Paleta de colores" optional>{(id) => <Input id={id} value={f.palette} onChange={(e) => setF({ ...f, palette: e.target.value })} disabled={!editable} placeholder="Blanco, dorado y verde olivo" />}</Field>
          <Field label="Idea general" optional>{(id) => <Textarea id={id} value={f.design_notes} onChange={(e) => setF({ ...f, design_notes: e.target.value })} disabled={!editable} className="min-h-16" placeholder="Estilo boho con pampas, velas y mucha luz cálida…" />}</Field>
        </div>
        {editable && <Button size="sm" variant="secondary" onClick={() => void saveText()}>{saved ? "Guardado" : "Guardar"}</Button>}
      </Card>
      {err && <Alert tone="danger" onClose={() => setErr(null)}>{err}</Alert>}
      <div className="space-y-4">
        {[...parts.zones, null].map((z) => {
          const photos = refs.filter((p) => (p.zone_id ?? null) === (z?.id ?? null));
          if (!z && !photos.length && !editable) return null;
          return (
            <Card key={z?.id ?? "general"} className="p-5">
              <div className="mb-3 flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1"><h3 className="font-semibold">{z ? z.name : "Fotos generales"}</h3>
                  {z && <ZoneNotes zone={z} editable={editable} />}</div>
                {editable && <PhotoButton label={`Fotos de referencia${z ? ` de ${z.name}` : ""}`} busy={uploading === (z?.id ?? "general")} onFiles={(fl) => void upload(z?.id ?? null, fl)} />}
                {editable && z && <button onClick={async () => { if (!confirm(`¿Quitar la zona "${z.name}"? Sus artículos quedan sin zona.`)) return; await supabase.from("installation_zones").delete().eq("id", z.id); await invalidate(); }} className="rounded p-1.5 text-muted hover:text-danger" aria-label={`Quitar zona ${z.name}`}><Trash2 className="size-4" /></button>}
              </div>
              {z && <p className="mb-2 text-xs text-muted">{parts.items.filter((i) => i.zone_id === z.id).map((i) => `${i.quantity} × ${i.label}`).join(" · ") || "Sin artículos (agrégalos en la lista de carga)."}</p>}
              <PhotoGrid photos={photos} editable={editable} />
            </Card>);
        })}
      </div>
      {editable && <Card className="p-5">
        <h3 className="mb-2 font-semibold">Agregar zona</h3>
        <div className="mb-3 flex flex-wrap gap-1.5">{ZONE_SUGGESTIONS.filter((s) => !parts.zones.some((z) => z.name === s)).map((s) => (
          <button key={s} type="button" onClick={() => void addZone(s)} className="rounded-full border border-line px-3 py-1 text-xs hover:border-ink">+ {s}</button>))}</div>
        <form onSubmit={(e) => { e.preventDefault(); void addZone(zoneName); }} className="flex gap-2">
          <Input value={zoneName} onChange={(e) => setZoneName(e.target.value)} placeholder="Otra zona…" className="h-9" aria-label="Nombre de la zona" />
          <Button type="submit" size="sm" variant="secondary" className="h-9">Agregar</Button>
        </form>
      </Card>}
    </div>
  );
}

function ZoneNotes({ zone, editable }: { zone: Zone; editable: boolean }) {
  const invalidate = useInvalidateInstall();
  const [v, setV] = useState(zone.notes ?? "");
  if (!editable) return zone.notes ? <p className="text-sm text-muted">{zone.notes}</p> : null;
  return <Input value={v} onChange={(e) => setV(e.target.value)} onBlur={async () => { if ((zone.notes ?? "") !== v.trim()) { await supabase.from("installation_zones").update({ notes: v.trim() || null }).eq("id", zone.id); await invalidate(); } }}
    placeholder="Detalle de la zona (medidas, flores, iluminación…)" className="mt-1 h-9 text-sm" aria-label={`Detalle de ${zone.name}`} />;
}

function PhotoButton({ label, busy, onFiles }: { label: string; busy: boolean; onFiles: (f: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" aria-label={label} onChange={(e) => { const fl = Array.from(e.target.files ?? []); e.target.value = ""; if (fl.length) onFiles(fl); }} />
    <Button size="sm" variant="secondary" icon={<ImagePlus className="size-4" />} loading={busy} onClick={() => input.current?.click()}>Subir fotos</Button>
  </>;
}

function PhotoGrid({ photos, editable, extra }: { photos: InstallPhoto[]; editable: boolean; extra?: (p: InstallPhoto) => ReactNode }) {
  const invalidate = useInvalidateInstall();
  const [view, setView] = useState<InstallPhoto | null>(null);
  if (!photos.length) return null;
  return <>
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">{photos.map((p) => (
      <li key={p.id} className="group relative aspect-square overflow-hidden rounded-lg bg-paper">
        <button type="button" onClick={() => setView(p)} className="size-full"><img src={publicMediaUrl(p.path)!} alt="" loading="lazy" className="size-full object-cover" /></button>
        <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-gradient-to-t from-black/60 p-1.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
          {extra?.(p)}
          {editable && <button type="button" onClick={async () => { await supabase.from("installation_photos").delete().eq("id", p.id); await supabase.storage.from("event-media").remove([p.path]); await invalidate(); }}
            className="rounded bg-white/90 p-1 text-danger" aria-label="Quitar foto"><Trash2 className="size-3.5" /></button>}
        </div>
      </li>))}</ul>
    {view && <div className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-4" role="dialog" aria-label="Foto" onClick={() => setView(null)}>
      <img src={publicMediaUrl(view.path)!} alt="" className="max-h-[90dvh] max-w-full object-contain" /></div>}
  </>;
}

// ------------------------------------------------------------------ Lista de carga
function LoadList({ inst, parts, editable, onError }: { inst: Installation; parts: Parts; editable: boolean; onError: (m: string) => void }) {
  const { ws, region } = useWorkspace();
  const invalidate = useInvalidateInstall();
  const qc = useQueryClient();
  const { data: resources } = useResources(ws.id);
  const { data: avail } = useAvailability(ws.id, inst.starts_at, inst.ends_at, inst.id);
  const [f, setF] = useState({ zone_id: parts.zones[0]?.id ?? "", kind: "inv" as "inv" | "free" | "consumable", resource_id: "", label: "", quantity: "1", unit_cost: "" });
  const money = (x: number) => formatMoney(Number(x), inst.currency_code, region.locale);
  const items = parts.items;
  const groups = [...parts.zones.map((z) => ({ id: z.id as string | null, name: z.name })), { id: null, name: "Sin zona" }];
  const loaded = items.filter((i) => i.loaded).length;
  async function add(e: FormEvent) {
    e.preventDefault();
    const qty = Math.round(Number(f.quantity));
    if (!(qty >= 1)) return onError("La cantidad debe ser 1 o más.");
    const res = resources?.find((r) => r.id === f.resource_id);
    if (f.kind === "inv" && !res) return onError("Elige el artículo del inventario.");
    if (f.kind !== "inv" && !f.label.trim()) return onError("Escribe qué es.");
    const { error } = await supabase.from("installation_items").insert({ workspace_id: ws.id, installation_id: inst.id, zone_id: f.zone_id || null,
      kind: f.kind === "consumable" ? "consumable" : "item", resource_id: f.kind === "inv" ? f.resource_id : null, label: (f.kind === "inv" ? res!.name : f.label.trim()).slice(0, 200),
      quantity: qty, unit_cost: f.kind === "consumable" ? Number(f.unit_cost) || 0 : 0, sort: items.length });
    if (error) return onError(error.message);
    setF({ ...f, resource_id: "", label: "", quantity: "1", unit_cost: "" }); await invalidate();
  }
  async function patch(it: InstallItem, p: Partial<InstallItem>) {
    qc.setQueryData<Parts>(["installation-parts", inst.id], (d) => d && { ...d, items: d.items.map((x) => (x.id === it.id ? { ...x, ...p } : x)) });
    const { error } = await supabase.from("installation_items").update(p).eq("id", it.id);
    if (error) onError(error.message);
    await invalidate();
  }
  const available = (rid: string) => avail?.find((a) => a.resource_id === rid)?.available;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 text-sm">
        <Card className="px-4 py-3"><div className="text-xs text-muted">Artículos</div><div className="text-lg font-semibold tabular-nums">{items.filter((i) => i.kind === "item").reduce((t, i) => t + i.quantity, 0)}</div></Card>
        <Card className="px-4 py-3"><div className="text-xs text-muted">Cargados</div><div className="text-lg font-semibold tabular-nums">{loaded} de {items.length}</div></Card>
        <Card className="px-4 py-3"><div className="text-xs text-muted">Consumibles</div><div className="text-lg font-semibold tabular-nums">{money(inst.consumables_cost)}</div></Card>
      </div>
      {!holds(inst.status) && inst.status === "draft" && <Alert tone="info">En borrador los artículos no se apartan todavía. Al confirmar el montaje se revisa que haya existencias.</Alert>}
      {groups.map((g) => {
        const rows = items.filter((i) => (i.zone_id ?? null) === g.id);
        if (!rows.length) return null;
        return (
          <Card key={g.id ?? "none"}>
            <CardHeader title={g.name} description={plural(rows.length, "línea", "líneas")} />
            <ul className="divide-y divide-line border-t border-line">{rows.map((i) => {
              const a = i.resource_id ? available(i.resource_id) : undefined;
              const short = a !== undefined && holds(inst.status) === false && i.quantity > a;
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
                  <input type="checkbox" checked={i.loaded} disabled={!editable} onChange={(e) => void patch(i, { loaded: e.target.checked })} className="size-5 accent-[var(--accent)]" aria-label={`${i.label} cargado`} />
                  <span className="min-w-0 flex-1"><span className={cx("font-medium", i.loaded && "text-muted line-through")}>{i.label}</span>
                    {i.kind === "consumable" && <span className="text-xs text-muted"> · consumible {money(i.unit_cost)} c/u = {money(i.line_cost)}</span>}
                    {!i.resource_id && i.kind === "item" && <span className="text-xs text-muted"> · fuera del inventario</span>}
                    {short && <span className="block text-xs text-danger">Solo hay {Math.max(a!, 0)} disponibles en esas fechas.</span>}</span>
                  {editable ? <Input type="number" min="1" defaultValue={i.quantity} onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v !== i.quantity) void patch(i, { quantity: v }); }}
                    className="h-9 w-20 text-sm" aria-label={`Cantidad de ${i.label}`} /> : <span className="tabular-nums">×{i.quantity}</span>}
                  {editable && parts.zones.length > 0 && <Select value={i.zone_id ?? ""} onChange={(e) => void patch(i, { zone_id: e.target.value || null })} className="h-9 w-40 text-sm" aria-label={`Zona de ${i.label}`}>
                    <option value="">Sin zona</option>{parts.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Select>}
                  {editable && <button onClick={async () => { const { error } = await supabase.from("installation_items").delete().eq("id", i.id); if (error) onError(error.message); await invalidate(); }} className="text-muted hover:text-danger" aria-label={`Quitar ${i.label}`}><X className="size-4" /></button>}
                </li>);
            })}</ul>
          </Card>);
      })}
      {!items.length && <Card><EmptyState icon={<Package className="size-6" />} title="La lista de carga está vacía">Agrega lo que va al montaje: artículos de tu inventario (se apartan), cosas que no están en inventario y consumibles como flores o globos (suman al costo real).</EmptyState></Card>}
      {editable && <Card className="p-5">
        <h3 className="mb-3 font-semibold">Agregar a la lista</h3>
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-6">
          <div className="sm:col-span-2"><Field label="Tipo">{(id) => <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
            <option value="inv">Del inventario</option><option value="free">Otro artículo (no inventariado)</option><option value="consumable">Consumible (flores, globos…)</option></Select>}</Field></div>
          {parts.zones.length > 0 && <div className="sm:col-span-2"><Field label="Zona">{(id) => <Select id={id} value={f.zone_id} onChange={(e) => setF({ ...f, zone_id: e.target.value })}>
            <option value="">Sin zona</option>{parts.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Select>}</Field></div>}
          <div className="sm:col-span-2"><Field label="Cantidad">{(id) => <Input id={id} type="number" min="1" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} />}</Field></div>
          {f.kind === "inv" ? <div className="sm:col-span-6"><Field label="Artículo">{(id) => <Select id={id} value={f.resource_id} onChange={(e) => setF({ ...f, resource_id: e.target.value })}>
            <option value="">Elegir…</option>{(resources ?? []).filter((r) => r.is_active).map((r) => { const a = available(r.id); return <option key={r.id} value={r.id}>{r.name}{a !== undefined ? ` · ${Math.max(a, 0)} disponibles` : ""}</option>; })}</Select>}</Field></div>
            : <div className={f.kind === "consumable" ? "sm:col-span-4" : "sm:col-span-6"}><Field label="Descripción">{(id) => <Input id={id} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder={f.kind === "consumable" ? "Ej. Rosas blancas" : "Ej. Arco prestado por el cliente"} />}</Field></div>}
          {f.kind === "consumable" && <div className="sm:col-span-2"><Field label={`Costo por unidad (${inst.currency_code === "USD" ? "US$" : "C$"})`}>{(id) => <Input id={id} type="number" min="0" step="0.01" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} />}</Field></div>}
          <div className="sm:col-span-6"><Button type="submit" variant="secondary" icon={<Plus className="size-4" />}>Agregar</Button></div>
        </form>
      </Card>}
    </div>
  );
}

// ------------------------------------------------------------------ Día del montaje
function DayOf({ inst, parts, editable }: { inst: Installation; parts: Parts; editable: boolean }) {
  const { ws, modules, region } = useWorkspace();
  const at = (iso: string) => new Intl.DateTimeFormat(region.locale, { timeZone: region.timezone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const invalidate = useInvalidateInstall();
  const qc = useQueryClient();
  const hasPortfolio = modules.some((m) => m.module_key === "portfolio");
  const { data: albums } = useAlbums(ws.id);
  const [uploading, setUploading] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toPortfolio, setToPortfolio] = useState<InstallPhoto | null>(null);
  const zonesDone = parts.zones.filter((z) => z.done).length;
  const progress = parts.zones.length ? Math.round((zonesDone / parts.zones.length) * 100) : 0;
  async function toggleItem(i: InstallItem, v: boolean) {
    qc.setQueryData<Parts>(["installation-parts", inst.id], (d) => d && { ...d, items: d.items.map((x) => (x.id === i.id ? { ...x, installed: v } : x)) });
    await supabase.from("installation_items").update({ installed: v }).eq("id", i.id); await invalidate();
  }
  async function toggleZone(z: Zone, v: boolean) {
    qc.setQueryData<Parts>(["installation-parts", inst.id], (d) => d && { ...d, zones: d.zones.map((x) => (x.id === z.id ? { ...x, done: v } : x)) });
    await supabase.from("installation_zones").update({ done: v }).eq("id", z.id); await invalidate();
  }
  async function upload(kind: "progress" | "final", files: File[]) {
    setErr(null); setUploading(kind);
    try {
      for (const file of files) {
        const up = await uploadInstallPhoto(ws.id, inst.id, file);
        const { error } = await supabase.from("installation_photos").insert({ workspace_id: ws.id, installation_id: inst.id, kind, ...up });
        if (error) { await supabase.storage.from("event-media").remove([up.path]); throw new Error(error.message); }
      }
    } catch (e) { setErr((e as Error).message); }
    setUploading(null); await invalidate();
  }
  const canWork = editable && (inst.status === "confirmed" || inst.status === "installing" || inst.status === "installed");
  return (
    <div className="space-y-5">
      {inst.status === "draft" && <Alert tone="info">Confirma el montaje para usar esta lista el día del evento.</Alert>}
      {inst.started_at && <p className="text-sm text-muted">Llegada registrada: {at(inst.started_at)}{inst.finished_at ? ` · terminado: ${at(inst.finished_at)}` : ""}</p>}
      {parts.zones.length > 0 && <Card>
        <CardHeader title={`Avance: ${zonesDone} de ${parts.zones.length} zonas`} />
        <div className="mx-5 mb-4 h-2 overflow-hidden rounded-full bg-line"><div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${progress}%` }} /></div>
        <div className="divide-y divide-line border-t border-line">{parts.zones.map((z) => {
          const its = parts.items.filter((i) => i.zone_id === z.id);
          return (
            <div key={z.id} className="px-5 py-3">
              <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={z.done} disabled={!canWork} onChange={(e) => void toggleZone(z, e.target.checked)} className="size-5 accent-[var(--accent)]" aria-label={`Zona ${z.name} terminada`} />
                <span className={cx(z.done && "text-muted line-through")}>{z.name}</span></label>
              {z.notes && <p className="ml-7 text-xs text-muted">{z.notes}</p>}
              {its.length > 0 && <ul className="ml-7 mt-1.5 space-y-1">{its.map((i) => (
                <li key={i.id}><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={i.installed} disabled={!canWork} onChange={(e) => void toggleItem(i, e.target.checked)} className="size-4 accent-[var(--accent)]" aria-label={`${i.label} colocado`} />
                  <span className={cx(i.installed && "text-muted line-through")}>{i.quantity} × {i.label}</span></label></li>))}</ul>}
            </div>);
        })}</div>
      </Card>}
      {err && <Alert tone="danger" onClose={() => setErr(null)}>{err}</Alert>}
      {(["progress", "final"] as const).map((kind) => (
        <Card key={kind} className="p-5">
          <div className="mb-3 flex flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1"><h3 className="font-semibold">{kind === "progress" ? "Fotos de avance" : "Fotos del resultado final"}</h3>
              <p className="text-sm text-muted">{kind === "progress" ? "Para que el equipo y el cliente vean cómo va." : `Prueba de que quedó como se acordó.${hasPortfolio ? " Pásalas a tu portafolio con un toque." : ""}`}</p></div>
            {canWork && <PhotoButton label={kind === "progress" ? "Subir fotos de avance" : "Subir fotos finales"} busy={uploading === kind} onFiles={(fl) => void upload(kind, fl)} />}
          </div>
          <PhotoGrid photos={parts.photos.filter((p) => p.kind === kind)} editable={editable}
            extra={kind === "final" && hasPortfolio ? (p) => <button type="button" onClick={() => setToPortfolio(p)} className="rounded bg-white/90 px-1.5 text-[11px] font-semibold" aria-label="Pasar al portafolio">Portafolio</button> : undefined} />
          {!parts.photos.some((p) => p.kind === kind) && <p className="text-sm text-muted"><Camera className="mr-1 inline size-4" />Sin fotos.</p>}
        </Card>
      ))}
      <Notes inst={inst} notes={parts.notes} editable={editable} />
      {toPortfolio && <PortfolioDialog photo={toPortfolio} albums={albums ?? []} title={inst.title} onClose={() => setToPortfolio(null)} />}
    </div>
  );
}

function PortfolioDialog({ photo, albums, title, onClose }: { photo: InstallPhoto; albums: { id: string; title: string }[]; title: string; onClose: () => void }) {
  const { ws } = useWorkspace();
  const qc = useQueryClient();
  const [album, setAlbum] = useState(albums[0]?.id ?? "__new");
  const [name, setName] = useState(title);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  async function send() {
    setBusy(true); setMsg(null);
    try {
      let albumId = album;
      if (album === "__new") {
        const { data, error } = await supabase.from("portfolio_albums").insert({ workspace_id: ws.id, title: name.trim() || title, sort: albums.length }).select("id").single();
        if (error) throw new Error(error.message);
        albumId = (data as { id: string }).id;
      }
      // Copia propia del archivo: borrar el montaje no borra la foto del portafolio
      const path = `${ws.id}/portfolio/${crypto.randomUUID()}.webp`;
      const cp = await supabase.storage.from("event-media").copy(photo.path, path);
      if (cp.error) throw new Error("No se pudo copiar la foto.");
      const { error } = await supabase.from("portfolio_photos").insert({ workspace_id: ws.id, album_id: albumId, path, width: photo.width, height: photo.height, sort: Date.now() % 1e9 });
      if (error) { await supabase.storage.from("event-media").remove([path]); throw new Error(error.message); }
      await qc.invalidateQueries({ queryKey: ["portfolio-photos"] }); await qc.invalidateQueries({ queryKey: ["portfolio-albums"] });
      setMsg({ tone: "ok", text: "Listo: la foto ya está en tu portafolio." });
    } catch (e) { setMsg({ tone: "danger", text: (e as Error).message }); }
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title="Pasar al portafolio"
      footer={<><Button variant="secondary" onClick={onClose}>Cerrar</Button>{msg?.tone !== "ok" && <Button variant="accent" loading={busy} onClick={() => void send()}>Agregar</Button>}</>}>
      <div className="space-y-3">
        <img src={publicMediaUrl(photo.path)!} alt="" className="max-h-56 w-full rounded-xl object-cover" />
        <Field label="Álbum">{(id) => <Select id={id} value={album} onChange={(e) => setAlbum(e.target.value)}>
          {albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}<option value="__new">Álbum nuevo…</option></Select>}</Field>
        {album === "__new" && <Field label="Nombre del álbum nuevo">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>}
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      </div>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Desmontaje
function Teardown({ inst, parts, editable, onError }: { inst: Installation; parts: Parts; editable: boolean; onError: (m: string) => void }) {
  const { ws, region } = useWorkspace();
  const invalidate = useInvalidateInstall();
  const { data: resources } = useResources(ws.id);
  const items = parts.items.filter((i) => i.kind === "item");
  const [rows, setRows] = useState<Record<string, { damaged: string; lost: string; charge: string; notes: string }>>({});
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const money = (x: number) => formatMoney(Number(x), inst.currency_code, region.locale);
  const r = (id: string) => rows[id] ?? { damaged: "", lost: "", charge: "", notes: "" };
  const setR = (id: string, p: Partial<ReturnType<typeof r>>) => setRows((s) => ({ ...s, [id]: { ...r(id), ...p } }));
  const suggested = (i: InstallItem, d: number, l: number) => {
    const cost = Number(resources?.find((x) => x.id === i.resource_id)?.replacement_cost ?? 0);
    return cost * (d + l);
  };
  async function submit() {
    if (!confirm("¿Registrar el desmontaje? Lo dañado o perdido pasa a mantenimiento y los cargos quedan como venta.")) return;
    setBusy(true);
    const { error } = await supabase.rpc("installation_register_return", { p_inst: inst.id, p_notes: notes,
      p_items: items.map((i) => ({ id: i.id, damaged: Number(r(i.id).damaged) || 0, lost: Number(r(i.id).lost) || 0, charge: Number(r(i.id).charge) || 0, notes: r(i.id).notes })) });
    setBusy(false);
    if (error) return onError(error.message);
    await invalidate();
  }
  if (inst.status === "dismantled") return (
    <Card>
      <CardHeader title="Desmontaje registrado" description={inst.dismantled_at ? new Date(inst.dismantled_at).toLocaleString(region.locale, { timeZone: region.timezone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : undefined} />
      <ul className="divide-y divide-line border-t border-line">{items.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-x-4 px-5 py-2.5 text-sm">
          <span className="min-w-0 flex-1 font-medium">{i.label}</span>
          <span className="text-muted">{i.returned_ok ?? i.quantity} de {i.quantity} bien</span>
          {i.damaged_qty > 0 && <Badge tone="warn">{i.damaged_qty} dañados</Badge>}
          {i.lost_qty > 0 && <Badge tone="danger">{i.lost_qty} perdidos</Badge>}
          {Number(i.damage_charge) > 0 && <span className="font-semibold tabular-nums">{money(i.damage_charge)}</span>}
          {i.check_notes && <span className="w-full text-xs text-muted">{i.check_notes}</span>}
        </li>))}</ul>
      {Number(inst.damage_total) > 0 && <p className="border-t border-line px-5 py-3 text-sm">Cargos al cliente: <b>{money(inst.damage_total)}</b> (cuentan como venta en Finanzas).</p>}
      {inst.return_notes && <p className="border-t border-line px-5 py-3 text-sm text-muted">{inst.return_notes}</p>}
    </Card>
  );
  if (inst.status !== "installed") return <Card><EmptyState icon={<Package className="size-6" />} title="Aún no toca desmontar">Cuando marques el montaje como terminado, aquí revisas que todo regrese: lo dañado o perdido pasa a mantenimiento y puedes cobrarlo al cliente.</EmptyState></Card>;
  return (
    <Card>
      <CardHeader title="Revisión al regresar" description="Deja en blanco lo que regresó bien. Lo dañado o perdido sale del inventario disponible hasta que lo resuelvas en Mantenimiento." />
      <ul className="divide-y divide-line border-t border-line">{items.map((i) => {
        const d = Number(r(i.id).damaged) || 0, l = Number(r(i.id).lost) || 0, sug = suggested(i, d, l);
        return (
          <li key={i.id} className="grid gap-2 px-5 py-3 text-sm sm:grid-cols-[1fr_80px_80px_120px] sm:items-end">
            <div><div className="font-medium">{i.label}</div><div className="text-xs text-muted">Se llevaron {i.quantity}{!i.resource_id ? " · fuera del inventario" : ""}</div></div>
            <Field label="Dañados">{(id) => <Input id={id} type="number" min="0" max={i.quantity} value={r(i.id).damaged} onChange={(e) => setR(i.id, { damaged: e.target.value })} disabled={!editable} className="h-9" />}</Field>
            <Field label="Perdidos">{(id) => <Input id={id} type="number" min="0" max={i.quantity} value={r(i.id).lost} onChange={(e) => setR(i.id, { lost: e.target.value })} disabled={!editable} className="h-9" />}</Field>
            <Field label="Cobrar" hint={sug > 0 && !r(i.id).charge ? `Sugerido ${money(sug)}` : undefined}>{(id, h) => <Input id={id} aria-describedby={h} type="number" min="0" step="0.01" value={r(i.id).charge} onChange={(e) => setR(i.id, { charge: e.target.value })} disabled={!editable || (d + l === 0)} className="h-9" />}</Field>
            {d + l > 0 && <Input value={r(i.id).notes} onChange={(e) => setR(i.id, { notes: e.target.value })} placeholder="Qué pasó" className="h-9 sm:col-span-4" aria-label={`Qué pasó con ${i.label}`} />}
          </li>);
      })}</ul>
      {!items.length && <p className="border-t border-line px-5 py-3 text-sm text-muted">No hay artículos que revisar (solo consumibles).</p>}
      {editable && <div className="space-y-3 border-t border-line p-5">
        <Field label="Notas del desmontaje" optional>{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-14" />}</Field>
        <Button variant="accent" loading={busy} onClick={() => void submit()}>Registrar desmontaje</Button>
      </div>}
    </Card>
  );
}
