import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { CalendarHeart, Copy, ExternalLink, ImagePlus, MessageCircle, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { publicMediaUrl, uploadImage } from "@/lib/events";
import { formatMoney, plural } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { useCustomers } from "@/lib/pro";
import { SESSION_KINDS, minisessionUrl, useCampaignDays, useCampaigns, useInvalidatePhoto, usePhotoSessions, type Campaign } from "@/lib/photoSessions";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { Alert, Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";

/** Mini-sesiones: campañas de sesiones cortas con horarios que el cliente reserva solo. */
export default function MinisessionsPage() {
  const { ws, region, readOnly } = useWorkspace();
  const { data: campaigns, isLoading } = useCampaigns(ws.id);
  const { data: days } = useCampaignDays(ws.id);
  const { data: sessions } = usePhotoSessions(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const invalidate = useInvalidatePhoto();
  const [editing, setEditing] = useState<Campaign | "new" | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  async function cancelBooking(id: string) {
    if (!confirm("¿Cancelar esta reserva? El horario vuelve a quedar libre.")) return;
    await supabase.from("photo_sessions").update({ status: "canceled" }).eq("id", id); await invalidate();
  }
  return (
    <div className="animate-rise">
      <PageHeader title="Mini-sesiones" description="Sesiones cortas en fechas especiales (Navidad, Día de las Madres…). Publicas los horarios y tus clientes reservan solos desde un enlace."
        actions={!readOnly && <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Nueva campaña</Button>} />
      {isLoading ? <Spinner /> : !campaigns?.length ? (
        <Card><EmptyState icon={<CalendarHeart className="size-6" />} title="Aún no tienes campañas" action={!readOnly && <Button variant="accent" onClick={() => setEditing("new")}>Crear la primera</Button>}>
          Define el lugar, el precio, cuánto dura cada sesión y los días. El sistema arma los horarios y no deja que dos personas reserven el mismo.
        </EmptyState></Card>
      ) : (
        <div className="space-y-5">
          {campaigns.map((c) => {
            const booked = (sessions ?? []).filter((s) => s.minisession_id === c.id && s.status !== "canceled").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
            const cdays = (days ?? []).filter((d) => d.campaign_id === c.id);
            const link = minisessionUrl(c.token);
            const share = `📸 ${c.title}\n${c.description ? `${c.description}\n` : ""}${Number(c.price) > 0 ? `Precio: ${formatMoney(Number(c.price), c.currency_code, region.locale)}\n` : ""}Reserva tu horario aquí: ${link}`;
            return (
              <Card key={c.id}>
                <CardHeader title={c.title} description={`${SESSION_KINDS[c.kind] ?? "Sesión"} · ${c.slot_minutes} min · ${formatMoney(Number(c.price), c.currency_code, region.locale)} · ${plural(cdays.length, "día", "días")} · ${plural(booked.length, "reserva", "reservas")}`}
                  action={<div className="flex flex-wrap gap-2">
                    <Badge tone={c.is_published ? "ok" : "neutral"}>{c.is_published ? "Publicada" : "Borrador"}</Badge>
                    {!readOnly && <Button size="sm" variant="secondary" onClick={() => setEditing(c)}>Editar</Button>}
                  </div>} />
                {c.is_published && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
                    <Input readOnly value={link} onFocus={(e) => e.target.select()} className="h-9 min-w-0 flex-1 text-xs" aria-label={`Enlace de ${c.title}`} />
                    <Button size="sm" variant="secondary" className="h-9" icon={<Copy className="size-4" />} onClick={() => { void navigator.clipboard.writeText(share); setCopied(c.id); setTimeout(() => setCopied(null), 2000); }}>{copied === c.id ? "Copiado" : "Copiar anuncio"}</Button>
                    <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" className="h-9" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>WhatsApp</Button></a>
                    <a href={link} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost" className="h-9" icon={<ExternalLink className="size-4" />}>Ver página</Button></a>
                  </div>
                )}
                {booked.length > 0 && <ul className="divide-y divide-line border-t border-line">{booked.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 text-sm">
                    <span className="w-44 tabular-nums text-muted">{new Intl.DateTimeFormat(region.locale, { timeZone: region.timezone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(s.starts_at))}</span>
                    <Link to={workspacePath(ws.kind, ws.id, `m/sessions/${s.id}`)} className="min-w-0 flex-1 truncate font-medium hover:underline">{customers?.find((x) => x.id === s.customer_id)?.name}{s.client_notes ? <span className="font-normal text-muted"> · {s.client_notes}</span> : ""}</Link>
                    {!readOnly && <button onClick={() => void cancelBooking(s.id)} className="text-xs text-muted hover:text-danger">Cancelar</button>}
                  </li>))}
                </ul>}
              </Card>
            );
          })}
        </div>
      )}
      {editing && <CampaignDialog campaign={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

interface DayRow { id?: string; day: string; start: string; end: string }

function CampaignDialog({ campaign, onClose }: { campaign: Campaign | null; onClose: () => void }) {
  const { ws, region } = useWorkspace();
  const invalidate = useInvalidatePhoto();
  const { data: allDays } = useCampaignDays(ws.id);
  const { data: sessions } = usePhotoSessions(ws.id);
  const [f, setF] = useState({ title: campaign?.title ?? "", kind: campaign?.kind ?? "familia", description: campaign?.description ?? "", includes: campaign?.includes ?? "",
    location: campaign?.location ?? "", map_url: campaign?.map_url ?? "", price: campaign ? String(campaign.price) : "", currency_code: campaign?.currency_code ?? region.currency_code,
    slot: String(campaign?.slot_minutes ?? 20), brk: String(campaign?.break_minutes ?? 5), is_published: campaign?.is_published ?? false });
  const initDays = (allDays ?? []).filter((d) => d.campaign_id === campaign?.id).map((d) => ({ id: d.id, day: d.day, start: d.start_time.slice(0, 5), end: d.end_time.slice(0, 5) }));
  const [rowsS, setRows] = useState<DayRow[] | null>(null);
  const rows = rowsS ?? (initDays.length ? initDays : [{ day: "", start: "09:00", end: "13:00" }]);
  const [cover, setCover] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const slotsPerDay = (r: DayRow) => { const [sh, sm] = r.start.split(":").map(Number), [eh, em] = r.end.split(":").map(Number); const span = (eh! * 60 + em!) - (sh! * 60 + sm!); return span >= Number(f.slot) ? Math.floor((span - Number(f.slot)) / (Number(f.slot) + Number(f.brk))) + 1 : 0; };
  const total = rows.reduce((t, r) => t + (r.day ? slotsPerDay(r) : 0), 0);
  const hasBookings = (sessions ?? []).some((s) => s.minisession_id === campaign?.id && s.status !== "canceled");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.title.trim().length < 2) return setError("Escribe el nombre de la campaña.");
    if (rows.some((r) => !r.day || r.end <= r.start)) return setError("Revisa los días: cada uno necesita fecha y la hora final después de la inicial.");
    if (f.map_url && !/^https:\/\//.test(f.map_url)) return setError("El enlace del mapa debe empezar con https://");
    setBusy(true); setError(null);
    try {
      let cover_path = campaign?.cover_path ?? null;
      if (cover) cover_path = await uploadImage("event-media", `${ws.id}/minisesiones/${crypto.randomUUID()}.webp`, cover, 1800);
      const row = { title: f.title.trim(), kind: f.kind, description: f.description.trim() || null, includes: f.includes.trim() || null, location: f.location.trim() || null,
        map_url: f.map_url.trim() || null, price: Number(f.price) || 0, currency_code: f.currency_code, slot_minutes: Number(f.slot), break_minutes: Number(f.brk), is_published: f.is_published, cover_path };
      const res = campaign ? await supabase.from("minisession_campaigns").update(row).eq("id", campaign.id).select("id").single() : await supabase.from("minisession_campaigns").insert({ ...row, workspace_id: ws.id }).select("id").single();
      if (res.error) throw new Error(res.error.message);
      const cid = (res.data as { id: string }).id;
      const gone = initDays.filter((d) => !rows.some((r) => r.id === d.id)).map((d) => d.id!);
      if (gone.length) await supabase.from("minisession_days").delete().in("id", gone);
      for (const r of rows) {
        const v = { day: r.day, start_time: r.start, end_time: r.end };
        const q = r.id ? await supabase.from("minisession_days").update(v).eq("id", r.id) : await supabase.from("minisession_days").insert({ ...v, workspace_id: ws.id, campaign_id: cid });
        if (q.error) throw new Error(q.error.message.includes("duplicate") ? "Hay dos días con la misma fecha y hora de inicio." : q.error.message);
      }
      await invalidate(); onClose();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  async function remove() {
    if (!campaign || !confirm(hasBookings ? "Esta campaña tiene reservas; se conservarán como sesiones. ¿Eliminar la campaña?" : "¿Eliminar la campaña?")) return;
    await supabase.from("minisession_campaigns").delete().eq("id", campaign.id); await invalidate(); onClose();
  }
  const coverUrl = cover ? URL.createObjectURL(cover) : publicMediaUrl(campaign?.cover_path);
  return (
    <Dialog open onClose={onClose} title={campaign ? campaign.title : "Nueva campaña de mini-sesiones"} wide
      footer={<>
        {campaign && <Button variant="ghost" className="mr-auto text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="campaign-form" variant="accent" loading={busy}>Guardar</Button>
      </>}>
      <form id="campaign-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
          <label className="relative grid aspect-[4/5] cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-line-strong bg-paper text-muted hover:border-[var(--accent)]">
            {coverUrl ? <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-xs"><ImagePlus className="size-6" />Foto de portada</span>}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Foto de portada" onChange={(e) => setCover(e.target.files?.[0] ?? null)} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Nombre de la campaña">{(id) => <Input id={id} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Ej. Mini-sesiones navideñas 2026" autoFocus={!campaign} />}</Field></div>
            <Field label="Tipo">{(id) => <Select id={id} value={f.kind} onChange={(e) => set("kind", e.target.value)}>{Object.entries(SESSION_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
            <div className="grid grid-cols-[1fr_90px] gap-2">
              <Field label="Precio">{(id) => <Input id={id} type="number" min="0" step="0.01" value={f.price} onChange={(e) => set("price", e.target.value)} />}</Field>
              <Field label="Moneda">{(id) => <Select id={id} value={f.currency_code} onChange={(e) => set("currency_code", e.target.value)}><option value="NIO">C$</option><option value="USD">US$</option></Select>}</Field>
            </div>
            <Field label="Duración de cada sesión">{(id) => <Select id={id} value={f.slot} onChange={(e) => set("slot", e.target.value)}>{[10, 15, 20, 25, 30, 40, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</Select>}</Field>
            <Field label="Descanso entre sesiones">{(id) => <Select id={id} value={f.brk} onChange={(e) => set("brk", e.target.value)}>{[0, 5, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m ? `${m} min` : "Sin descanso"}</option>)}</Select>}</Field>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lugar" optional>{(id) => <Input id={id} value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Ej. Estudio Luz y Momento, Managua" />}</Field>
          <Field label="Enlace de Google Maps" optional>{(id) => <Input id={id} value={f.map_url} onChange={(e) => set("map_url", e.target.value)} placeholder="https://maps.app.goo.gl/…" />}</Field>
        </div>
        <Field label="Descripción" optional>{(id) => <Textarea id={id} value={f.description} onChange={(e) => set("description", e.target.value)} className="min-h-16" placeholder="Set navideño con árbol, luces y regalos. Ideal para familias y mascotas." />}</Field>
        <Field label="Qué incluye" optional>{(id) => <Input id={id} value={f.includes} onChange={(e) => set("includes", e.target.value)} placeholder="10 fotos editadas · galería en línea · 1 cambio de ropa" />}</Field>
        <div>
          <div className="mb-1.5 flex items-baseline justify-between"><span className="text-sm font-medium">Días y horario</span><span className="text-xs text-muted">{plural(total, "horario disponible", "horarios disponibles")} en total</span></div>
          <div className="space-y-2">{rows.map((r, i) => (
            <div key={r.id ?? `n${i}`} className="grid grid-cols-[1.3fr_1fr_1fr_auto] items-center gap-2">
              <Input type="date" value={r.day} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, day: e.target.value } : x)))} aria-label="Fecha" className="h-10" />
              <Input type="time" value={r.start} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} aria-label="Desde" className="h-10" />
              <Input type="time" value={r.end} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} aria-label="Hasta" className="h-10" />
              <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} disabled={rows.length === 1} className="rounded p-1.5 text-muted hover:text-danger disabled:opacity-30" aria-label="Quitar día"><X className="size-4" /></button>
            </div>))}
          </div>
          <Button type="button" size="sm" variant="ghost" className="mt-2" icon={<Plus className="size-4" />} onClick={() => setRows([...rows, { day: "", start: rows.at(-1)?.start ?? "09:00", end: rows.at(-1)?.end ?? "13:00" }])}>Agregar día</Button>
        </div>
        <label className={cx("flex items-start gap-2 rounded-xl border p-3 text-sm", f.is_published ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-line")}>
          <input type="checkbox" checked={f.is_published} onChange={(e) => set("is_published", e.target.checked)} className="mt-0.5 size-4 accent-ink" />
          <span><span className="font-semibold">Publicar</span><span className="block text-muted">Activa el enlace para que tus clientes vean los horarios y reserven.</span></span></label>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}
