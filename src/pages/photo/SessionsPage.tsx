import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { AlertTriangle, ArrowLeft, Camera, CheckSquare, Images, ListChecks, MapPin, MessageCircle, Package, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { fromLocalInput, toLocalInput } from "@/lib/events";
import { formatMoney, plural } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { docNumber, useCustomers, waNumber } from "@/lib/pro";
import { useResources } from "@/lib/rental";
import { scheduleText } from "@/lib/venues";
import { useInvalidateGalleries } from "@/lib/galleries";
import { SESSION_KINDS, SESSION_STATUS, SHOT_TEMPLATES, useInvalidatePhoto, usePhotoSessions, useSessionParts, type Gear, type PhotoSession, type Shot } from "@/lib/photoSessions";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { CustomerSelect } from "@/components/QuickCreate";
import { Alert, Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";

export default function SessionsPage() {
  const { itemId } = useParams();
  return itemId ? <SessionDetail id={itemId} /> : <SessionList />;
}

function SessionList() {
  const { ws, region, readOnly } = useWorkspace();
  const { data, isLoading } = usePhotoSessions(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const [tab, setTab] = useState<"proximas" | "pasadas">("proximas");
  const [creating, setCreating] = useState(false);
  const now = Date.now();
  const list = (data ?? []).filter((s) => (tab === "proximas" ? new Date(s.ends_at).getTime() >= now : new Date(s.ends_at).getTime() < now));
  if (tab === "pasadas") list.reverse();
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: region.timezone }).format(new Date(iso));
  const days = [...new Set(list.map((s) => day(s.starts_at)))];
  return (
    <div className="animate-rise">
      <PageHeader title="Sesiones" description="Tu agenda de sesiones: lugar, hora, lista de tomas y el equipo que debes llevar."
        actions={!readOnly && <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Nueva sesión</Button>} />
      <div className="mb-4 flex gap-1 border-b border-line" role="tablist">
        {([["proximas", "Próximas"], ["pasadas", "Pasadas"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cx("border-b-2 px-3 py-2 text-sm font-semibold", tab === k ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-muted hover:text-ink")}>{l}</button>
        ))}
      </div>
      {isLoading ? <Spinner /> : !list.length ? (
        <Card><EmptyState icon={<Camera className="size-6" />} title={tab === "proximas" ? "No hay sesiones próximas" : "Sin sesiones pasadas"}
          action={tab === "proximas" && !readOnly && <Button variant="accent" onClick={() => setCreating(true)}>Agendar sesión</Button>}>
          {tab === "proximas" && "Agenda tus sesiones y prepara la lista de tomas y el equipo para no olvidar nada."}
        </EmptyState></Card>
      ) : (
        <div className="space-y-5">
          {days.map((d) => (
            <section key={d}>
              <h2 className="mb-2 text-sm font-semibold text-muted first-letter:uppercase">{new Intl.DateTimeFormat(region.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}</h2>
              <Card><ul className="divide-y divide-line">
                {list.filter((s) => day(s.starts_at) === d).map((s) => (
                  <li key={s.id}><Link to={workspacePath(ws.kind, ws.id, `m/sessions/${s.id}`)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:px-5">
                    <span className="w-36 whitespace-nowrap text-sm tabular-nums text-muted">{new Intl.DateTimeFormat(region.locale, { hour: "numeric", minute: "2-digit", timeZone: region.timezone }).format(new Date(s.starts_at))} – {new Intl.DateTimeFormat(region.locale, { hour: "numeric", minute: "2-digit", timeZone: region.timezone }).format(new Date(s.ends_at))}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.title}</span>
                      <span className="block truncate text-xs text-muted">{[SESSION_KINDS[s.kind], customers?.find((c) => c.id === s.customer_id)?.name, s.location, s.minisession_id && "mini-sesión"].filter(Boolean).join(" · ")}</span></span>
                    <Badge tone={SESSION_STATUS[s.status].tone}>{SESSION_STATUS[s.status].label}</Badge>
                  </Link></li>
                ))}
              </ul></Card>
            </section>
          ))}
        </div>
      )}
      {creating && <SessionDialog session={null} onClose={() => setCreating(false)} />}
    </div>
  );
}

function SessionDialog({ session, onClose }: { session: PhotoSession | null; onClose: () => void }) {
  const { ws, region } = useWorkspace();
  const navigate = useNavigate();
  const invalidate = useInvalidatePhoto();
  const { data: all } = usePhotoSessions(ws.id);
  const start = session ? toLocalInput(session.starts_at, region.timezone) : "";
  const mins = session ? Math.round((new Date(session.ends_at).getTime() - new Date(session.starts_at).getTime()) / 60000) : 120;
  const [f, setF] = useState({ customer_id: session?.customer_id ?? "", kind: session?.kind ?? "preboda", title: session?.title ?? "", when: start, minutes: String(mins),
    location: session?.location ?? "", map_url: session?.map_url ?? "", notes: session?.notes ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const startsAt = f.when ? fromLocalInput(f.when, region.timezone) : null;
  const endsAt = startsAt ? new Date(new Date(startsAt).getTime() + Number(f.minutes || 0) * 60000).toISOString() : null;
  const overlap = startsAt && endsAt ? (all ?? []).find((s) => s.id !== session?.id && s.status === "scheduled" && s.starts_at < endsAt && s.ends_at > startsAt) : undefined;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.customer_id) return setError("Elige el cliente.");
    if (!startsAt) return setError("Elige fecha y hora.");
    if (!(Number(f.minutes) >= 10)) return setError("Indica la duración.");
    if (f.map_url && !/^https:\/\//.test(f.map_url)) return setError("El enlace del mapa debe empezar con https://");
    setBusy(true);
    const row = { customer_id: f.customer_id, kind: f.kind, title: f.title.trim() || `${SESSION_KINDS[f.kind]}`, starts_at: startsAt, ends_at: endsAt,
      location: f.location.trim() || null, map_url: f.map_url.trim() || null, notes: f.notes.trim() || null };
    const res = session ? await supabase.from("photo_sessions").update(row).eq("id", session.id).select("id").single() : await supabase.from("photo_sessions").insert({ ...row, workspace_id: ws.id }).select("id").single();
    setBusy(false);
    if (res.error) return setError(res.error.message);
    await invalidate(); onClose();
    if (!session) navigate(workspacePath(ws.kind, ws.id, `m/sessions/${(res.data as { id: string }).id}`));
  }
  return (
    <Dialog open onClose={onClose} title={session ? "Editar sesión" : "Nueva sesión"} wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="session-form" variant="accent" loading={busy}>Guardar</Button></>}>
      <form id="session-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Cliente">{(id) => <CustomerSelect id={id} value={f.customer_id} onChange={(v) => set("customer_id", v)} />}</Field>
        <Field label="Tipo de sesión">{(id) => <Select id={id} value={f.kind} onChange={(e) => set("kind", e.target.value)}>{Object.entries(SESSION_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        <div className="sm:col-span-2"><Field label="Nombre" optional>{(id) => <Input id={id} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder={`Ej. ${SESSION_KINDS[f.kind]} de Ana y Luis`} />}</Field></div>
        <Field label="Fecha y hora">{(id) => <Input id={id} type="datetime-local" value={f.when} onChange={(e) => set("when", e.target.value)} />}</Field>
        <Field label="Duración">{(id) => <Select id={id} value={f.minutes} onChange={(e) => set("minutes", e.target.value)}>
          {[20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 600, 720].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`}</option>)}</Select>}</Field>
        {overlap && <div className="sm:col-span-2"><Alert tone="warn">Ese horario cruza con “{overlap.title}”. Si van dos fotógrafos, no hay problema.</Alert></div>}
        <Field label="Lugar" optional>{(id) => <Input id={id} value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Ej. Catedral de Granada" />}</Field>
        <Field label="Enlace de Google Maps" optional>{(id) => <Input id={id} value={f.map_url} onChange={(e) => set("map_url", e.target.value)} placeholder="https://maps.app.goo.gl/…" />}</Field>
        <div className="sm:col-span-2"><Field label="Notas" optional>{(id) => <Textarea id={id} value={f.notes} onChange={(e) => set("notes", e.target.value)} className="min-h-16" placeholder="Vestuario, ideas, personas importantes…" />}</Field></div>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Dialog>
  );
}

function SessionDetail({ id }: { id: string }) {
  const { ws, region, readOnly, modules } = useWorkspace();
  const navigate = useNavigate();
  const invalidate = useInvalidatePhoto();
  const invalidateGalleries = useInvalidateGalleries();
  const { data: sessions, isLoading } = usePhotoSessions(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const parts = useSessionParts(id);
  const qc = useQueryClient();
  const hasInventory = modules.some((m) => m.module_key === "inventory");
  const { data: resources } = useResources(ws.id);
  const [editing, setEditing] = useState(false);
  const [shot, setShot] = useState("");
  const [gear, setGear] = useState("");
  const [error, setError] = useState<string | null>(null);
  const s = sessions?.find((x) => x.id === id);
  if (isLoading) return <Spinner />;
  if (!s) return <EmptyState title="Sesión no encontrada"><Link to={workspacePath(ws.kind, ws.id, "m/sessions")} className="underline">Volver</Link></EmptyState>;
  const session = s;
  const customer = customers?.find((c) => c.id === session.customer_id);
  const when = scheduleText(session.starts_at, session.ends_at, region.timezone, region.locale);
  const shots = parts.data?.shots ?? [], gearList = parts.data?.gear ?? [];
  const reminder = [`Hola${customer ? ` ${customer.name.split(" ")[0]}` : ""}, te recordamos tu sesión de *${SESSION_KINDS[session.kind]}* con ${ws.name} 📸`, `📅 ${when}`,
    session.location ? `📍 ${session.location}${session.map_url ? `\n${session.map_url}` : ""}` : null, "¡Te esperamos!"].filter(Boolean).join("\n");
  const editable = !readOnly;

  async function update(patch: Partial<PhotoSession>) { const { error: e } = await supabase.from("photo_sessions").update(patch).eq("id", session.id); if (e) setError(e.message); await invalidate(); }
  async function addShots(labels: string[]) {
    const clean = labels.map((l) => l.trim()).filter(Boolean); if (!clean.length) return;
    const { error: e } = await supabase.from("session_shots").insert(clean.map((label, i) => ({ workspace_id: ws.id, session_id: session.id, label, sort: shots.length + i })));
    if (e) setError(e.message); setShot(""); await invalidate();
  }
  async function addGear(resourceId: string | null, label: string) {
    if (!label.trim()) return;
    const { error: e } = await supabase.from("session_gear").insert({ workspace_id: ws.id, session_id: session.id, resource_id: resourceId, label: label.trim(), sort: gearList.length });
    if (e) setError(e.message); setGear(""); await invalidate();
  }
  async function toggle(table: string, rid: string, patch: Record<string, boolean>) {
    // Se marca al instante; si el servidor falla, se vuelve a cargar lo real
    const key = table === "session_shots" ? "shots" : "gear";
    qc.setQueryData<{ shots: Shot[]; gear: Gear[] }>(["session-parts", id], (d) => d && { ...d, [key]: (d[key] as (Shot | Gear)[]).map((x) => (x.id === rid ? { ...x, ...patch } : x)) });
    const { error: e } = await supabase.from(table).update(patch).eq("id", rid);
    if (e) setError(e.message);
    await qc.invalidateQueries({ queryKey: ["session-parts", id] });
  }
  async function del(table: string, rid: string) { await supabase.from(table).delete().eq("id", rid); await invalidate(); }
  async function createGallery() {
    const { data, error: e } = await supabase.from("galleries").insert({ workspace_id: ws.id, title: session.title, customer_id: session.customer_id, event_id: session.event_id }).select("id").single();
    if (e) return setError(e.message);
    await update({ gallery_id: (data as { id: string }).id });
    await invalidateGalleries();
    navigate(workspacePath(ws.kind, ws.id, `m/deliverables/${(data as { id: string }).id}`));
  }
  async function remove() {
    if (!confirm("¿Eliminar esta sesión?")) return;
    await supabase.from("photo_sessions").delete().eq("id", session.id); await invalidate();
    navigate(workspacePath(ws.kind, ws.id, "m/sessions"));
  }
  const done = shots.filter((x) => x.done).length;
  const template = SHOT_TEMPLATES[session.kind];

  return (
    <div className="animate-rise">
      <Link to={workspacePath(ws.kind, ws.id, "m/sessions")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />Sesiones</Link>
      <PageHeader eyebrow={docNumber("SES", session.number)} title={session.title}
        description={<span className="flex flex-col gap-0.5"><span className="first-letter:uppercase">{when}</span>
          <span>{[SESSION_KINDS[session.kind], customer?.name].filter(Boolean).join(" · ")}</span>
          {session.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{session.map_url ? <a href={session.map_url} target="_blank" rel="noreferrer" className="underline">{session.location}</a> : session.location}</span>}</span>}
        actions={<>
          {editable && <Select value={session.status} onChange={(e) => void update({ status: e.target.value as PhotoSession["status"] })} className="h-10 w-auto" aria-label="Estado">
            {Object.entries(SESSION_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>}
          {customer?.phone && <a href={`https://wa.me/${waNumber(customer.phone)}?text=${encodeURIComponent(reminder)}`} target="_blank" rel="noreferrer"><Button variant="secondary" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>Recordatorio</Button></a>}
          {editable && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Editar</Button>}
        </>} />
      {error && <div className="mb-4"><Alert tone="danger" onClose={() => setError(null)}>{error}</Alert></div>}
      {session.client_notes && <div className="mb-4"><Alert tone="info" title="Nota del cliente al reservar">{session.client_notes}</Alert></div>}
      {session.minisession_id && Number(session.price) > 0 && <p className="mb-4 text-sm text-muted">Mini-sesión · precio {formatMoney(Number(session.price), session.currency_code, region.locale)} (registra el pago en Finanzas).</p>}

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader title={`Lista de tomas${shots.length ? ` · ${done} de ${shots.length}` : ""}`} description="Márcalas durante la sesión para no olvidar ninguna."
            action={editable && template && !shots.length && <Button size="sm" variant="secondary" icon={<ListChecks className="size-4" />} onClick={() => void addShots(template)}>Usar lista sugerida</Button>} />
          {shots.length > 0 && <div className="mx-5 mb-3 h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-[var(--accent)]" style={{ width: `${(done / shots.length) * 100}%` }} /></div>}
          <ul className="divide-y divide-line">{shots.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-5 py-2 text-sm">
              <input type="checkbox" checked={x.done} disabled={!editable} onChange={(e) => void toggle("session_shots", x.id, { done: e.target.checked })} className="size-5 accent-[var(--accent)]" aria-label={x.label} />
              <span className={cx("flex-1", x.done && "text-muted line-through")}>{x.label}</span>
              {editable && <button onClick={() => void del("session_shots", x.id)} className="rounded p-1 text-muted hover:text-danger" aria-label={`Quitar ${x.label}`}><X className="size-4" /></button>}
            </li>))}
          </ul>
          {editable && <form onSubmit={(e) => { e.preventDefault(); void addShots([shot]); }} className="flex gap-2 border-t border-line p-3">
            <Input value={shot} onChange={(e) => setShot(e.target.value)} placeholder="Agregar toma…" className="h-9" aria-label="Nueva toma" />
            <Button type="submit" size="sm" variant="secondary" className="h-9" disabled={!shot.trim()}>Agregar</Button>
          </form>}
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Equipo" description="Marca lo que empacas y revisa al volver que regrese todo." />
            {gearList.length > 0 && <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 px-5 pb-1 text-xs text-muted"><span /><span>Empacado</span><span>Regresó</span><span /></div>}
            <ul className="divide-y divide-line">{gearList.map((g) => (
              <li key={g.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 px-5 py-2 text-sm">
                <span className="truncate"><Package className="mr-1.5 inline size-3.5 text-muted" />{g.label}</span>
                <input type="checkbox" checked={g.packed} disabled={!editable} onChange={(e) => void toggle("session_gear", g.id, { packed: e.target.checked })} className="mx-auto size-5 accent-[var(--accent)]" aria-label={`${g.label} empacado`} />
                <input type="checkbox" checked={g.returned} disabled={!editable} onChange={(e) => void toggle("session_gear", g.id, { returned: e.target.checked })} className="mx-auto size-5 accent-[var(--accent)]" aria-label={`${g.label} regresó`} />
                {editable ? <button onClick={() => void del("session_gear", g.id)} className="rounded p-1 text-muted hover:text-danger" aria-label={`Quitar ${g.label}`}><X className="size-4" /></button> : <span />}
              </li>))}
            </ul>
            {editable && <div className="space-y-2 border-t border-line p-3">
              {hasInventory && !!resources?.length && <Select value="" onChange={(e) => { const r = resources.find((x) => x.id === e.target.value); if (r) void addGear(r.id, r.name); }} className="h-9" aria-label="Agregar desde mi equipo">
                <option value="">Agregar desde mi equipo…</option>{resources.filter((r) => !gearList.some((g) => g.resource_id === r.id)).map((r) => <option key={r.id} value={r.id}>{r.name}{r.category ? ` · ${r.category}` : ""}</option>)}</Select>}
              <form onSubmit={(e) => { e.preventDefault(); void addGear(null, gear); }} className="flex gap-2">
                <Input value={gear} onChange={(e) => setGear(e.target.value)} placeholder="Otro: baterías cargadas, tarjetas formateadas…" className="h-9" aria-label="Agregar equipo" />
                <Button type="submit" size="sm" variant="secondary" className="h-9" disabled={!gear.trim()}>Agregar</Button>
              </form>
              {gearList.length > 0 && gearList.some((g) => g.packed && !g.returned) && session.status === "done" && <p className="flex items-center gap-1.5 text-xs text-warn"><AlertTriangle className="size-3.5" />Falta marcar que regresó {plural(gearList.filter((g) => g.packed && !g.returned).length, "artículo", "artículos")}.</p>}
            </div>}
          </Card>
          <Card className="p-5">
            <div className="flex items-start gap-3"><Images className="mt-0.5 size-5 text-muted" />
              <div className="flex-1 text-sm"><div className="font-semibold">Entrega</div>
                {session.gallery_id ? <Link to={workspacePath(ws.kind, ws.id, `m/deliverables/${session.gallery_id}`)} className="font-semibold text-[var(--accent)]">Ver la galería de esta sesión →</Link>
                  : <><p className="text-muted">Cuando tengas las fotos, crea la galería para entregarlas.</p>
                    {editable && modules.some((m) => m.module_key === "deliverables") && <Button size="sm" variant="secondary" className="mt-2" icon={<CheckSquare className="size-4" />} onClick={() => void createGallery()}>Crear galería</Button>}</>}
              </div></div>
          </Card>
          {session.notes && <Card className="p-5 text-sm"><div className="mb-1 font-semibold">Notas</div><p className="whitespace-pre-line text-muted">{session.notes}</p></Card>}
          {editable && <Button variant="ghost" className="w-full text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar sesión</Button>}
        </div>
      </div>
      {editing && <SessionDialog session={session} onClose={() => setEditing(false)} />}
    </div>
  );
}
