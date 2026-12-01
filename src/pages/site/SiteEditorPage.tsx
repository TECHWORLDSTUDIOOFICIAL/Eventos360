import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown, ArrowUp, Check, ChevronDown, Copy, ExternalLink, Eye, EyeOff, ImagePlus, Laptop, Loader2, PackagePlus, Pencil, Plus,
  Smartphone, Trash2, X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/queries";
import { compressImage } from "@/lib/events";
import { formatMoney } from "@/lib/format";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import {
  SECTION_LABELS, SITE_BUCKET, SITE_TEMPLATES, SLUG_RE, TAX_LABEL, defaultContent, finalPrice, hasDiscount, imageUrl, newItem, normalizeContent,
  sectionVisible, seasonalNow, siteTemplate, sitePalette, siteUrl, slugify, uid, type SiteTemplate, type DiscountType, type PublicSiteData, type SectionKey, type SiteBusiness,
  type SiteContent, type SiteItem, type TaxMode,
} from "@/lib/sites";
import { SiteRenderer } from "@/components/site/SiteRenderer";
import { Alert, Badge, Button, Card, CardHeader, Dialog, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";

interface SiteRow { workspace_id: string; slug: string; template: string; palette: string | null; content: Partial<SiteContent>; is_published: boolean; updated_at: string }
interface BizRow { name: string; contact_phone: string | null; contact_email: string | null; address: string | null; logo_path: string | null; currency_code: string; tax_rate: number; locale: string }

const MAX_SIDE = { hero: 1500, about: 1300, item: 900, gallery: 1300 } as const;

export default function SiteEditorPage() {
  const { ws } = useWorkspace();
  const site = useQuery({
    queryKey: ["site", ws.id],
    queryFn: async () => unwrap<SiteRow | null>(await supabase.from("sites").select("*").eq("workspace_id", ws.id).maybeSingle()),
  });
  const biz = useQuery({
    queryKey: ["site-biz", ws.id],
    queryFn: async () => unwrap<BizRow>(await supabase.from("workspaces").select("name, contact_phone, contact_email, address, logo_path, currency_code, tax_rate, locale").eq("id", ws.id).single()),
  });
  if (site.isLoading || biz.isLoading) return <Spinner />;
  if (site.error || biz.error || !biz.data) return <Alert tone="danger">No se pudo cargar tu página. Recarga la pantalla.</Alert>;
  const business: SiteBusiness = {
    name: biz.data.name, phone: biz.data.contact_phone, email: biz.data.contact_email, address: biz.data.address, logo_path: biz.data.logo_path,
    currency: biz.data.currency_code, tax_rate: Number(biz.data.tax_rate) || 0, locale: biz.data.locale || "es-NI",
  };
  return site.data ? <Editor row={site.data} business={business} /> : <Setup business={business} />;
}

// ------------------------------------------------------------------ crear la página
function Setup({ business }: { business: SiteBusiness }) {
  const { ws, readOnly } = useWorkspace();
  const qc = useQueryClient();
  const [template, setTemplate] = useState((seasonalNow()[0] ?? SITE_TEMPLATES[0]!).key);
  const [slug, setSlug] = useState(() => slugify(business.name) || "mi-negocio");
  const avail = useSlugAvailable(slug, ws.id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function create() {
    setBusy(true); setErr(null);
    const { error } = await supabase.from("sites").insert({ workspace_id: ws.id, slug, template, content: defaultContent(business, template) });
    setBusy(false);
    if (error) return setErr(error.message.includes("duplicate") ? "Esa dirección ya la usa otro negocio. Elige otra." : error.message);
    await qc.invalidateQueries({ queryKey: ["site", ws.id] });
  }
  return (
    <div className="animate-rise">
      <PageHeader title="Mi página web" description="Una página con el nombre de tu negocio para mostrar tus servicios, precios y promociones. Tus clientes eligen lo que quieren y te escriben por WhatsApp." />
      <Card>
        <CardHeader title="1. Elige un diseño" description="Puedes cambiarlo cuando quieras sin perder lo que escribas." />
        <div className="space-y-6 px-5 pb-5">
          {templateGroups().map((g) => (
            <div key={g.title}>
              <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted">{g.title}</div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {g.list.map((t) => (
                  <button key={t.key} type="button" onClick={() => setTemplate(t.key)} aria-pressed={template === t.key}
                    className={cx("overflow-hidden rounded-2xl border-2 bg-card text-left transition", template === t.key ? "border-[var(--accent)]" : "border-line hover:border-ink/30")}>
                    <TemplateThumb template={t.key} business={business} />
                    <div className="border-t border-line px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">{t.name}{t.season && <Badge tone="info">{t.season}</Badge>}</div>
                      <div className="mt-0.5 line-clamp-2 text-xs text-muted">{t.description}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card className="mt-6">
        <CardHeader title="2. Elige tu dirección" description="Así la compartirás con tus clientes. Solo letras, números y guiones." />
        <div className="space-y-3 px-5 pb-5">
          <SlugInput slug={slug} setSlug={setSlug} avail={avail} />
          {err && <Alert tone="danger">{err}</Alert>}
          <div className="flex justify-end">
            <Button variant="accent" loading={busy} disabled={readOnly || avail !== true} onClick={() => void create()}>Crear mi página</Button>
          </div>
          <p className="text-xs text-muted">Se crea como borrador: nadie la ve hasta que la publiques.</p>
        </div>
      </Card>
    </div>
  );
}

function useSlugAvailable(slug: string, wsId: string) {
  const [state, setState] = useState<boolean | null | "invalid">(null);
  useEffect(() => {
    if (!SLUG_RE.test(slug) || slug.includes("--")) { setState("invalid"); return; }
    setState(null);
    let alive = true;
    const t = setTimeout(() => { void supabase.rpc("site_slug_available", { p_slug: slug, p_ws: wsId }).then(({ data }) => { if (alive) setState(data === true); }); }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [slug, wsId]);
  return state;
}

function SlugInput({ slug, setSlug, avail }: { slug: string; setSlug: (s: string) => void; avail: boolean | null | "invalid" }) {
  const host = typeof window !== "undefined" ? window.location.host : "eventos360oficial.com";
  return (
    <div>
      <div className="flex items-stretch overflow-hidden rounded-xl border border-line bg-card focus-within:ring-2 focus-within:ring-[var(--accent)]">
        <span className="flex items-center whitespace-nowrap border-r border-line bg-paper px-3 text-sm text-muted">{host}/</span>
        <input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40))} aria-label="Dirección de tu página"
          className="h-11 min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none" />
      </div>
      <p className={cx("mt-1.5 text-xs", avail === true ? "text-ok" : avail === null ? "text-muted" : "text-danger")}>
        {avail === "invalid" ? "Usa de 3 a 40 letras minúsculas, números o guiones (sin guion al inicio ni al final)." : avail === null ? "Revisando…" : avail ? "¡Disponible!" : "Esa dirección no está disponible."}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ editor
function Editor({ row, business }: { row: SiteRow; business: SiteBusiness }) {
  const { ws, readOnly } = useWorkspace();
  const qc = useQueryClient();
  const [template, setTemplate] = useState(row.template);
  const [palette, setPalette] = useState(row.palette);
  const [content, setContent] = useState<SiteContent>(() => normalizeContent(row.content, business, row.template));
  const [slug, setSlug] = useState(row.slug);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger" | "warn"; text: string } | null>(null);
  const [device, setDevice] = useState<"phone" | "desktop">("phone");
  const [mobileTab, setMobileTab] = useState<"edit" | "preview">("edit");
  const avail = useSlugAvailable(slug, ws.id);
  const usage = useQuery({
    queryKey: ["site-usage", ws.id],
    queryFn: async () => unwrap<{ used: number; limit: number } | null>(await supabase.rpc("site_photo_usage", { p_ws: ws.id })),
  });

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const edit = useCallback((fn: (c: SiteContent) => SiteContent) => { setContent((c) => fn(structuredClone(c))); setDirty(true); }, []);
  const t = siteTemplate(template);
  const preview: PublicSiteData = useMemo(() => ({ template, palette, content, business }), [template, palette, content, business]);
  const phone = content.contact.whatsapp || business.phone;
  const hasPhone = (phone ?? "").replace(/\D/g, "").length >= 8;

  async function save(publish?: boolean) {
    if (slug !== row.slug && avail !== true) { setMsg({ tone: "danger", text: "Revisa la dirección: no está disponible." }); return; }
    if (publish && !hasPhone) { setMsg({ tone: "warn", text: "Antes de publicar, escribe tu número de WhatsApp en «Contacto»: ahí te llegan los pedidos." }); return; }
    setBusy(publish === undefined ? "save" : "publish"); setMsg(null);
    const patch = { slug, template, palette, content, ...(publish !== undefined ? { is_published: publish } : {}) };
    const { error } = await supabase.from("sites").update(patch).eq("workspace_id", ws.id);
    if (error) { setBusy(null); setMsg({ tone: "danger", text: error.message.includes("duplicate") ? "Esa dirección ya la usa otro negocio." : error.message }); return; }
    setDirty(false);
    await cleanupPhotos(ws.id, content);
    await Promise.all([qc.invalidateQueries({ queryKey: ["site", ws.id] }), qc.invalidateQueries({ queryKey: ["site-usage", ws.id] })]);
    setBusy(null);
    setMsg({ tone: "ok", text: publish === true ? "¡Tu página está publicada! Comparte el enlace con tus clientes." : publish === false ? "Tu página dejó de estar visible." : row.is_published ? "Cambios guardados y publicados." : "Cambios guardados." });
  }

  const url = siteUrl(row.slug);
  const [copied, setCopied] = useState(false);
  return (
    <div className="animate-rise">
      <PageHeader title="Mi página web" description="Edita cada texto, imagen y precio. La vista previa muestra cómo la verán tus clientes."
        actions={<>
          {row.is_published ? <Badge tone="ok" className="h-8 px-3">Publicada</Badge> : <Badge tone="neutral" className="h-8 px-3">Borrador</Badge>}
          {row.is_published && <a href={url} target="_blank" rel="noreferrer"><Button variant="secondary" icon={<ExternalLink className="size-4" />}>Ver mi página</Button></a>}
        </>} />

      {row.is_published && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card px-4 py-3 text-sm">
          <span className="text-muted">Tu enlace:</span>
          <a href={url} target="_blank" rel="noreferrer" className="min-w-0 truncate font-semibold text-[var(--accent)] underline-offset-2 hover:underline">{url.replace(/^https?:\/\//, "")}</a>
          <Button size="sm" variant="ghost" icon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} onClick={() => { void navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }); }}>{copied ? "Copiado" : "Copiar"}</Button>
          <a href={`https://wa.me/?text=${encodeURIComponent(`Conoce nuestros servicios y precios: ${url}`)}`} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost">Compartir por WhatsApp</Button></a>
          <span className="w-full text-xs text-muted">Los cambios se ven al instante en tu página. La tarjeta que aparece al compartir el enlace (título, texto y foto de portada) se actualiza en unos 30 minutos.</span>
        </div>
      )}
      {msg && <div className="mb-4"><Alert tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Alert></div>}
      <StatsCard wsId={ws.id} published={row.is_published} />

      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-line bg-card p-1 lg:hidden">
        {(["edit", "preview"] as const).map((k) => <button key={k} type="button" onClick={() => setMobileTab(k)} className={cx("rounded-lg py-2 text-sm font-semibold", mobileTab === k ? "bg-ink text-paper" : "text-muted")}>{k === "edit" ? "Editar" : "Vista previa"}</button>)}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
        <div className={cx("min-w-0 space-y-4 pb-24", mobileTab === "preview" && "hidden lg:block")}>
          <fieldset disabled={readOnly} className="min-w-0 space-y-4">
            <Panel title="Diseño" defaultOpen>
              {templateGroups().map((g) => (
                <div key={g.title}>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">{g.title}</div>
                  <div className="grid grid-cols-2 gap-2">
                    {g.list.map((x) => (
                      <button key={x.key} type="button" onClick={() => { setTemplate(x.key); setPalette(null); setDirty(true); }}
                        className={cx("rounded-xl border px-3 py-2.5 text-left text-sm", template === x.key ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-line bg-card")}>
                        <span className="block truncate font-semibold">{x.name}</span>
                        <span className="mt-1 flex gap-1">{x.palettes[0] && [x.palettes[0].heroBg, x.palettes[0].accent, x.palettes[0].accent2].map((c) => <span key={c} className="size-3.5 rounded-full border border-black/10" style={{ background: c }} />)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="mt-4 text-sm font-medium">Colores</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {t.palettes.map((pl) => {
                  const on = sitePalette(t, palette).key === pl.key;
                  return (
                    <button key={pl.key} type="button" onClick={() => { setPalette(pl.key); setDirty(true); }}
                      className={cx("flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-sm", on ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold" : "border-line bg-card")}>
                      <span className="flex overflow-hidden rounded-full border border-black/10">{[pl.heroBg, pl.accent, pl.accent2].map((c) => <span key={c} className="block h-5 w-2.5" style={{ background: c }} />)}</span>{pl.label}
                    </button>
                  );
                })}
              </div>
            </Panel>

            <Panel title="Portada" defaultOpen>
              <Field label="Nombre o título">{(id) => <Input id={id} value={content.hero.title} maxLength={80} onChange={(e) => edit((c) => { c.hero.title = e.target.value; return c; })} />}</Field>
              <Field label="Frase destacada" optional>{(id) => <Input id={id} value={content.hero.tagline} maxLength={90} onChange={(e) => edit((c) => { c.hero.tagline = e.target.value; return c; })} />}</Field>
              <Field label="Texto" optional>{(id) => <Textarea id={id} value={content.hero.text} maxLength={400} className="min-h-20" onChange={(e) => edit((c) => { c.hero.text = e.target.value; return c; })} />}</Field>
              <Field label="Texto del botón">{(id) => <Input id={id} value={content.hero.cta} maxLength={40} onChange={(e) => edit((c) => { c.hero.cta = e.target.value; return c; })} />}</Field>
              <ImageField label="Imagen de portada" value={content.hero.image} kind="hero" wsId={ws.id} usage={usage.data} onUsage={() => void usage.refetch()}
                onChange={(v) => edit((c) => { c.hero.image = v; return c; })} />
            </Panel>

            <div className="pt-1 text-xs font-semibold uppercase tracking-wider text-faint">Secciones (en el orden en que aparecen)</div>
            {content.order.map((k, idx) => (
              <SectionPanel key={k} k={k} content={content} idx={idx} count={content.order.length}
                onToggle={() => edit((c) => { (c[k] as { enabled: boolean }).enabled = !(c[k] as { enabled: boolean }).enabled; return c; })}
                onMove={(d) => edit((c) => { const o = c.order; const j = idx + d; if (j < 0 || j >= o.length) return c; [o[idx], o[j]] = [o[j]!, o[idx]!]; return c; })}>
                {k === "promo" && <PromoFields content={content} edit={edit} />}
                {k === "items" && <ItemsFields content={content} edit={edit} business={business} wsId={ws.id} usage={usage.data} onUsage={() => void usage.refetch()} />}
                {k === "about" && <AboutFields content={content} edit={edit} wsId={ws.id} usage={usage.data} onUsage={() => void usage.refetch()} />}
                {k === "gallery" && <GalleryFields content={content} edit={edit} wsId={ws.id} usage={usage.data} onUsage={() => void usage.refetch()} />}
                {k === "testimonials" && <TestimonialsFields content={content} edit={edit} />}
                {k === "faq" && <FaqFields content={content} edit={edit} />}
                {k === "contact" && <ContactFields content={content} edit={edit} hasPhone={hasPhone} />}
              </SectionPanel>
            ))}

            <Panel title="Dirección de tu página">
              <SlugInput slug={slug} setSlug={(s) => { setSlug(s); setDirty(true); }} avail={slug === row.slug ? true : avail} />
              {slug !== row.slug && row.is_published && <p className="text-xs text-warn">Si cambias la dirección, el enlace anterior dejará de funcionar.</p>}
            </Panel>
            {usage.data && <p className="px-1 text-xs text-muted">Fotos usadas: <b>{usage.data.used} de {usage.data.limit}</b>. Se comprimen solas para que tu página cargue rápido.</p>}
          </fieldset>
        </div>

        <div className={cx("min-w-0 lg:sticky lg:top-4 lg:self-start", mobileTab === "edit" && "hidden lg:block")}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Vista previa</span>
            <div className="hidden gap-1 rounded-xl border border-line bg-card p-1 sm:flex">
              <button type="button" onClick={() => setDevice("phone")} className={cx("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium", device === "phone" ? "bg-ink text-paper" : "text-muted")}><Smartphone className="size-4" />Celular</button>
              <button type="button" onClick={() => setDevice("desktop")} className={cx("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium", device === "desktop" ? "bg-ink text-paper" : "text-muted")}><Laptop className="size-4" />Computadora</button>
            </div>
          </div>
          <PreviewFrame device={device} data={preview} />
        </div>
      </div>

      {!readOnly && (
        <div className="fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-3xl flex-wrap items-center justify-end gap-2 rounded-2xl border border-line bg-card/95 p-3 shadow-[var(--shadow-pop)] backdrop-blur lg:left-[296px]">
          <span className={cx("mr-auto text-sm", dirty ? "font-semibold text-warn" : "text-muted")}>{dirty ? "Tienes cambios sin guardar" : row.is_published ? "Todo guardado · publicada" : "Todo guardado · borrador"}</span>
          <Button variant="secondary" loading={busy === "save"} disabled={!!busy || !dirty} onClick={() => void save()}>Guardar</Button>
          {row.is_published
            ? <Button variant="ghost" icon={<EyeOff className="size-4" />} disabled={!!busy} onClick={() => void save(false)}>Despublicar</Button>
            : <Button variant="accent" icon={<Eye className="size-4" />} loading={busy === "publish"} disabled={!!busy} onClick={() => void save(true)}>Publicar</Button>}
        </div>
      )}
    </div>
  );
}

/** Borra del almacenamiento las fotos que ya no usa la página (después de guardar). */
async function cleanupPhotos(wsId: string, content: SiteContent) {
  const used = new Set<string>([content.hero.image, content.about.image, ...content.items.list.map((i) => i.image), ...content.gallery.images].filter((x): x is string => !!x && !x.startsWith("e:")));
  const { data } = await supabase.storage.from(SITE_BUCKET).list(wsId, { limit: 500 });
  const orphan = (data ?? []).map((o) => `${wsId}/${o.name}`).filter((p) => !used.has(p));
  if (orphan.length) await supabase.storage.from(SITE_BUCKET).remove(orphan);
}

/** Plantillas agrupadas: primero las de temporada que conviene usar este mes. */
function templateGroups(): { title: string; list: SiteTemplate[] }[] {
  const now = seasonalNow();
  const nowKeys = new Set(now.map((t) => t.key));
  return [
    { title: "De temporada ahora", list: now },
    { title: "Generales (todo el año)", list: SITE_TEMPLATES.filter((t) => !t.season) },
    { title: "Otras temporadas", list: SITE_TEMPLATES.filter((t) => t.season && !nowKeys.has(t.key)) },
  ].filter((g) => g.list.length);
}

// ------------------------------------------------------------------ visitas
function StatsCard({ wsId, published }: { wsId: string; published: boolean }) {
  const { region } = useWorkspace();
  const { data } = useQuery({
    queryKey: ["site-stats", wsId],
    queryFn: async () => unwrap<{ day: string; views: number; whatsapp: number }[]>(
      await supabase.from("site_stats").select("day, views, whatsapp").eq("workspace_id", wsId).gte("day", isoDay(-29, region.timezone)).order("day")),
    refetchInterval: 60_000,
  });
  const rows = data ?? [];
  const days = Array.from({ length: 30 }, (_, i) => isoDay(i - 29, region.timezone));
  const by = new Map(rows.map((r) => [r.day, r]));
  const sum = (from: number, k: "views" | "whatsapp") => days.slice(from).reduce((a, d) => a + (by.get(d)?.[k] ?? 0), 0);
  const max = Math.max(1, ...days.map((d) => by.get(d)?.views ?? 0));
  if (!published && !rows.length) return null;
  const stat = (label: string, v: number) => <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</div><div className="text-2xl font-semibold tabular-nums">{v}</div></div>;
  return (
    <div className="mb-4 grid gap-4 rounded-2xl border border-line bg-card px-5 py-4 sm:grid-cols-[auto_1fr] sm:items-center">
      <div className="grid grid-cols-4 gap-5 sm:gap-7">
        {stat("Visitas hoy", sum(29, "views"))}{stat("7 días", sum(23, "views"))}{stat("30 días", sum(0, "views"))}
        <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Pedidos WhatsApp</div><div className="text-2xl font-semibold tabular-nums text-ok">{sum(0, "whatsapp")}</div></div>
      </div>
      <div className="flex h-14 items-end gap-[3px]" role="img" aria-label="Visitas por día en los últimos 30 días">
        {days.map((d) => { const v = by.get(d)?.views ?? 0; return <span key={d} title={`${d}: ${v} visitas`} className="flex-1 rounded-t bg-[var(--accent)]" style={{ height: `${Math.max(4, (v / max) * 100)}%`, opacity: v ? 0.85 : 0.15 }} />; })}
      </div>
      <p className="text-xs text-muted sm:col-span-2">Se cuenta una visita por persona cada vez que abre tu página, y un pedido cada vez que alguien toca «Enviar por WhatsApp». No se guarda ningún dato de tus visitantes.</p>
    </div>
  );
}
const isoDay = (offset: number, tz: string) => {
  const d = new Date(Date.now() + offset * 864e5);
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};

// ------------------------------------------------------------------ vista previa
function PreviewFrame({ device, data }: { device: "phone" | "desktop"; data: PublicSiteData }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, []);
  const phone = device === "phone";
  const W = phone ? 390 : 1280;
  const scale = Math.min(1, w / (W + (phone ? 20 : 0)));
  const vh = typeof window !== "undefined" ? window.innerHeight : 900;
  const H = phone ? 780 : Math.round(Math.max(760, (vh - 200) / scale));
  return (
    <div ref={box} className="relative w-full" style={{ height: H * scale }}>
      <div className={cx("absolute top-0 overflow-hidden bg-white", phone ? "rounded-[38px] border-[10px] border-[#151515] shadow-xl" : "rounded-xl border border-line shadow-lg")}
        style={{ width: W + (phone ? 20 : 0), height: H, left: Math.max(0, (w - (W + (phone ? 20 : 0)) * scale) / 2), transform: `scale(${scale})`, transformOrigin: "top left" }}>
        <div data-site-scroll className="h-full overflow-y-auto overscroll-contain [scrollbar-width:thin]"><SiteRenderer data={data} preview /></div>
      </div>
    </div>
  );
}

function TemplateThumb({ template, business }: { template: string; business: SiteBusiness }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setScale(el.clientWidth / 1200)); ro.observe(el); return () => ro.disconnect(); }, []);
  const data: PublicSiteData = useMemo(() => {
    const c = defaultContent(business, template);
    c.items.list = [
      { ...newItem(), name: "Servicio de ejemplo", description: "Así se verán tus servicios.", price: 1500, unit: "por evento" },
      { ...newItem(), name: "Paquete de ejemplo", description: "Con precio, descuento e IVA.", price: 3200, discountType: "pct", discount: 10 },
      { ...newItem(), name: "Producto de ejemplo", description: "O precio a consultar.", price: null },
    ];
    return { template, palette: null, content: c, business };
  }, [template, business]);
  return (
    <div ref={box} className="pointer-events-none relative h-52 select-none overflow-hidden" aria-hidden>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: 1200, transform: `scale(${scale})` }}><SiteRenderer data={data} preview /></div>
    </div>
  );
}

// ------------------------------------------------------------------ piezas del editor
function Panel({ title, children, defaultOpen, right }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-2 text-left font-semibold" aria-expanded={open}>
          <ChevronDown className={cx("size-4 shrink-0 text-muted transition", !open && "-rotate-90")} /><span className="truncate">{title}</span>
        </button>
        {right}
      </div>
      {open && <div className="space-y-4 border-t border-line px-4 py-4">{children}</div>}
    </Card>
  );
}

function SectionPanel({ k, content, idx, count, onToggle, onMove, children }: { k: SectionKey; content: SiteContent; idx: number; count: number; onToggle: () => void; onMove: (d: number) => void; children: ReactNode }) {
  const enabled = (content[k] as { enabled: boolean }).enabled;
  const shows = sectionVisible(content, k);
  return (
    <Panel title={<span className={cx(!enabled && "text-muted line-through decoration-1")}>{SECTION_LABELS[k]}{enabled && !shows && <span className="ml-2 text-xs font-normal text-warn no-underline">· vacía, no se muestra</span>}</span>}
      right={<span className="flex shrink-0 items-center gap-0.5">
        <button type="button" onClick={() => onMove(-1)} disabled={idx === 0} className="rounded-lg p-1.5 text-muted hover:bg-ink/5 disabled:opacity-30" aria-label="Subir sección"><ArrowUp className="size-4" /></button>
        <button type="button" onClick={() => onMove(1)} disabled={idx === count - 1} className="rounded-lg p-1.5 text-muted hover:bg-ink/5 disabled:opacity-30" aria-label="Bajar sección"><ArrowDown className="size-4" /></button>
        <button type="button" onClick={onToggle} className={cx("ml-1 rounded-lg p-1.5 hover:bg-ink/5", enabled ? "text-[var(--accent)]" : "text-faint")} aria-label={enabled ? "Ocultar sección" : "Mostrar sección"} title={enabled ? "Visible" : "Oculta"}>{enabled ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</button>
      </span>}>
      {children}
    </Panel>
  );
}

type Edit = (fn: (c: SiteContent) => SiteContent) => void;
type Usage = { used: number; limit: number } | null | undefined;

function ImageField({ label, value, kind, wsId, usage, onUsage, onChange, compact }: { label: string; value: string | null; kind: keyof typeof MAX_SIDE; wsId: string; usage: Usage; onUsage: () => void; onChange: (v: string | null) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const url = imageUrl(value);
  async function pick(file: File) {
    setErr(null); setBusy(true);
    try { onChange(await uploadSitePhoto(wsId, file, kind, usage)); onUsage(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div>
      {!compact && <div className="mb-1.5 text-sm font-medium">{label}</div>}
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => input.current?.click()} className={cx("relative grid shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-paper text-muted hover:border-[var(--accent)]", compact ? "size-16" : "h-20 w-28")} aria-label={`${url ? "Cambiar" : "Subir"} ${label}`}>
          {busy ? <Loader2 className="size-5 animate-spin" /> : url ? <img src={url} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5" />}
        </button>
        <div className="flex flex-col items-start gap-1 text-sm">
          <button type="button" onClick={() => input.current?.click()} className="font-semibold text-[var(--accent)]">{url ? "Cambiar foto" : "Subir foto"}</button>
          {url && <button type="button" onClick={() => onChange(null)} className="text-muted hover:text-danger">Quitar</button>}
        </div>
      </div>
      {err && <p className="mt-1.5 text-xs text-danger">{err}</p>}
    </div>
  );
}

async function uploadSitePhoto(wsId: string, file: File, kind: keyof typeof MAX_SIDE, usage: Usage) {
  if (usage && usage.used >= usage.limit) throw new Error(`Llegaste al límite de ${usage.limit} fotos. Quita alguna y guarda para liberar espacio.`);
  const blob = await compressImage(file, MAX_SIDE[kind], kind === "hero" ? 0.72 : 0.68);
  const path = `${wsId}/${uid()}.webp`;
  const { error } = await supabase.storage.from(SITE_BUCKET).upload(path, blob, { contentType: "image/webp", cacheControl: "604800" });
  if (error) throw new Error(/row-level|policy/i.test(error.message) ? "Llegaste al límite de fotos de tu plan. Quita alguna y guarda." : error.message.includes("exceeded") ? "La imagen es demasiado grande." : "No se pudo subir la foto.");
  return path;
}

function PromoFields({ content, edit }: { content: SiteContent; edit: Edit }) {
  return <>
    <Field label="Título">{(id) => <Input id={id} value={content.promo.title} maxLength={90} onChange={(e) => edit((c) => { c.promo.title = e.target.value; return c; })} placeholder="Ej. 15% de descuento en diciembre" />}</Field>
    <Field label="Detalle" optional>{(id) => <Textarea id={id} value={content.promo.text} maxLength={400} className="min-h-20" onChange={(e) => edit((c) => { c.promo.text = e.target.value; return c; })} />}</Field>
    <Field label="Válido hasta" optional hint="Al pasar esta fecha la promoción se oculta sola.">{(id) => <Input id={id} type="date" value={content.promo.ends_on ?? ""} onChange={(e) => edit((c) => { c.promo.ends_on = e.target.value || null; return c; })} />}</Field>
  </>;
}

function ItemsFields({ content, edit, business, wsId, usage, onUsage }: { content: SiteContent; edit: Edit; business: SiteBusiness; wsId: string; usage: Usage; onUsage: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const list = content.items.list;
  const money = (n: number) => formatMoney(n, business.currency, business.locale);
  return <>
    <Field label="Título de la sección">{(id) => <Input id={id} value={content.items.title} maxLength={80} onChange={(e) => edit((c) => { c.items.title = e.target.value; return c; })} />}</Field>
    <Field label="Texto" optional>{(id) => <Textarea id={id} value={content.items.text} maxLength={300} className="min-h-16" onChange={(e) => edit((c) => { c.items.text = e.target.value; return c; })} />}</Field>
    <div className="space-y-2">
      {list.map((it, k) => {
        const fp = finalPrice(it);
        return (
          <div key={it.id} className="rounded-xl border border-line">
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-paper">{imageUrl(it.image) ? <img src={imageUrl(it.image)!} alt="" className="size-full object-cover" /> : <ImagePlus className="size-4 text-faint" />}</span>
              <button type="button" onClick={() => setOpen(open === it.id ? null : it.id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-semibold">{it.name || "Sin nombre"}</span>
                <span className="block truncate text-xs text-muted">{fp == null ? "A consultar" : `${money(fp)}${it.unit ? ` ${it.unit}` : ""}${TAX_LABEL[it.tax] ? ` · ${TAX_LABEL[it.tax]}` : ""}${hasDiscount(it) ? " · con descuento" : ""}`}</span>
              </button>
              <button type="button" onClick={() => edit((c) => { const l = c.items.list; if (k > 0) [l[k - 1], l[k]] = [l[k]!, l[k - 1]!]; return c; })} disabled={k === 0} className="rounded-lg p-1.5 text-muted hover:bg-ink/5 disabled:opacity-30" aria-label="Subir"><ArrowUp className="size-4" /></button>
              <button type="button" onClick={() => setOpen(open === it.id ? null : it.id)} className="rounded-lg p-1.5 text-muted hover:bg-ink/5" aria-label="Editar"><Pencil className="size-4" /></button>
            </div>
            {open === it.id && (
              <div className="space-y-3 border-t border-line px-3 py-3">
                <Field label="Nombre">{(id) => <Input id={id} value={it.name} maxLength={90} onChange={(e) => edit((c) => { c.items.list[k]!.name = e.target.value; return c; })} />}</Field>
                <Field label="Descripción" optional>{(id) => <Textarea id={id} value={it.description} maxLength={500} className="min-h-16" onChange={(e) => edit((c) => { c.items.list[k]!.description = e.target.value; return c; })} />}</Field>
                <Field label="Categoría" optional hint="Si usas varias, tus clientes podrán filtrar.">{(id) => <Input id={id} value={it.category} maxLength={40} onChange={(e) => edit((c) => { c.items.list[k]!.category = e.target.value; return c; })} placeholder="Ej. Decoración" />}</Field>
                <ImageField label="Foto" value={it.image} kind="item" wsId={wsId} usage={usage} onUsage={onUsage} onChange={(v) => edit((c) => { c.items.list[k]!.image = v; return c; })} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Precio" hint="Vacío = a consultar">{(id) => <Input id={id} type="number" min={0} step="0.01" inputMode="decimal" value={it.price ?? ""} onChange={(e) => edit((c) => { c.items.list[k]!.price = e.target.value === "" ? null : Math.max(0, Number(e.target.value)); return c; })} />}</Field>
                  <Field label="Unidad" optional>{(id) => <Input id={id} value={it.unit} maxLength={30} onChange={(e) => edit((c) => { c.items.list[k]!.unit = e.target.value; return c; })} placeholder="por persona" />}</Field>
                </div>
                {it.price != null && <>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Descuento">{(id) => (
                      <Select id={id} value={it.discountType} onChange={(e) => edit((c) => { c.items.list[k]!.discountType = e.target.value as DiscountType; return c; })}>
                        <option value="none">Sin descuento</option><option value="pct">Porcentaje (%)</option><option value="amount">Monto ({business.currency})</option>
                      </Select>)}</Field>
                    {it.discountType !== "none" && <Field label={it.discountType === "pct" ? "Porcentaje" : "Monto"}>{(id) => <Input id={id} type="number" min={0} max={it.discountType === "pct" ? 100 : undefined} step="0.01" value={it.discount || ""} onChange={(e) => edit((c) => { c.items.list[k]!.discount = Math.max(0, Number(e.target.value) || 0); return c; })} />}</Field>}
                  </div>
                  <Field label="IVA">{(id) => (
                    <Select id={id} value={it.tax} onChange={(e) => edit((c) => { c.items.list[k]!.tax = e.target.value as TaxMode; return c; })}>
                      <option value="plus">Precio + IVA ({business.tax_rate}%)</option><option value="included">IVA incluido</option><option value="none">No mostrar IVA</option>
                    </Select>)}</Field>
                  <p className="rounded-lg bg-paper px-3 py-2 text-xs text-muted">Se verá: {hasDiscount(it) && <s className="mr-1">{money(it.price)}</s>}<b className="text-ink">{money(fp ?? 0)}</b>{it.unit ? ` ${it.unit}` : ""}{TAX_LABEL[it.tax] ? ` · ${TAX_LABEL[it.tax]}` : ""}</p>
                </>}
                <div className="flex justify-between">
                  <button type="button" onClick={() => edit((c) => { const copy = { ...structuredClone(c.items.list[k]!), id: uid(), name: `${c.items.list[k]!.name} (copia)`.slice(0, 90) }; c.items.list.splice(k + 1, 0, copy); return c; })} className="text-sm font-semibold text-[var(--accent)]">Duplicar</button>
                  <button type="button" onClick={() => { if (confirm(`¿Quitar «${it.name || "este elemento"}» de tu página?`)) edit((c) => { c.items.list.splice(k, 1); return c; }); }} className="flex items-center gap-1 text-sm text-muted hover:text-danger"><Trash2 className="size-3.5" />Quitar</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => { const n = newItem(); edit((c) => { c.items.list.push(n); return c; }); setOpen(n.id); }}>Agregar</Button>
      <Button type="button" size="sm" variant="ghost" icon={<PackagePlus className="size-3.5" />} onClick={() => setImporting(true)}>Traer de mi catálogo</Button>
    </div>
    {importing && <ImportDialog wsId={wsId} business={business} onClose={() => setImporting(false)} onImport={(items) => { edit((c) => { c.items.list.push(...items); return c; }); setImporting(false); }} />}
  </>;
}

interface Importable { key: string; source: string; name: string; description: string | null; price: number; unit: string; category: string | null; image_path: string | null }
function ImportDialog({ wsId, business, onClose, onImport }: { wsId: string; business: SiteBusiness; onClose: () => void; onImport: (items: SiteItem[]) => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ["site-importables", wsId],
    queryFn: async () => {
      const [cat, pkg, res] = await Promise.all([
        supabase.from("catalog_items").select("id, name, description, price, unit, category, image_path").eq("workspace_id", wsId).eq("is_active", true).order("name"),
        supabase.from("packages").select("id, name, description, price, image_path").eq("workspace_id", wsId).eq("is_active", true).order("name"),
        supabase.from("resources").select("id, name, description, rent_price, unit, category, image_path").eq("workspace_id", wsId).eq("is_active", true).order("name"),
      ]);
      const out: Importable[] = [];
      for (const r of cat.data ?? []) out.push({ key: `c${r.id}`, source: "Catálogo", name: r.name, description: r.description, price: Number(r.price), unit: r.unit, category: r.category, image_path: r.image_path });
      for (const r of pkg.data ?? []) out.push({ key: `p${r.id}`, source: "Paquetes", name: r.name, description: r.description, price: Number(r.price), unit: "", category: "Paquetes", image_path: r.image_path });
      for (const r of res.data ?? []) out.push({ key: `r${r.id}`, source: "Inventario", name: r.name, description: r.description, price: Number(r.rent_price), unit: r.unit, category: r.category, image_path: r.image_path });
      return out;
    },
  });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const unitLabel = (u: string) => !u || u === "unidad" ? "c/u" : u.startsWith("por ") ? u : `por ${u}`;
  const rows = data ?? [];
  return (
    <Dialog open onClose={onClose} title="Traer de mi catálogo" wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="accent" disabled={!sel.size} onClick={() => onImport(rows.filter((r) => sel.has(r.key)).map((r) => ({
          ...newItem(), name: r.name.slice(0, 90), description: (r.description ?? "").slice(0, 500), price: r.price > 0 ? r.price : null, unit: unitLabel(r.unit),
          category: (r.category ?? "").slice(0, 40), image: r.image_path ? `e:${r.image_path}` : null, tax: "plus" as TaxMode,
        })))}>Agregar {sel.size || ""}</Button></>}>
      {isLoading ? <Spinner /> : !rows.length ? <p className="text-sm text-muted">Aún no tienes artículos en tu catálogo, paquetes o inventario. Puedes agregarlos a mano con <b>Agregar</b>.</p> : (
        <>
          <p className="mb-3 text-sm text-muted">Se copian el nombre, la descripción, la foto y el precio (sin IVA). Después puedes cambiar lo que quieras.</p>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {rows.map((r) => (
              <li key={r.key}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                  <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={sel.has(r.key)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(r.key); else n.delete(r.key); return n; })} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{r.name}</span><span className="block text-xs text-muted">{r.source}{r.category ? ` · ${r.category}` : ""}</span></span>
                  <span className="text-sm tabular-nums">{r.price > 0 ? formatMoney(r.price, business.currency, business.locale) : "—"}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}

function AboutFields({ content, edit, wsId, usage, onUsage }: { content: SiteContent; edit: Edit; wsId: string; usage: Usage; onUsage: () => void }) {
  return <>
    <Field label="Título">{(id) => <Input id={id} value={content.about.title} maxLength={80} onChange={(e) => edit((c) => { c.about.title = e.target.value; return c; })} />}</Field>
    <Field label="Texto">{(id) => <Textarea id={id} value={content.about.text} maxLength={1500} className="min-h-28" onChange={(e) => edit((c) => { c.about.text = e.target.value; return c; })} placeholder="Cuenta quiénes son, desde cuándo trabajan y qué los hace diferentes." />}</Field>
    <ImageField label="Foto" value={content.about.image} kind="about" wsId={wsId} usage={usage} onUsage={onUsage} onChange={(v) => edit((c) => { c.about.image = v; return c; })} />
    <div>
      <div className="mb-1.5 text-sm font-medium">Puntos destacados <span className="font-normal text-muted">(opcional)</span></div>
      <div className="space-y-2">
        {content.about.highlights.map((h, k) => (
          <div key={k} className="flex gap-2">
            <Input value={h} maxLength={80} onChange={(e) => edit((c) => { c.about.highlights[k] = e.target.value; return c; })} placeholder="Ej. Montaje y desmontaje incluido" />
            <button type="button" onClick={() => edit((c) => { c.about.highlights.splice(k, 1); return c; })} className="rounded-lg px-2 text-muted hover:text-danger" aria-label="Quitar"><X className="size-4" /></button>
          </div>
        ))}
        {content.about.highlights.length < 8 && <button type="button" onClick={() => edit((c) => { c.about.highlights.push(""); return c; })} className="text-sm font-semibold text-[var(--accent)]">+ Agregar punto</button>}
      </div>
    </div>
  </>;
}

function GalleryFields({ content, edit, wsId, usage, onUsage }: { content: SiteContent; edit: Edit; wsId: string; usage: Usage; onUsage: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  async function add(files: File[]) {
    setErr(null);
    let u = usage ? { ...usage } : null;
    for (const f of files) {
      setBusy((b) => b + 1);
      try { const path = await uploadSitePhoto(wsId, f, "gallery", u); if (u) u.used++; edit((c) => { c.gallery.images.push(path); return c; }); }
      catch (e) { setErr((e as Error).message); setBusy((b) => b - 1); break; }
      setBusy((b) => b - 1);
    }
    onUsage();
  }
  return <>
    <Field label="Título">{(id) => <Input id={id} value={content.gallery.title} maxLength={80} onChange={(e) => edit((c) => { c.gallery.title = e.target.value; return c; })} />}</Field>
    <Field label="Texto" optional>{(id) => <Input id={id} value={content.gallery.text} maxLength={200} onChange={(e) => edit((c) => { c.gallery.text = e.target.value; return c; })} />}</Field>
    <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) void add(fs); }} />
    <div className="grid grid-cols-4 gap-2">
      {content.gallery.images.map((ref, k) => (
        <div key={ref} className="group relative aspect-square overflow-hidden rounded-lg bg-paper">
          <img src={imageUrl(ref)!} alt="" className="size-full object-cover" />
          <div className="absolute inset-x-1 bottom-1 flex justify-between">
            <button type="button" onClick={() => edit((c) => { const l = c.gallery.images; if (k > 0) [l[k - 1], l[k]] = [l[k]!, l[k - 1]!]; return c; })} disabled={k === 0} className="grid size-6 place-items-center rounded-md bg-black/60 text-white disabled:opacity-0" aria-label="Mover antes"><ArrowUp className="size-3 -rotate-90" /></button>
            <button type="button" onClick={() => edit((c) => { c.gallery.images.splice(k, 1); return c; })} className="grid size-6 place-items-center rounded-md bg-black/60 text-white" aria-label="Quitar foto"><Trash2 className="size-3" /></button>
          </div>
        </div>
      ))}
      <button type="button" onClick={() => input.current?.click()} className="grid aspect-square place-items-center rounded-lg border border-dashed border-line-strong text-muted hover:border-[var(--accent)]" aria-label="Agregar fotos">
        {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
      </button>
    </div>
    {err && <p className="text-xs text-danger">{err}</p>}
  </>;
}

function TestimonialsFields({ content, edit }: { content: SiteContent; edit: Edit }) {
  return <>
    <Field label="Título">{(id) => <Input id={id} value={content.testimonials.title} maxLength={80} onChange={(e) => edit((c) => { c.testimonials.title = e.target.value; return c; })} />}</Field>
    <p className="rounded-lg bg-paper px-3 py-2 text-xs text-muted">Usa solo comentarios reales de tus clientes (con su permiso).</p>
    {content.testimonials.list.map((x, k) => (
      <div key={x.id} className="space-y-2 rounded-xl border border-line p-3">
        <div className="grid grid-cols-2 gap-2">
          <Input value={x.name} maxLength={60} placeholder="Nombre" onChange={(e) => edit((c) => { c.testimonials.list[k]!.name = e.target.value; return c; })} aria-label="Nombre" />
          <Input value={x.event} maxLength={60} placeholder="Evento (opcional)" onChange={(e) => edit((c) => { c.testimonials.list[k]!.event = e.target.value; return c; })} aria-label="Evento" />
        </div>
        <Textarea value={x.text} maxLength={500} className="min-h-16" placeholder="Comentario" onChange={(e) => edit((c) => { c.testimonials.list[k]!.text = e.target.value; return c; })} aria-label="Comentario" />
        <button type="button" onClick={() => edit((c) => { c.testimonials.list.splice(k, 1); return c; })} className="text-sm text-muted hover:text-danger">Quitar</button>
      </div>
    ))}
    <button type="button" onClick={() => edit((c) => { c.testimonials.list.push({ id: uid(), name: "", event: "", text: "" }); return c; })} className="text-sm font-semibold text-[var(--accent)]">+ Agregar testimonio</button>
  </>;
}

function FaqFields({ content, edit }: { content: SiteContent; edit: Edit }) {
  return <>
    <Field label="Título">{(id) => <Input id={id} value={content.faq.title} maxLength={80} onChange={(e) => edit((c) => { c.faq.title = e.target.value; return c; })} />}</Field>
    {content.faq.list.map((x, k) => (
      <div key={x.id} className="space-y-2 rounded-xl border border-line p-3">
        <Input value={x.q} maxLength={140} placeholder="Pregunta (ej. ¿Con cuánto anticipo reservo?)" onChange={(e) => edit((c) => { c.faq.list[k]!.q = e.target.value; return c; })} aria-label="Pregunta" />
        <Textarea value={x.a} maxLength={600} className="min-h-16" placeholder="Respuesta" onChange={(e) => edit((c) => { c.faq.list[k]!.a = e.target.value; return c; })} aria-label="Respuesta" />
        <button type="button" onClick={() => edit((c) => { c.faq.list.splice(k, 1); return c; })} className="text-sm text-muted hover:text-danger">Quitar</button>
      </div>
    ))}
    <button type="button" onClick={() => edit((c) => { c.faq.list.push({ id: uid(), q: "", a: "" }); return c; })} className="text-sm font-semibold text-[var(--accent)]">+ Agregar pregunta</button>
  </>;
}

function ContactFields({ content, edit, hasPhone }: { content: SiteContent; edit: Edit; hasPhone: boolean }) {
  const f = (k: keyof SiteContent["contact"], label: string, opts: { ph?: string; max?: number; area?: boolean; hint?: string; required?: boolean } = {}) => (
    <Field label={label} optional={!opts.required} hint={opts.hint}>{(id) => opts.area
      ? <Textarea id={id} value={String(content.contact[k])} maxLength={opts.max ?? 300} className="min-h-16" placeholder={opts.ph} onChange={(e) => edit((c) => { (c.contact[k] as string) = e.target.value; return c; })} />
      : <Input id={id} value={String(content.contact[k])} maxLength={opts.max ?? 120} placeholder={opts.ph} onChange={(e) => edit((c) => { (c.contact[k] as string) = e.target.value; return c; })} />}</Field>
  );
  return <>
    {!hasPhone && <Alert tone="warn">Escribe tu WhatsApp: ahí te llegan los pedidos de tu página.</Alert>}
    {f("whatsapp", "WhatsApp", { ph: "8888 8888", max: 30, required: true, hint: "Número donde recibirás los pedidos. Si es de otro país, incluye el código (ej. +506…)." })}
    {f("title", "Título de la sección", { max: 80 })}
    {f("text", "Texto", { area: true })}
    {f("phone", "Teléfono", { max: 30 })}
    {f("email", "Correo", { max: 120 })}
    {f("address", "Dirección", { area: true, max: 200 })}
    {f("map_url", "Enlace de Google Maps", { ph: "https://maps.google.com/…", max: 500, hint: "Si lo dejas vacío, se busca tu dirección en el mapa." })}
    {f("hours", "Horario", { area: true, max: 200, ph: "Lunes a sábado, 8:00 a. m. a 6:00 p. m." })}
    <div className="grid grid-cols-3 gap-2">
      {f("instagram", "Instagram", { ph: "@usuario", max: 120 })}
      {f("facebook", "Facebook", { ph: "página", max: 200 })}
      {f("tiktok", "TikTok", { ph: "@usuario", max: 120 })}
    </div>
  </>;
}


