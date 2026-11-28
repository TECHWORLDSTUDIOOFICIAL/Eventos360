import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, MessageCircle, Palette, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { publicMediaUrl } from "@/lib/events";
import { waNumber } from "@/lib/pro";
import { Alert, Button, Field, Input, Spinner, Textarea, cx } from "@/components/ui";

interface Photo { path: string; w: number; h: number; zone: string | null; caption: string | null }
interface Data {
  business: { name: string; phone: string | null; logo_path: string | null; brand_color: string | null; locale: string; timezone: string };
  customer: string;
  installation: { title: string; venue: string | null; event_at: string | null; ready_by: string; palette: string | null; notes: string | null;
    status: "pending" | "approved" | "changes"; response: string | null; responder: string | null; responded_at: string | null };
  zones: { id: string; name: string; notes: string | null; items: { label: string; qty: number }[] }[];
  photos: Photo[];
}

/** Diseño del montaje para que el cliente lo apruebe o pida cambios (/d/:token). */
export default function PublicDesign() {
  const { token } = useParams();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["public-design", token],
    queryFn: async () => { const { data: d, error } = await supabase.rpc("public_installation_design", { p_token: token }); if (error) throw new Error(error.message); return d as Data | null; },
  });
  const [mode, setMode] = useState<"approve" | "changes" | null>(null);
  const [f, setF] = useState({ name: "", comment: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [view, setView] = useState<Photo | null>(null);
  useEffect(() => { if (data) document.title = `${data.installation.title} · ${data.business.name}`; }, [data]);
  if (isLoading) return <div className="grid min-h-dvh place-items-center bg-paper"><Spinner /></div>;
  if (!data) return <div className="grid min-h-dvh place-items-center bg-paper px-4 text-center"><div><h1 className="font-display text-3xl font-semibold">Diseño no disponible</h1><p className="mt-2 text-muted">El enlace no es válido o ya no está activo.</p></div></div>;
  const b = data.business, i = data.installation, logo = publicMediaUrl(b.logo_path);
  const when = i.event_at ?? i.ready_by;
  const general = data.photos.filter((p) => !p.zone);
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { data: r } = await supabase.rpc("public_installation_design_respond", { p_token: token, p_approve: mode === "approve", p_name: f.name, p_comment: f.comment });
    setBusy(false);
    const res = r as { ok: boolean; message?: string } | null;
    if (!res?.ok) return setMsg({ tone: "danger", text: res?.message ?? "No se pudo enviar." });
    setMode(null); void refetch();
    setMsg({ tone: "ok", text: mode === "approve" ? "¡Gracias! Avisamos al equipo que aprobaste el diseño." : "¡Gracias! El equipo revisará tus comentarios y te enviará el diseño actualizado." });
  }
  const Grid = ({ photos }: { photos: Photo[] }) => photos.length ? (
    <div className="columns-2 gap-2 sm:columns-3 [&>*]:mb-2">{photos.map((p) => (
      <button key={p.path} type="button" onClick={() => setView(p)} className="block w-full overflow-hidden rounded-lg bg-line/40" style={{ aspectRatio: `${p.w} / ${p.h}` }} aria-label="Ver foto">
        <img src={publicMediaUrl(p.path)!} alt={p.caption ?? ""} loading="lazy" className="size-full object-cover" /></button>))}</div>) : null;
  return (
    <div className="min-h-dvh bg-paper" style={{ ["--accent" as string]: b.brand_color || "#1f2937" }}>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-5 sm:px-6">
          {logo && <img src={logo} alt="" className="size-12 rounded-lg object-contain" />}
          <div className="min-w-0"><div className="text-sm text-muted">{b.name} · propuesta de diseño</div>
            <h1 className="font-display text-3xl font-semibold leading-tight">{i.title}</h1>
            <p className="text-sm text-muted first-letter:uppercase">{[i.venue, new Intl.DateTimeFormat(b.locale, { timeZone: b.timezone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(when))].filter(Boolean).join(" · ")}</p></div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-6 sm:px-6">
        {msg && <Alert tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Alert>}
        {i.status === "approved" && <Alert tone="ok" title="Diseño aprobado">{i.responder ? `Aprobado por ${i.responder}.` : ""} Si necesitas algo más, escríbenos.</Alert>}
        {i.status === "changes" && <Alert tone="warn" title="Pediste cambios">{i.response}</Alert>}
        {(i.palette || i.notes) && <section className="rounded-2xl border border-line bg-white p-5">
          {i.palette && <p className="flex items-center gap-2 font-semibold"><Palette className="size-5 text-[var(--accent)]" />{i.palette}</p>}
          {i.notes && <p className="mt-2 whitespace-pre-line text-[15px]">{i.notes}</p>}
        </section>}
        <Grid photos={general} />
        {data.zones.map((z) => (
          <section key={z.id}>
            <h2 className="font-display text-2xl font-semibold">{z.name}</h2>
            {z.notes && <p className="mt-1 text-muted">{z.notes}</p>}
            {z.items.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{z.items.map((it, k) => <li key={k} className="rounded-full bg-white px-3 py-1 text-sm ring-1 ring-line">{it.qty} × {it.label}</li>)}</ul>}
            <div className="mt-3"><Grid photos={data.photos.filter((p) => p.zone === z.id)} /></div>
          </section>
        ))}
        {i.status !== "approved" && (
          <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
            <h2 className="font-display text-xl font-semibold">{data.customer ? `${data.customer}, ¿qué te parece?` : "¿Qué te parece?"}</h2>
            {!mode ? <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="accent" icon={<CheckCircle2 className="size-4" />} onClick={() => setMode("approve")}>Apruebo el diseño</Button>
              <Button variant="secondary" onClick={() => setMode("changes")}>Quiero cambios</Button>
            </div> : (
              <form onSubmit={send} className="mt-3 space-y-3">
                <Field label="Tu nombre">{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />}</Field>
                <Field label={mode === "approve" ? "Comentario" : "¿Qué te gustaría cambiar?"} optional={mode === "approve"}>{(id) => <Textarea id={id} value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} className="min-h-20" />}</Field>
                <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setMode(null)}>Volver</Button>
                  <Button type="submit" variant="accent" loading={busy}>{mode === "approve" ? "Confirmar aprobación" : "Enviar cambios"}</Button></div>
              </form>)}
          </section>
        )}
        {b.phone && <a href={`https://wa.me/${waNumber(b.phone)}`} target="_blank" rel="noreferrer" className="flex justify-center"><Button variant="secondary" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>Escribir a {b.name}</Button></a>}
      </main>
      {view && <div className={cx("fixed inset-0 z-50 grid place-items-center bg-black/90 p-4")} role="dialog" aria-label="Foto ampliada" onClick={() => setView(null)}>
        <img src={publicMediaUrl(view.path)!} alt="" className="max-h-[90dvh] max-w-full object-contain" />
        <button className="absolute right-3 top-3 rounded-full bg-white/10 p-2 text-white" aria-label="Cerrar"><X className="size-6" /></button></div>}
    </div>
  );
}
