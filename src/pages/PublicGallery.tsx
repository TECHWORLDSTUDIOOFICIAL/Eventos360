import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { ChevronLeft, ChevronRight, Download, ExternalLink, Heart, Lock, MessageCircle, MessageSquare, Play, Printer, Send, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { publicMediaUrl } from "@/lib/events";
import { waNumber } from "@/lib/pro";
import { downloadPhoto } from "@/lib/photo";
import { LINK_KINDS, galleryUrl } from "@/lib/galleries";
import { Alert, Button, Input, Spinner, Textarea, cx } from "@/components/ui";
import PublicPrintCart, { type PrintProductPub } from "./PublicPrintCart";

interface PubPhoto { id: string; section: string | null; w: number; h: number; v: number; name: string }
interface PubData {
  status: "ok" | "pin" | "unavailable";
  business?: { name: string; phone: string | null; logo_path: string | null; brand_color?: string | null; locale: string; timezone: string };
  gallery?: { title: string; message: string | null; allow_download: boolean; watermark: boolean; selection_limit: number | null; expires_at: string; links: { label: string; url: string; kind: string }[]; cover_photo_id: string | null; submitted_at: string | null };
  base?: string; photos?: PubPhoto[]; favorites?: string[]; comments?: { photo_id: string; visitor: string; body: string; at: string }[];
}

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};

