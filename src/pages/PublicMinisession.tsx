import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, Clock, MapPin, MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { publicMediaUrl } from "@/lib/events";
import { formatMoney } from "@/lib/format";
import { waNumber } from "@/lib/pro";
import { Alert, Button, Field, Input, Spinner, Textarea, cx } from "@/components/ui";

interface Data {
  business: { name: string; phone: string | null; logo_path: string | null; brand_color: string | null; locale: string; timezone: string };
  campaign: { title: string; description: string | null; includes: string | null; location: string | null; map_url: string | null; cover_path: string | null; price: number; currency: string; minutes: number };
  days: { day: string; slots: { at: string; free: boolean }[] }[];
}

/** Página pública de mini-sesiones: el cliente elige un horario libre y reserva. */
export default function PublicMinisession() {
  const { token } = useParams();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["public-minisession", token],
    queryFn: async () => { const { data: d, error } = await supabase.rpc("public_minisession", { p_token: token }); if (error) throw new Error(error.message); return d as Data | null; },
  });
  const [picked, setPicked] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", phone: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => { if (data) document.title = `${data.campaign.title} · ${data.business.name}`; }, [data]);
  if (isLoading) return <div className="grid min-h-dvh place-items-center bg-paper"><Spinner /></div>;
  if (!data) return <div className="grid min-h-dvh place-items-center bg-paper px-4 text-center"><div><h1 className="font-display text-3xl font-semibold">Página no disponible</h1><p className="mt-2 text-muted">El enlace no es válido o las reservas ya cerraron.</p></div></div>;
  const b = data.business, c = data.campaign;
  const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(b.locale, { timeZone: b.timezone, ...o }).format(new Date(iso));
  const free = data.days.reduce((t, d) => t + d.slots.filter((s) => s.free).length, 0);
  const cover = publicMediaUrl(c.cover_path), logo = publicMediaUrl(b.logo_path);
  async function book(e: FormEvent) {
    e.preventDefault();
    if (!picked) return;
    setBusy(true); setMsg(null);
    const { data: r } = await supabase.rpc("public_minisession_book", { p_token: token, p_at: picked, p_name: f.name, p_phone: f.phone, p_notes: f.notes });
    setBusy(false);
    const res = r as { ok: boolean; message?: string } | null;
    if (!res?.ok) { setMsg({ tone: "danger", text: res?.message ?? "No se pudo reservar." }); void refetch(); return; }
    setDone(picked); setPicked(null); void refetch();
  }
  return (
    <div className="min-h-dvh bg-paper" style={{ ["--accent" as string]: b.brand_color || "#1f2937" }}>
      <header className="relative overflow-hidden bg-ink">
        {cover && <img src={cover} alt="" className="absolute inset-0 size-full object-cover opacity-70" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-black/10" />
        <div className="relative mx-auto max-w-3xl px-4 pb-8 pt-16 text-white sm:px-6">
          {logo && <img src={logo} alt="" className="mb-3 size-12 rounded-lg bg-white/90 object-contain p-1" />}
          <h1 className="font-display text-4xl font-semibold leading-tight">{c.title}</h1>
          <p className="mt-1 text-white/85">{b.name}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-white/15 px-3 py-1 font-semibold backdrop-blur">{formatMoney(Number(c.price), c.currency, b.locale)}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 backdrop-blur"><Clock className="size-3.5" />{c.minutes} minutos</span>
            {c.location && <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 backdrop-blur"><MapPin className="size-3.5" />{c.location}</span>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
        {done && <Alert tone="ok" title="¡Reserva confirmada!">Te esperamos el {fmt(done, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}{c.location ? ` en ${c.location}` : ""}. {b.name} te contactará para coordinar el pago.</Alert>}
        {(c.description || c.includes) && <div className="space-y-2 text-[15px]">{c.description && <p className="whitespace-pre-line">{c.description}</p>}{c.includes && <p className="text-muted"><span className="font-semibold text-ink">Incluye:</span> {c.includes}</p>}
          {c.map_url && <a href={c.map_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)] underline"><MapPin className="size-4" />Cómo llegar</a>}</div>}
        <section>
          <h2 className="mb-1 font-display text-2xl font-semibold">Elige tu horario</h2>
          <p className="mb-4 text-sm text-muted">{free ? `${free} horarios disponibles.` : "Ya no quedan horarios disponibles."}</p>
          <div className="space-y-4">{data.days.map((d) => (
            <div key={d.day}>
              <div className="mb-2 font-semibold first-letter:uppercase">{new Intl.DateTimeFormat(b.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d.day}T12:00:00Z`))}</div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{d.slots.map((s) => (
                <button key={s.at} type="button" disabled={!s.free} onClick={() => { setPicked(s.at); setMsg(null); }}
                  className={cx("rounded-xl border px-2 py-2.5 text-sm font-semibold tabular-nums transition", !s.free ? "cursor-not-allowed border-line bg-line/40 text-faint line-through" : picked === s.at ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-line bg-white hover:border-[var(--accent)]")}
                  aria-label={`${fmt(s.at, { hour: "numeric", minute: "2-digit" })}${s.free ? "" : " (ocupado)"}`}>{fmt(s.at, { hour: "numeric", minute: "2-digit" })}</button>))}
              </div>
            </div>))}
          </div>
        </section>
        {picked && (
          <form onSubmit={book} className="space-y-3 rounded-2xl border border-line bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 font-semibold"><CalendarCheck className="size-5 text-[var(--accent)]" /><span className="first-letter:uppercase">{fmt(picked, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}</span></h2>
            <Field label="Tu nombre completo">{(id) => <Input id={id} value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} autoFocus />}</Field>
            <Field label="Teléfono / WhatsApp">{(id) => <Input id={id} type="tel" value={f.phone} onChange={(e) => setF((s) => ({ ...s, phone: e.target.value }))} placeholder="8888 8888" />}</Field>
            <Field label="Algo que debamos saber" optional>{(id) => <Textarea id={id} value={f.notes} onChange={(e) => setF((s) => ({ ...s, notes: e.target.value }))} className="min-h-14" placeholder="Cuántas personas vienen, si traen mascota…" />}</Field>
            {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
            <Button type="submit" variant="accent" className="w-full" loading={busy}>Reservar este horario</Button>
          </form>
        )}
        {b.phone && <a href={`https://wa.me/${waNumber(b.phone)}`} target="_blank" rel="noreferrer" className="flex justify-center"><Button variant="secondary" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>Escribir a {b.name}</Button></a>}
      </main>
    </div>
  );
}
