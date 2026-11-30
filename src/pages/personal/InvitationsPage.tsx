import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { Check, Copy, Download, ExternalLink, Eye, EyeOff, MessageCircle, Music, Play, Printer, QrCode, Sparkles, Trash2, Upload, X } from "lucide-react";
import { workspacePath } from "@/lib/modalities";
import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/queries";
import { guestName, invitationUrl, publicMediaUrl, useGuests, type EventRow } from "@/lib/events";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { EventGate, EventSwitcher } from "@/components/EventGate";
import { InvitationCard, TEMPLATE_LABELS, type InvitationView } from "@/components/InvitationCard";
import { InvitationExperience } from "@/components/invitations/InvitationExperience";
import {
  CATEGORY_FOR_EVENT, CATEGORY_LABELS, LEGACY_KEYS, TEMPLATES, isLegacy, loadTemplateFonts, resolveDesign, templateByKey, type TemplateCategory,
} from "@/lib/invitationTemplates";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";

type Opening = "sobre" | "cortina" | "ninguna";
interface InvitationRow {
  id: string; template: string; accent_color: string; title: string | null; message: string | null;
  dress_code: string | null; rsvp_deadline: string | null; is_published: boolean;
  palette: string | null; name_font: string | null; opening: Opening; show_countdown: boolean; show_schedule: boolean;
  gifts_text: string | null; hashtag: string | null; music_path: string | null; music_name: string | null; music_cleared_at: string | null;
}
type Form = Omit<InvitationRow, "id" | "music_cleared_at">;

const COLORS = ["#b9802a", "#c2416b", "#4a2c7a", "#3d4fc4", "#0f7468", "#2f6f3e", "#9a3b2f", "#1f2937"];
const MUSIC_BUCKET = "invitation-music";
const MAX_MUSIC = 15 * 1024 * 1024;
const musicUrl = (path: string | null) => (path ? supabase.storage.from(MUSIC_BUCKET).getPublicUrl(path).data.publicUrl : null);

export default function InvitationsPage() {
  return <EventGate>{(ctx) => <Invitations {...ctx} />}</EventGate>;
}

