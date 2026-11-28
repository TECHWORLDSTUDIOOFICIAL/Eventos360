import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarHeart, ChevronLeft, ChevronRight, MessageCircle, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { publicMediaUrl } from "@/lib/events";
import { formatMoney } from "@/lib/format";
import { waNumber } from "@/lib/pro";
import { SESSION_KINDS, minisessionUrl } from "@/lib/photoSessions";
import { Alert, Button, Field, Input, Select, Spinner, Textarea, cx } from "@/components/ui";

interface Photo { path: string; w: number; h: number }
interface Data {
  business: { name: string; phone: string | null; logo_path: string | null; brand_color: string | null; locale: string; email: string | null };
  albums: { id: string; title: string; category: string | null; description: string | null; photos: Photo[] }[];
  minisessions: { title: string; token: string; price: number; currency: string }[];
}

/** Portafolio público del fotógrafo (/f/:token). */
export default function PublicPortfolio() {
  const { token } = useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["public-portfolio", token],
    queryFn: async () => { const { data: d, error } = await supabase.rpc("public_portfolio", { p_token: token }); if (error) throw new Error(error.message); return d as Data | null; },
  });
  const [album, setAlbum] = useState<string | null>(null);
  const [view, setView] = useState<number | null>(null);
  useEffect(() => { if (data) document.title = `${data.business.name} · Portafolio`; }, [data]);
  const current = data?.albums.find((a) => a.id === album) ?? data?.albums[0];
  useEffect(() => {
    if (view === null || !current) return;
    const n = current.photos.length;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setView(null); if (e.key === "ArrowRight") setView((v) => ((v ?? 0) + 1) % n); if (e.key === "ArrowLeft") setView((v) => ((v ?? 0) - 1 + n) % n); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [view, current]);
  if (isLoading) return <div className="grid min-h-dvh place-items-center bg-paper"><Spinner /></div>;
  if (!data) return <div className="grid min-h-dvh place-items-center bg-paper px-4 text-center"><div><h1 className="font-display text-3xl font-semibold">Página no disponible</h1><p className="mt-2 text-muted">Este portafolio no existe o fue desactivado.</p></div></div>;
  const b = data.business, logo = publicMediaUrl(b.logo_path);
  const hero = publicMediaUrl(data.albums[0]?.photos[0]?.path);
  const n = current?.photos.length ?? 0;
  return (
    <div className="min-h-dvh bg-paper" style={{ ["--accent" as string]: b.brand_color || "#1f2937" }}>
      <header className="relative overflow-hidden bg-ink">
        {hero && <img src={hero} alt="" className="absolute inset-0 size-full object-cover opacity-60" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-black/10" />
        <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-24 text-white sm:px-6">
          {logo && <img src={logo} alt="" className="mb-4 size-14 rounded-xl bg-white/90 object-contain p-1" />}
          <h1 className="font-display text-4xl font-semibold sm:text-5xl">{b.name}</h1>
          <div className="mt-5 flex flex-wrap gap-2">
            <a href="#consulta"><Button variant="accent">Pedir cotización</Button></a>
            {b.phone && <a href={`https://wa.me/${waNumber(b.phone)}`} target="_blank" rel="noreferrer"><Button variant="secondary" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>WhatsApp</Button></a>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        {data.minisessions.length > 0 && (
          <section className="rounded-2xl border border-[var(--accent)] bg-white p-5">
            <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-semibold"><CalendarHeart className="size-5 text-[var(--accent)]" />Mini-sesiones abiertas</h2>
            <div className="flex flex-wrap gap-2">{data.minisessions.map((m) => (
              <a key={m.token} href={minisessionUrl(m.token)} className="rounded-xl border border-line px-4 py-2.5 text-sm hover:border-[var(--accent)]">
                <span className="font-semibold">{m.title}</span> · {formatMoney(Number(m.price), m.currency, b.locale)} <span className="font-semibold text-[var(--accent)]">Reservar →</span></a>))}
            </div>
          </section>
        )}
        {data.albums.length ? (
          <section>
            {data.albums.length > 1 && <div className="mb-5 flex gap-2 overflow-x-auto pb-1">{data.albums.map((a) => (
              <button key={a.id} type="button" onClick={() => setAlbum(a.id)} className={cx("shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold", current?.id === a.id ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink")}>{a.title}</button>))}
            </div>}
            {current && <>
              <h2 className="font-display text-2xl font-semibold">{current.title}</h2>
              {(() => { const sub = [current.category !== current.title && current.category, current.description].filter(Boolean).join(" · "); return sub && <p className="mt-1 max-w-2xl text-muted">{sub}</p>; })()}
              <div className="mt-4 columns-2 gap-2 sm:columns-3 [&>*]:mb-2">{current.photos.map((p, i) => (
                <button key={p.path} type="button" onClick={() => setView(i)} className="block w-full overflow-hidden rounded-lg bg-line/40" style={{ aspectRatio: `${p.w} / ${p.h}` }} aria-label={`Ver foto ${i + 1}`}>
                  <img src={publicMediaUrl(p.path)!} alt="" loading="lazy" className="size-full object-cover transition hover:scale-[1.02]" /></button>))}
              </div>
            </>}
          </section>
        ) : <p className="py-10 text-center text-muted">Pronto publicaremos nuestros trabajos.</p>}
        <Inquiry token={token!} />
      </main>
      {view !== null && current && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95" role="dialog" aria-label="Foto ampliada">
          <img src={publicMediaUrl(current.photos[view]!.path)!} alt="" className="max-h-[92dvh] max-w-[94vw] object-contain" />
          <button onClick={() => setView(null)} className="absolute right-3 top-3 rounded-full bg-white/10 p-2 text-white" aria-label="Cerrar"><X className="size-6" /></button>
          {n > 1 && <>
            <button onClick={() => setView((view - 1 + n) % n)} className="absolute left-2 rounded-full bg-white/10 p-2 text-white" aria-label="Anterior"><ChevronLeft className="size-7" /></button>
            <button onClick={() => setView((view + 1) % n)} className="absolute right-2 rounded-full bg-white/10 p-2 text-white" aria-label="Siguiente"><ChevronRight className="size-7" /></button>
          </>}
        </div>
      )}
    </div>
  );
}

function Inquiry({ token }: { token: string }) {
  const [f, setF] = useState({ name: "", phone: "", kind: "", date: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { data } = await supabase.rpc("public_portfolio_inquiry", { p_token: token, p_name: f.name, p_phone: f.phone, p_kind: f.kind ? SESSION_KINDS[f.kind] : "", p_date: f.date || null, p_message: f.message });
    setBusy(false);
    const r = data as { ok: boolean; message?: string } | null;
    if (!r?.ok) return setMsg({ tone: "danger", text: r?.message ?? "No se pudo enviar." });
    setMsg({ tone: "ok", text: "¡Gracias! Recibimos tu consulta y te escribiremos pronto." }); setF({ name: "", phone: "", kind: "", date: "", message: "" });
  }
  return (
    <section id="consulta" className="mx-auto max-w-xl scroll-mt-6">
      <h2 className="font-display text-2xl font-semibold">Pide tu cotización</h2>
      <p className="mb-4 text-sm text-muted">Cuéntanos qué necesitas y te respondemos por WhatsApp.</p>
      <form onSubmit={send} className="space-y-3 rounded-2xl border border-line bg-white p-5 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tu nombre">{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <Field label="Teléfono / WhatsApp">{(id) => <Input id={id} type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="8888 8888" />}</Field>
          <Field label="Tipo de sesión" optional>{(id) => <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="">Elegir…</option>{Object.entries(SESSION_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
          <Field label="Fecha aproximada" optional>{(id) => <Input id={id} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
        </div>
        <Field label="Mensaje" optional>{(id) => <Textarea id={id} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} className="min-h-20" placeholder="Lugar, cantidad de personas, lo que tengas en mente…" />}</Field>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <Button type="submit" variant="accent" className="w-full" loading={busy}>Enviar consulta</Button>
      </form>
    </section>
  );
}