/** Galería del cliente: ver, elegir favoritas, comentar y descargar (sin cuenta). */
export default function PublicGallery() {
  const { token = "" } = useParams();
  const [pin, setPin] = useState(() => store.get(`e360:gpin:${token}`) ?? "");
  const [visitor, setVisitor] = useState(() => store.get("e360:visitor") ?? "");
  const [data, setData] = useState<PubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [pinError, setPinError] = useState<string | null>(null);
  const [favs, setFavs] = useState<Set<string>>(new Set());
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [askName, setAskName] = useState<null | (() => void)>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger" | "info"; text: string } | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [prints, setPrints] = useState<PrintProductPub[]>([]);
  const [cart, setCart] = useState(false);

  const load = useCallback(async (p = pin, v = visitor) => {
    const { data: d, error } = await supabase.rpc("public_gallery", { p_token: token, p_pin: p || null, p_visitor: v || null });
    setLoading(false);
    if (error) { setPinError(error.message); return; }
    const res = d as PubData;
    setData(res);
    if (res.status === "ok") {
      setFavs(new Set(res.favorites ?? [])); if (p) store.set(`e360:gpin:${token}`, p);
      void supabase.rpc("public_gallery_prints", { p_token: token, p_pin: p || null }).then(({ data: pr }) => setPrints((pr as PrintProductPub[] | null) ?? []));
    }
    return res;
  }, [token, pin, visitor]);
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (data?.gallery) document.title = `${data.gallery.title} · ${data.business?.name ?? ""}`; }, [data]);

  const photos = data?.photos ?? [];
  const list = useMemo(() => (onlyFavs ? photos.filter((p) => favs.has(p.id)) : photos), [photos, favs, onlyFavs]);
  const sections = useMemo(() => [...new Set(list.map((p) => p.section ?? ""))], [list]);

  if (loading) return <div className="grid min-h-dvh place-items-center bg-paper"><Spinner /></div>;
  if (!data || data.status === "unavailable") return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4 text-center">
      <div><h1 className="font-display text-3xl font-semibold">Galería no disponible</h1><p className="mt-2 text-muted">El enlace no es válido o la galería ya venció. Escribe a tu fotógrafo si necesitas tus fotos.</p></div>
    </div>
  );
  const b = data.business!;
  const logo = publicMediaUrl(b.logo_path);
  const accent = b.brand_color || "#1f2937";
  if (data.status === "pin") {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper px-4" style={{ ["--accent" as string]: accent }}>
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); setPinError(null); void load(pin).then((r) => { if (r?.status === "pin") setPinError("PIN incorrecto."); }); }} className="w-full max-w-sm rounded-2xl border border-line bg-card p-6 text-center shadow-sm">
          {logo ? <img src={logo} alt="" className="mx-auto mb-3 size-16 rounded-xl object-contain" /> : <Lock className="mx-auto mb-3 size-8 text-muted" />}
          <h1 className="font-display text-2xl font-semibold">{b.name}</h1>
          <p className="mt-1 text-sm text-muted">Esta galería es privada. Escribe el PIN que te enviaron.</p>
          <Input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={6} placeholder="PIN" className="mt-4 text-center text-lg tracking-[0.4em]" aria-label="PIN" autoFocus />
          {pinError && <p className="mt-2 text-sm text-danger">{pinError}</p>}
          <Button type="submit" variant="accent" className="mt-4 w-full">Ver mis fotos</Button>
        </form>
      </div>
    );
  }
  const g = data.gallery!;
  const url = (p: PubPhoto, thumb = false) => galleryUrl(`${data.base}/${thumb ? "t/" : ""}${p.id}.jpg`, p.v);
  const cover = photos.find((p) => p.id === g.cover_photo_id) ?? photos[0];
  const wm = g.watermark ? { text: b.name, logo } : null;
  const until = new Intl.DateTimeFormat(b.locale, { timeZone: b.timezone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(g.expires_at));

  function withName(fn: () => void) { if (visitor.trim().length >= 2) fn(); else setAskName(() => fn); }
  async function toggleFav(p: PubPhoto) {
    withName(async () => {
      const on = !favs.has(p.id);
      setFavs((s) => { const n = new Set(s); if (on) n.add(p.id); else n.delete(p.id); return n; });
      const { data: r } = await supabase.rpc("public_gallery_favorite", { p_token: token, p_pin: pin || null, p_visitor: store.get("e360:visitor") ?? visitor, p_photo: p.id, p_on: on });
      const res = r as { ok: boolean; message?: string } | null;
      if (!res?.ok) { setFavs((s) => { const n = new Set(s); if (on) n.delete(p.id); else n.add(p.id); return n; }); setMsg({ tone: "danger", text: res?.message ?? "No se pudo guardar." }); }
    });
  }
  async function submitSelection() {
    withName(async () => {
      const { data: r } = await supabase.rpc("public_gallery_submit", { p_token: token, p_pin: pin || null, p_visitor: store.get("e360:visitor") ?? visitor });
      const res = r as { ok: boolean; message?: string; count?: number } | null;
      setMsg(res?.ok ? { tone: "ok", text: `¡Listo! Enviaste tu selección de ${res.count} fotos al fotógrafo.` } : { tone: "danger", text: res?.message ?? "No se pudo enviar." });
    });
  }
  async function download(ps: PubPhoto[]) {
    try {
      for (let i = 0; i < ps.length; i++) {
        setDownloading(`Descargando ${i + 1} de ${ps.length}…`);
        await downloadPhoto(url(ps[i]!), ps[i]!.name, wm);
        if (ps.length > 1) await new Promise((r) => setTimeout(r, 350));
      }
      void supabase.rpc("public_gallery_download", { p_token: token, p_pin: pin || null, p_count: ps.length });
    } catch { setMsg({ tone: "danger", text: "No se pudo descargar. Intenta de nuevo." }); }
    setDownloading(null);
  }
  const current = open !== null ? list[open] : null;

  return (
    <div className="min-h-dvh bg-[#faf9f7]" style={{ ["--accent" as string]: accent }} onContextMenu={(e) => { if (!g.allow_download && (e.target as HTMLElement).tagName === "IMG") e.preventDefault(); }}>
      {cover && (
        <header className="relative h-[62vh] min-h-80 overflow-hidden bg-ink">
          <img src={url(cover)} alt="" className="absolute inset-0 size-full object-cover opacity-80" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-8 text-white sm:px-6">
            {logo && <img src={logo} alt="" className="mb-3 size-12 rounded-lg bg-white/90 object-contain p-1" />}
            <h1 className="font-display text-4xl font-semibold leading-tight sm:text-5xl">{g.title}</h1>
            <p className="mt-1 text-sm text-white/85">{b.name} · {photos.length} fotos · disponible hasta el {until}</p>
          </div>
        </header>
      )}
      <div className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3 sm:px-6">
          <button onClick={() => setOnlyFavs(false)} className={cx("rounded-full px-3 py-1.5 text-sm font-semibold", !onlyFavs ? "bg-ink text-white" : "text-muted")}>Todas</button>
          <button onClick={() => setOnlyFavs(true)} className={cx("inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold", onlyFavs ? "bg-ink text-white" : "text-muted")}><Heart className="size-4" />Favoritas {favs.size}{g.selection_limit ? ` de ${g.selection_limit}` : ""}</button>
          <span className="flex-1" />
          {favs.size > 0 && <Button size="sm" variant="accent" icon={<Send className="size-4" />} onClick={() => void submitSelection()}>Enviar selección</Button>}
          {g.allow_download && favs.size > 0 && <Button size="sm" variant="secondary" icon={<Download className="size-4" />} disabled={!!downloading} onClick={() => void download(photos.filter((p) => favs.has(p.id)))}>Descargar favoritas</Button>}
          {prints.length > 0 && <Button size="sm" variant="secondary" icon={<Printer className="size-4" />}
            onClick={() => (favs.size ? setCart(true) : setMsg({ tone: "info", text: "Marca con ♥ las fotos que quieres imprimir y vuelve a tocar “Pedir impresiones”." }))}>Pedir impresiones</Button>}
        </div>
      </div>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {msg && <Alert tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Alert>}
        {downloading && <Alert tone="info">{downloading}</Alert>}
        {g.message && <p className="mx-auto max-w-2xl whitespace-pre-line text-center text-[15px] text-muted">{g.message}</p>}
        {g.links.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            {g.links.map((l, i) => (
              <a key={i} href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold shadow-sm hover:border-[var(--accent)]">
                {l.kind === "youtube" || l.kind === "vimeo" ? <Play className="size-4 text-[var(--accent)]" /> : <ExternalLink className="size-4 text-[var(--accent)]" />}{l.label}<span className="text-xs font-normal text-muted">{LINK_KINDS[l.kind]?.label}</span>
              </a>
            ))}
          </div>
        )}
        {g.selection_limit && <p className="text-center text-sm text-muted">Marca con ♥ tus favoritas (hasta {g.selection_limit}) y toca “Enviar selección” cuando termines.</p>}
        {onlyFavs && !list.length && <p className="py-10 text-center text-muted">Aún no marcas favoritas. Toca el ♥ en las fotos que más te gusten.</p>}
        {sections.map((s) => (
          <section key={s || "_"}>
            {s && <h2 className="mb-3 font-display text-2xl font-semibold">{s}</h2>}
            <div className="columns-2 gap-2 sm:columns-3 lg:columns-4">
              {list.filter((p) => (p.section ?? "") === s).map((p) => (
                <div key={p.id} className="group relative mb-2 break-inside-avoid overflow-hidden rounded-lg bg-line/40">
                  <img src={url(p, true)} alt="" loading="lazy" style={{ aspectRatio: `${p.w} / ${p.h}` }} className="w-full cursor-zoom-in object-cover" onClick={() => setOpen(list.indexOf(p))} draggable={g.allow_download} />
                  {g.watermark && <Watermark name={b.name} logo={logo} small />}
                  <button onClick={() => void toggleFav(p)} className="absolute right-1.5 top-1.5 grid size-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm" aria-label={favs.has(p.id) ? "Quitar de favoritas" : "Marcar como favorita"}>
                    <Heart className={cx("size-5", favs.has(p.id) && "fill-[#ff4d6d] text-[#ff4d6d]")} /></button>
                </div>
              ))}
            </div>
          </section>
        ))}
        <footer className="flex flex-col items-center gap-2 py-8 text-center text-xs text-muted">
          <span>Las fotos estarán disponibles hasta el {until}. {g.allow_download ? "Descárgalas antes de esa fecha." : ""}</span>
          {b.phone && <a href={`https://wa.me/${waNumber(b.phone)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-ink"><MessageCircle className="size-4 text-[#1f8b4c]" />Escribir a {b.name}</a>}
        </footer>
      </main>

      {current && (
        <Lightbox photo={current} src={url(current)} index={open!} total={list.length} fav={favs.has(current.id)} watermark={g.watermark ? { name: b.name, logo } : null}
          canDownload={g.allow_download} comments={(data.comments ?? []).filter((c) => c.photo_id === current.id)}
          onClose={() => setOpen(null)} onPrev={() => setOpen((i) => (i! > 0 ? i! - 1 : i))} onNext={() => setOpen((i) => (i! < list.length - 1 ? i! + 1 : i))}
          onFav={() => void toggleFav(current)} onDownload={() => void download([current])}
          onComment={(body) => new Promise<void>((resolve) => withName(async () => {
            const { data: r } = await supabase.rpc("public_gallery_comment", { p_token: token, p_pin: pin || null, p_visitor: store.get("e360:visitor") ?? visitor, p_photo: current.id, p_body: body });
            const res = r as { ok: boolean; message?: string } | null;
            if (res?.ok) await load(pin, store.get("e360:visitor") ?? visitor); else setMsg({ tone: "danger", text: res?.message ?? "No se pudo enviar." });
            resolve();
          }))} />
      )}
      {cart && prints.length > 0 && (
        <PublicPrintCart token={token} pin={pin} products={prints} photos={photos.filter((p) => favs.has(p.id))} locale={b.locale}
          thumb={(id) => url(photos.find((p) => p.id === id)!, true)} onClose={() => setCart(false)}
          onDone={(text) => { setCart(false); setMsg({ tone: "ok", text }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      )}
      {askName && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 px-4" role="dialog" aria-label="Identifícate">
          <form onSubmit={(e) => { e.preventDefault(); if (visitor.trim().length < 2) return; store.set("e360:visitor", visitor.trim()); const fn = askName; setAskName(null); void load(pin, visitor.trim()).then(() => fn()); }}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="font-display text-xl font-semibold">¿Cómo te llamas?</h2>
            <p className="mt-1 text-sm text-muted">Así el fotógrafo sabe qué fotos elegiste tú.</p>
            <Input value={visitor} onChange={(e) => setVisitor(e.target.value)} placeholder="Tu nombre" className="mt-3" autoFocus aria-label="Tu nombre" />
            <div className="mt-4 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setAskName(null)}>Cancelar</Button><Button type="submit" variant="accent">Continuar</Button></div>
          </form>
        </div>
      )}
    </div>
  );
}

function Watermark({ name, logo, small }: { name: string; logo: string | null; small?: boolean }) {
  return (
    <span className={cx("pointer-events-none absolute select-none opacity-60", small ? "bottom-1.5 right-1.5" : "bottom-4 right-4")}>
      {logo ? <img src={logo} alt="" className={small ? "h-6" : "h-12"} /> : <span className={cx("font-display font-semibold text-white drop-shadow", small ? "text-xs" : "text-lg")}>© {name}</span>}
    </span>
  );
}

function Lightbox({ photo, src, index, total, fav, watermark, canDownload, comments, onClose, onPrev, onNext, onFav, onDownload, onComment }: {
  photo: PubPhoto; src: string; index: number; total: number; fav: boolean; watermark: { name: string; logo: string | null } | null; canDownload: boolean;
  comments: { visitor: string; body: string }[]; onClose: () => void; onPrev: () => void; onNext: () => void; onFav: () => void; onDownload: () => void; onComment: (b: string) => Promise<void>;
}) {
  const [showComments, setShowComments] = useState(false);
  const [body, setBody] = useState("");
  const [touch, setTouch] = useState<number | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowLeft") onPrev(); if (e.key === "ArrowRight") onNext(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose, onPrev, onNext]);
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-black" role="dialog" aria-label="Foto">
      <div className="flex items-center gap-2 px-3 py-2 text-white">
        <span className="text-sm tabular-nums text-white/70">{index + 1} / {total}</span><span className="flex-1" />
        <button onClick={onFav} className="rounded-full p-2 hover:bg-white/10" aria-label={fav ? "Quitar de favoritas" : "Marcar como favorita"}><Heart className={cx("size-6", fav && "fill-[#ff4d6d] text-[#ff4d6d]")} /></button>
        <button onClick={() => setShowComments((s) => !s)} className="relative rounded-full p-2 hover:bg-white/10" aria-label="Comentarios"><MessageSquare className="size-6" />{comments.length > 0 && <span className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-white text-[10px] font-bold text-black">{comments.length}</span>}</button>
        {canDownload && <button onClick={onDownload} className="rounded-full p-2 hover:bg-white/10" aria-label="Descargar"><Download className="size-6" /></button>}
        <button onClick={onClose} className="rounded-full p-2 hover:bg-white/10" aria-label="Cerrar"><X className="size-6" /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center" onTouchStart={(e) => setTouch(e.touches[0]!.clientX)} onTouchEnd={(e) => { if (touch === null) return; const dx = e.changedTouches[0]!.clientX - touch; if (dx > 50) onPrev(); if (dx < -50) onNext(); setTouch(null); }}>
        <div className="relative max-h-full max-w-full">
          <img src={src} alt="" className="max-h-[calc(100dvh-64px)] max-w-full object-contain" draggable={canDownload} />
          {watermark && <Watermark name={watermark.name} logo={watermark.logo} />}
        </div>
        {index > 0 && <button onClick={onPrev} className="absolute left-2 hidden rounded-full bg-white/10 p-2 text-white hover:bg-white/20 sm:block" aria-label="Anterior"><ChevronLeft className="size-7" /></button>}
        {index < total - 1 && <button onClick={onNext} className="absolute right-2 hidden rounded-full bg-white/10 p-2 text-white hover:bg-white/20 sm:block" aria-label="Siguiente"><ChevronRight className="size-7" /></button>}
        {showComments && (
          <div className="absolute inset-x-2 bottom-2 max-h-[60%] overflow-y-auto rounded-2xl bg-white p-4 sm:inset-x-auto sm:right-4 sm:w-96">
            <div className="mb-2 font-semibold">Comentarios · {photo.name}</div>
            {comments.map((c, i) => <p key={i} className="mb-1.5 text-sm"><span className="font-semibold">{c.visitor}:</span> {c.body}</p>)}
            {!comments.length && <p className="mb-2 text-sm text-muted">¿Quieres que el fotógrafo cambie algo de esta foto? Escríbelo aquí.</p>}
            <form onSubmit={(e) => { e.preventDefault(); if (!body.trim()) return; void onComment(body.trim()).then(() => setBody("")); }} className="mt-2 flex gap-2">
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} className="min-h-10 text-sm" placeholder="Ej. ¿Se puede quitar el poste de atrás?" aria-label="Comentario" />
              <Button type="submit" size="sm" variant="accent" className="self-end">Enviar</Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