export function Invitations({ event, events, select }: { event: EventRow; events: EventRow[]; select: (id: string) => void }) {
  const { ws, region, readOnly } = useWorkspace();
  const qc = useQueryClient();
  const inv = useQuery({
    queryKey: ["invitation", event.id],
    queryFn: async () => unwrap<InvitationRow | null>(await supabase.from("invitations").select("*").eq("event_id", event.id).maybeSingle()),
  });
  const schedule = useQuery({
    queryKey: ["schedule-items", event.id],
    queryFn: async () => unwrap<{ start_time: string; title: string }[]>(await supabase.from("event_schedule_items").select("start_time,title").eq("event_id", event.id).order("start_time")),
  });
  const recommended: TemplateCategory = CATEGORY_FOR_EVENT[event.category] ?? "fiesta";
  const firstTemplate = (TEMPLATES.find((t) => t.category === recommended) ?? TEMPLATES[0]!);
  const [f, setF] = useState<Form>({
    template: firstTemplate.key, accent_color: COLORS[0]!, title: "", message: "", dress_code: "", rsvp_deadline: "", is_published: false,
    palette: null, name_font: null, opening: firstTemplate.opening, show_countdown: true, show_schedule: false, gifts_text: "", hashtag: "", music_path: null, music_name: null,
  });
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    if (inv.data) {
      const d = inv.data;
      setF({ ...d, title: d.title ?? "", message: d.message ?? "", dress_code: d.dress_code ?? "", rsvp_deadline: d.rsvp_deadline ?? "", gifts_text: d.gifts_text ?? "", hashtag: d.hashtag ?? "" });
    } else if (inv.data === null) setF((s) => ({ ...s, title: defaultTitle(event.category), message: defaultMessage(event.category) }));
  }, [inv.data, event.category]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }));
  function chooseTemplate(key: string) {
    const t = templateByKey(key);
    setF((s) => ({ ...s, template: key, palette: null, name_font: null, opening: t ? t.opening : "ninguna" }));
  }

  async function save(e?: FormEvent, publish?: boolean, patch?: Partial<Form>) {
    e?.preventDefault();
    const g = { ...f, ...patch };
    setBusy(true);
    setMsg(null);
    const row = {
      template: g.template, accent_color: g.accent_color, title: g.title?.trim() || null, message: g.message?.trim() || null,
      dress_code: g.dress_code?.trim() || null, rsvp_deadline: g.rsvp_deadline || null, is_published: publish ?? g.is_published,
      palette: g.palette, name_font: g.name_font, opening: g.opening, show_countdown: g.show_countdown, show_schedule: g.show_schedule,
      gifts_text: g.gifts_text?.trim() || null, hashtag: g.hashtag?.trim().replace(/^#+/, "") || null, music_path: g.music_path, music_name: g.music_name,
    };
    const res = inv.data
      ? await supabase.from("invitations").update(row).eq("id", inv.data.id)
      : await supabase.from("invitations").insert({ ...row, workspace_id: ws.id, event_id: event.id });
    setBusy(false);
    if (res.error) { setMsg({ tone: "danger", text: res.error.message }); return false; }
    setMsg({ tone: "ok", text: publish === true ? "¡Invitación publicada! Ya puedes enviar los enlaces." : publish === false ? "La invitación dejó de estar visible." : "Cambios guardados." });
    await qc.invalidateQueries({ queryKey: ["invitation", event.id] });
    return true;
  }

  const sched = (schedule.data ?? []).map((s) => ({ time: s.start_time.slice(0, 5), title: s.title }));
  const view: InvitationView = {
    template: f.template, accent_color: f.accent_color, title: f.title, message: f.message, dress_code: f.dress_code,
    rsvp_deadline: f.rsvp_deadline || null, guestName: "Nombre del invitado",
    palette: f.palette, name_font: f.name_font, show_countdown: f.show_countdown, show_schedule: f.show_schedule, schedule: sched,
    gifts_text: f.gifts_text, hashtag: f.hashtag,
    event: { name: event.name, honorees: event.honorees, starts_at: event.starts_at, venue_name: event.venue_name, venue_address: event.venue_address,
      venue_map_url: event.venue_map_url, cover_url: publicMediaUrl(event.cover_path), timezone: region.timezone, locale: region.locale },
  };

  if (inv.isLoading) return <Spinner />;
  const published = inv.data?.is_published;
  const legacy = isLegacy(f.template);
  const design = legacy ? null : resolveDesign(f.template, f.palette, f.name_font);
  const pageBg = design ? design.palette.page : "#efe9df";
  return (
    <div className="animate-rise">
      <PageHeader title="Invitación digital" description="Elige un diseño y personalízalo. Cada invitado recibe su propio enlace para confirmar asistencia desde el celular."
        actions={<>
          <EventSwitcher events={events} current={event} onSelect={select} />
          {published ? <Badge tone="ok" className="h-8 px-3">Publicada</Badge> : <Badge tone="neutral" className="h-8 px-3">Borrador</Badge>}
          <Link to={workspacePath(ws.kind, ws.id, `imprimir/invitaciones?evento=${event.id}`)}><Button variant="secondary" icon={<Printer className="size-4" />}>Imprimir invitaciones</Button></Link>
        </>} />
      {msg && <div className="mb-4"><Alert tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Alert></div>}

      <Gallery current={f.template} recommended={recommended} view={view} onPick={chooseTemplate} disabled={readOnly} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="min-w-0 space-y-6">
        <form onSubmit={(e) => void save(e)} className="space-y-6">
          <fieldset disabled={readOnly} className="space-y-6">
            <Card>
              <CardHeader title="Colores y letras" description={legacy ? "Diseño clásico: elige el color principal." : `Diseño: ${templateByKey(f.template)?.name}`} />
              <div className="space-y-5 px-5 py-5">
                {design ? <>
                  <div>
                    <div className="mb-2 text-sm font-medium">Paleta</div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {design.t.palettes.map((p) => {
                        const on = (f.palette ?? design.t.palettes[0]!.key) === p.key;
                        return (
                          <button key={p.key} type="button" onClick={() => set("palette", p.key)}
                            className={cx("flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-sm", on ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-line bg-card")}>
                            <span className="flex shrink-0 overflow-hidden rounded-full border border-black/10">
                              {[p.bg, p.accent, p.accent2].map((c) => <span key={c} className="block h-6 w-3" style={{ background: c }} />)}
                            </span>
                            <span className="min-w-0 truncate font-medium">{p.label}</span>
                          </button>
                        );
                      })}
                      <label className={cx("flex cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 text-sm", f.palette === "custom" ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-line bg-card")}>
                        <input type="color" value={f.accent_color} onChange={(e) => setF((s) => ({ ...s, accent_color: e.target.value, palette: "custom" }))}
                          className="size-6 shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0" aria-label="Color personalizado" />
                        <span className="font-medium">Mi color</span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 text-sm font-medium">Letra de los nombres</div>
                    <FontChips options={design.t.nameFonts} value={design.nameFont.key} onChange={(k) => set("name_font", k)} sample={event.honorees || event.name} />
                  </div>
                  <div>
                    <div className="mb-2 text-sm font-medium">Al abrir el enlace</div>
                    <div className="grid grid-cols-3 gap-2">
                      {([["sobre", "Sobre con sello"], ["cortina", "Cortina"], ["ninguna", "Directo"]] as const).map(([k, l]) => (
                        <button key={k} type="button" onClick={() => set("opening", k)}
                          className={cx("rounded-xl border px-2 py-2 text-sm font-semibold", f.opening === k ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-line bg-card")}>{l}</button>
                      ))}
                    </div>
                  </div>
                </> : (
                  <div className="flex flex-wrap gap-2">
                    {COLORS.map((c) => (
                      <button key={c} type="button" onClick={() => set("accent_color", c)} aria-label={`Color ${c}`}
                        className={cx("size-9 rounded-full ring-offset-2 transition", f.accent_color === c && "ring-2 ring-ink")} style={{ background: c }} />
                    ))}
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader title="Textos" />
              <div className="space-y-4 px-5 py-5">
                <Field label="Encabezado">{(id) => <Input id={id} value={f.title ?? ""} onChange={(e) => set("title", e.target.value)} maxLength={120} />}</Field>
                <Field label="Mensaje">{(id) => <Textarea id={id} value={f.message ?? ""} onChange={(e) => set("message", e.target.value)} maxLength={1500} className="min-h-28" />}</Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Código de vestimenta" optional>{(id) => <Input id={id} value={f.dress_code ?? ""} onChange={(e) => set("dress_code", e.target.value)} placeholder="Ej. Formal" />}</Field>
                  <Field label="Confirmar antes del" optional>{(id) => <Input id={id} type="date" value={f.rsvp_deadline ?? ""} onChange={(e) => set("rsvp_deadline", e.target.value)} />}</Field>
                </div>
                <p className="text-xs text-muted">Fecha, hora, lugar, mapa y foto de portada se toman de <strong>Mi evento</strong>.</p>
              </div>
            </Card>

            {!legacy && (
              <Card>
                <CardHeader title="Secciones" description="Activa solo lo que quieras mostrar." />
                <div className="divide-y divide-line">
                  <Toggle label="Cuenta regresiva" hint="Días, horas y minutos que faltan para el evento." on={f.show_countdown} set={(v) => set("show_countdown", v)} />
                  <Toggle label="Itinerario" on={f.show_schedule} set={(v) => set("show_schedule", v)}
                    hint={sched.length ? `Muestra las ${sched.length} actividades de tu Cronograma (hora y nombre).` : <>Aún no tienes actividades. <Link className="font-semibold text-[var(--accent)] underline" to={workspacePath(ws.kind, ws.id, "m/schedule")}>Agrégalas en Cronograma</Link>.</>} />
                  <div className="space-y-4 px-5 py-4">
                    <Field label="Regalos o lluvia de sobres" optional hint="Ej. «Tu presencia es nuestro mejor regalo. Si deseas obsequiarnos algo, habrá lluvia de sobres.»">
                      {(id) => <Textarea id={id} value={f.gifts_text ?? ""} onChange={(e) => set("gifts_text", e.target.value)} maxLength={600} className="min-h-20" />}
                    </Field>
                    <Field label="Hashtag para las fotos" optional>{(id) => <Input id={id} value={f.hashtag ?? ""} onChange={(e) => set("hashtag", e.target.value.replace(/\s/g, ""))} maxLength={60} placeholder="Ej. BodaLauraYDiego" />}</Field>
                  </div>
                </div>
              </Card>
            )}

            {!legacy && <MusicCard ws={ws.id} eventId={event.id} f={f} readOnly={readOnly}
              onChange={async (path, name) => { set("music_path", path); set("music_name", name); return save(undefined, undefined, { music_path: path, music_name: name }); }} />}
          </fieldset>

          {!readOnly && (
            <div className="sticky bottom-3 z-10 flex flex-wrap justify-end gap-2 rounded-2xl border border-line bg-card/95 p-3 shadow-lg backdrop-blur">
              <Button type="submit" variant="secondary" loading={busy}>Guardar</Button>
              {published
                ? <Button type="button" variant="ghost" icon={<EyeOff className="size-4" />} onClick={() => void save(undefined, false)}>Despublicar</Button>
                : <Button type="button" variant="accent" icon={<Eye className="size-4" />} onClick={() => void save(undefined, true)} loading={busy}>Publicar invitación</Button>}
            </div>
          )}
        </form>
        <ShareCard event={event} published={!!published} />
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Vista previa</span>
            <Button size="sm" variant="secondary" icon={<Play className="size-3.5" />} onClick={() => setPreview(true)}>Ver como invitado</Button>
          </div>
          <div className="rounded-[32px] p-3 sm:p-5" style={{ background: pageBg }}><InvitationCard v={view} live /></div>
        </div>
      </div>

      {preview && createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto" style={{ background: pageBg }} role="dialog" aria-modal="true" aria-label="Vista del invitado">
          <button type="button" onClick={() => setPreview(false)} className="fixed right-4 top-4 z-[60] flex h-10 items-center gap-1.5 rounded-full bg-black/70 px-4 text-sm font-semibold text-white">
            <X className="size-4" /> Cerrar vista
          </button>
          <InvitationExperience template={f.template} palette={f.palette} nameFont={f.name_font} opening={legacy ? "ninguna" : f.opening}
            names={event.honorees || event.name} guestName="Nombre del invitado" musicUrl={musicUrl(f.music_path)}>
            <div className="mx-auto max-w-xl px-3 py-6 sm:py-12"><InvitationCard v={view} live /></div>
          </InvitationExperience>
        </div>, document.body
      )}
    </div>
  );
}

// ------------------------------------------------------------------ galería
function Gallery({ current, recommended, view, onPick, disabled }: { current: string; recommended: TemplateCategory; view: InvitationView; onPick: (k: string) => void; disabled?: boolean }) {
  const cats = useMemo(() => {
    const present = [...new Set(TEMPLATES.map((t) => t.category))];
    const order: TemplateCategory[] = present.includes(recommended) ? [recommended, ...present.filter((c) => c !== recommended)] : present;
    return [...order, "clasica" as const];
  }, [recommended]);
  const [tab, setTab] = useState<TemplateCategory>(() => templateByKey(current)?.category ?? (isLegacy(current) ? "clasica" : cats[0]!));
  useEffect(() => { TEMPLATES.forEach((t) => loadTemplateFonts(t.nameFonts[0]!.family, t.titleFont, t.bodyFont)); }, []);
  const items: { key: string; name: string; description: string }[] = tab === "clasica"
    ? LEGACY_KEYS.map((k) => ({ key: k, name: TEMPLATE_LABELS[k]!, description: "Diseño sencillo de la primera versión." }))
    : TEMPLATES.filter((t) => t.category === tab).map((t) => ({ key: t.key, name: t.name, description: t.description }));
  const hasRecommended = TEMPLATES.some((t) => t.category === recommended);

  return (
    <Card>
      <CardHeader title="Elige tu diseño" description="Todas las plantillas están incluidas en tu plan. Toca una para usarla; la vista previa usa los datos de tu evento." />
      <div className="px-5 pb-5">
        <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {cats.map((c) => (
            <button key={c} type="button" onClick={() => setTab(c)}
              className={cx("flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold", tab === c ? "border-ink bg-ink text-paper" : "border-line bg-card")}>
              {c === recommended && hasRecommended && <Sparkles className="size-3.5" />}{CATEGORY_LABELS[c]}{c === recommended && hasRecommended && <span className="font-normal opacity-75">· para tu evento</span>}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((it) => {
            const on = current === it.key;
            const t = templateByKey(it.key);
            return (
              <button key={it.key} type="button" disabled={disabled} onClick={() => onPick(it.key)} aria-pressed={on}
                className={cx("group overflow-hidden rounded-2xl border-2 bg-card text-left transition", on ? "border-[var(--accent)]" : "border-line hover:border-ink/30")}>
                <div className="relative h-56 overflow-hidden sm:h-64" style={{ background: t?.palettes[0]!.page ?? "#efe9df" }}>
                  <Thumb v={{ ...view, template: it.key, palette: null, name_font: null, guestName: undefined }} />
                  {on && <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-[var(--accent)] text-white"><Check className="size-4" /></span>}
                </div>
                <div className="border-t border-line px-3 py-2.5">
                  <div className="text-sm font-semibold">{it.name}</div>
                  <div className="mt-0.5 line-clamp-2 text-xs text-muted">{it.description}</div>
                </div>
              </button>
            );
          })}
        </div>
        {tab !== "clasica" && TEMPLATES.length < 24 && <p className="mt-3 text-xs text-muted">Estamos sumando más diseños por etapas (XV años, cumpleaños, bautizo, graduación y fiestas).</p>}
      </div>
    </Card>
  );
}

/** Miniatura: la invitación real a escala, sin interacción. */
function Thumb({ v }: { v: InvitationView }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 440));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="pointer-events-none absolute inset-0 select-none" aria-hidden>
      <div className="origin-top-left p-4" style={{ width: 440, transform: `scale(${scale})` }}><InvitationCard v={{ ...v, show_countdown: false, show_schedule: false, gifts_text: null, hashtag: null }} /></div>
    </div>
  );
}

function FontChips({ options, value, onChange, sample }: { options: { key: string; label: string; family: string; scale?: number }[]; value: string; onChange: (k: string) => void; sample: string }) {
  useEffect(() => { loadTemplateFonts(...options.map((o) => o.family)); }, [options]);
  const short = sample.length > 18 ? `${sample.slice(0, 18)}…` : sample;
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((o) => (
        <button key={o.key} type="button" onClick={() => onChange(o.key)}
          className={cx("rounded-xl border px-3 py-2 text-left", value === o.key ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-line bg-card")}>
          <span className={cx("block truncate leading-tight", o.family === "Cinzel" && "uppercase")} style={{ fontFamily: `'${o.family}', cursive`, fontSize: `${1.3 * (o.scale ?? 1)}rem` }}>{short}</span>
          <span className="text-xs text-muted">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, hint, on, set }: { label: string; hint?: ReactNode; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 px-5 py-4">
      <span><span className="block text-sm font-medium">{label}</span>{hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}</span>
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="peer sr-only" />
      <span className={cx("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)]", on ? "bg-[var(--accent)]" : "bg-line")}>
        <span className={cx("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
      </span>
    </label>
  );
}

// ------------------------------------------------------------------ música
function MusicCard({ ws, eventId, f, readOnly, onChange }: { ws: string; eventId: string; f: Form; readOnly: boolean; onChange: (path: string | null, name: string | null) => Promise<boolean> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const url = musicUrl(f.music_path);

  async function upload(file: File) {
    setErr(null);
    if (!file.type.startsWith("audio/")) return setErr("El archivo debe ser de audio (MP3, M4A, WAV, OGG…).");
    if (file.size > MAX_MUSIC) return setErr(`El archivo pesa ${(file.size / 1048576).toFixed(1)} MB. El máximo es 15 MB.`);
    setBusy(true);
    const ext = (file.name.split(".").pop() ?? "mp3").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "mp3";
    const path = `${ws}/${eventId}/${Date.now()}.${ext}`;
    const up = await supabase.storage.from(MUSIC_BUCKET).upload(path, file, { contentType: file.type, upsert: false, cacheControl: "86400" });
    if (up.error) { setBusy(false); return setErr(up.error.message); }
    const old = f.music_path;
    const ok = await onChange(path, file.name.slice(0, 160));
    if (ok && old) await supabase.storage.from(MUSIC_BUCKET).remove([old]);
    if (!ok) await supabase.storage.from(MUSIC_BUCKET).remove([path]);
    setBusy(false);
  }
  async function remove() {
    if (!f.music_path) return;
    setBusy(true);
    const old = f.music_path;
    if (await onChange(null, null)) await supabase.storage.from(MUSIC_BUCKET).remove([old]);
    setBusy(false);
  }

  return (
    <Card>
      <CardHeader title="Música de fondo" description="Suena cuando el invitado abre la invitación y puede pausarla. Se borra sola al terminar el día del evento." />
      <div className="space-y-3 px-5 py-5">
        {url ? (
          <div className="rounded-2xl border border-line p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium"><Music className="size-4 shrink-0 text-[var(--accent)]" /><span className="min-w-0 truncate">{f.music_name ?? "Canción"}</span></div>
            <audio controls src={url} className="w-full" preload="none" />
          </div>
        ) : <p className="text-sm text-muted">Sin música. Puedes subir cualquier archivo de audio de hasta 15 MB.</p>}
        {err && <Alert tone="danger" onClose={() => setErr(null)}>{err}</Alert>}
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <input ref={input} type="file" accept="audio/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void upload(file); }} />
            <Button type="button" variant="secondary" size="sm" loading={busy} icon={<Upload className="size-3.5" />} onClick={() => input.current?.click()}>{url ? "Cambiar canción" : "Subir canción"}</Button>
            {url && <Button type="button" variant="ghost" size="sm" disabled={busy} icon={<Trash2 className="size-3.5" />} onClick={() => void remove()}>Quitar</Button>}
          </div>
        )}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ compartir
function ShareCard({ event, published }: { event: EventRow; published: boolean }) {
  const { data: guests } = useGuests(event.id);
  const [guestId, setGuestId] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const guest = useMemo(() => (guests ?? []).find((g) => g.id === guestId) ?? guests?.[0], [guests, guestId]);
  const url = guest ? invitationUrl(guest.invite_token) : "";

  useEffect(() => {
    let alive = true;
    setCopied(false);
    if (!url) { setQr(null); return; }
    void import("qrcode").then((QR) => QR.toDataURL(url, { margin: 1, width: 360, color: { dark: "#1d1530", light: "#ffffff" } })).then((d) => { if (alive) setQr(d); });
    return () => { alive = false; };
  }, [url]);

  if (!guests?.length) {
    return <Card><CardHeader title="Compartir" description="Agrega invitados para obtener sus enlaces y códigos QR." /></Card>;
  }
  return (
    <Card>
      <CardHeader title="Compartir" description="Cada invitado tiene un enlace único. En Invitados puedes enviarlos uno por uno por WhatsApp." />
      <div className="space-y-4 px-5 py-5">
        {!published && <Alert tone="warn">Publica la invitación para que los enlaces funcionen.</Alert>}
        <Field label="Invitado">
          {(id) => (
            <Select id={id} value={guest?.id ?? ""} onChange={(e) => setGuestId(e.target.value)}>
              {guests.map((g) => <option key={g.id} value={g.id}>{guestName(g)}</option>)}
            </Select>
          )}
        </Field>
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          {qr ? <img src={qr} alt={`Código QR de la invitación de ${guest ? guestName(guest) : ""}`} className="size-36 rounded-xl border border-line" /> :
            <div className="grid size-36 place-items-center rounded-xl border border-line text-faint"><QrCode className="size-8" /></div>}
          <div className="w-full min-w-0 space-y-2">
            <Input readOnly value={url} onFocus={(e) => e.target.select()} className="h-10 text-xs" aria-label="Enlace de invitación" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" icon={<Copy className="size-3.5" />} onClick={() => { void navigator.clipboard.writeText(url).then(() => setCopied(true)); }}>{copied ? "¡Copiado!" : "Copiar"}</Button>
              {qr && <a href={qr} download={`QR - ${guest ? guestName(guest) : "invitacion"}.png`}><Button type="button" size="sm" variant="secondary" icon={<Download className="size-3.5" />}>QR</Button></a>}
              <a href={url} target="_blank" rel="noreferrer"><Button type="button" size="sm" variant="ghost" icon={<ExternalLink className="size-3.5" />}>Abrir</Button></a>
              {guest && <a href={`https://wa.me/${waNumber(guest.phone)}?text=${encodeURIComponent(`¡Hola ${guest.first_name}! Te invitamos a ${event.name}. Confirma tu asistencia aquí: ${url}`)}`} target="_blank" rel="noreferrer">
                <Button type="button" size="sm" variant="ghost" icon={<MessageCircle className="size-3.5" />}>WhatsApp</Button></a>}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

const waNumber = (phone: string | null) => {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length === 8 ? `505${d}` : d;
};

function defaultTitle(category: string) {
  return ({ boda: "Nos casamos", quinceanos: "Mis XV años", cumpleanos: "¡Celebremos!", graduacion: "Me gradúo", aniversario: "Celebramos nuestro aniversario", bautizo: "Mi bautizo", baby_shower: "Baby shower" } as Record<string, string>)[category] ?? "Estás invitado";
}
function defaultMessage(category: string) {
  return category === "boda"
    ? "Con la bendición de Dios y de nuestros padres, tenemos el honor de invitarte a celebrar nuestra unión."
    : "Será un honor contar con tu presencia en este día tan especial."
}
