import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarPlus, Download, Music, Pause } from "lucide-react";
import { initials, isLegacy, loadTemplateFonts, resolveDesign } from "@/lib/invitationTemplates";
import { cx } from "@/components/ui";

const STYLE = `
@keyframes e360-env-flap { from { transform: rotateX(0deg); } to { transform: rotateX(180deg); } }
@keyframes e360-env-out { 0% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(40px) scale(.96); } }
@keyframes e360-seal-pop { 0% { transform: scale(1); } 40% { transform: scale(1.12); } 100% { transform: scale(0); opacity: 0; } }
@keyframes e360-card-in { from { opacity: 0; transform: translateY(60px) scale(.97); } to { opacity: 1; transform: none; } }
@keyframes e360-bar { 0%, 100% { transform: scaleY(.35); } 50% { transform: scaleY(1); } }
@keyframes e360-hint { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .e360-anim { animation: none !important; transition: none !important; } }
`;

/**
 * Experiencia del invitado: apertura animada (sobre o cortina), música de fondo y botón
 * para pausarla. La música empieza al abrir (los navegadores exigen un toque del usuario).
 */
export function InvitationExperience({ template, palette, nameFont, opening, names, guestName, musicUrl, children }: {
  template: string; palette?: string | null; nameFont?: string | null; opening: "sobre" | "cortina" | "ninguna";
  names: string; guestName?: string; musicUrl?: string | null; children: ReactNode;
}) {
  const legacy = isLegacy(template);
  const { t, palette: p, nameFont: nf } = resolveDesign(legacy ? null : template, palette, nameFont);
  const mode = legacy ? "ninguna" : opening;
  const [state, setState] = useState<"closed" | "opening" | "open">(mode === "ninguna" ? "open" : "closed");
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (!legacy) loadTemplateFonts(nf.family, t.titleFont); }, [legacy, nf.family, t.titleFont]);

  function play() { const a = audio.current; if (!a) return; void a.play().then(() => setPlaying(true)).catch(() => setPlaying(false)); }
  function toggle() { const a = audio.current; if (!a) return; if (a.paused) play(); else { a.pause(); setPlaying(false); } }
  function open() {
    if (state !== "closed") return;
    setState("opening"); play();
    setTimeout(() => setState("open"), mode === "sobre" ? 1500 : 1100);
  }
  const ink = p.ink, accent = p.accent;
  const script = { fontFamily: `'${nf.family}', cursive` };

  return (
    <>
      <style>{STYLE}</style>
      {musicUrl && <audio ref={audio} src={musicUrl} loop preload="auto" />}
      {state !== "closed" && <div className="e360-anim" style={state === "opening" ? { animation: "e360-card-in .9s cubic-bezier(.2,.8,.2,1) .35s both" } : undefined}>{children}</div>}

      {state !== "open" && mode === "sobre" && (
        <button type="button" onClick={open} aria-label="Abrir la invitación"
          className="e360-anim fixed inset-0 z-40 grid place-items-center px-5" style={{ background: p.page, animation: state === "opening" ? "e360-env-out .6s ease-in .9s both" : undefined }}>
          <div className="w-full max-w-[380px]">
            {guestName && <p className="mb-5 text-center text-[15px]" style={{ color: p.soft }}>Para <strong style={{ color: ink }}>{guestName}</strong></p>}
            <div className="relative mx-auto aspect-[3/2] w-full" style={{ perspective: 900 }}>
              <div className="absolute inset-0 rounded-[10px] shadow-[0_30px_60px_-25px_rgb(0_0_0/.45)]" style={{ background: p.bg, border: `1px solid ${accent}55` }} />
              <svg viewBox="0 0 300 200" className="absolute inset-0 size-full" aria-hidden>
                <path d="M0 200 L150 110 L300 200 Z" fill={p.bg} stroke={`${accent}55`} />
                <path d="M0 0 L150 112 L0 200 Z" fill={p.bg} stroke={`${accent}33`} /><path d="M300 0 L150 112 L300 200 Z" fill={p.bg} stroke={`${accent}33`} />
              </svg>
              <div className="e360-anim absolute inset-x-0 top-0 h-[62%] origin-top" style={{ transformStyle: "preserve-3d", animation: state === "opening" ? "e360-env-flap .7s ease-in-out both" : undefined }}>
                <svg viewBox="0 0 300 124" className="size-full" preserveAspectRatio="none" aria-hidden><path d="M0 0 H300 L150 124 Z" fill={p.accent2} stroke={`${accent}66`} /></svg>
              </div>
              <div className="e360-anim absolute left-1/2 top-[55%] grid size-[74px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full shadow-[0_6px_14px_-4px_rgb(0_0_0/.45)]"
                style={{ background: `radial-gradient(circle at 35% 30%, ${accent}, ${accent}dd 60%, ${accent}aa)`, animation: state === "opening" ? "e360-seal-pop .5s ease-in both" : undefined }}>
                <span className="text-[22px] leading-none text-white" style={script}>{initials(names) || "♥"}</span>
              </div>
            </div>
            <p className="mt-7 text-center text-[13px] uppercase tracking-[0.3em]" style={{ color: accent, animation: "e360-hint 1.8s ease-in-out infinite" }}>Toca para abrir</p>
          </div>
        </button>
      )}

      {state !== "open" && mode === "cortina" && (
        <button type="button" onClick={open} aria-label="Abrir la invitación" className="fixed inset-0 z-40 overflow-hidden">
          {[0, 1].map((side) => (
            <div key={side} className="e360-anim absolute inset-y-0 w-1/2 transition-transform duration-[1000ms] ease-[cubic-bezier(.7,0,.3,1)]"
              style={{ [side ? "right" : "left"]: 0, background: `linear-gradient(${side ? 270 : 90}deg, ${p.ink}, ${p.ink}ee)`, transform: state === "opening" ? `translateX(${side ? 100 : -100}%)` : "none",
                boxShadow: "inset 0 0 80px rgb(0 0 0 / .25)" }} />
          ))}
          <div className={cx("e360-anim absolute inset-0 grid place-items-center px-6 text-center transition-opacity duration-300", state === "opening" && "opacity-0")}>
            <div>
              {guestName && <p className="mb-4 text-[15px]" style={{ color: `${p.bg}bb` }}>Para <strong style={{ color: p.bg }}>{guestName}</strong></p>}
              <p className="text-[3rem] leading-tight" style={{ ...script, color: p.bg }}>{names}</p>
              <p className="mt-6 text-[13px] uppercase tracking-[0.3em]" style={{ color: p.bg, animation: "e360-hint 1.8s ease-in-out infinite" }}>Toca para abrir</p>
            </div>
          </div>
        </button>
      )}

      {musicUrl && state === "open" && (
        <button type="button" onClick={toggle} aria-label={playing ? "Pausar la música" : "Reproducir la música"}
          className="fixed bottom-5 right-5 z-30 flex h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white shadow-[0_12px_30px_-10px_rgb(0_0_0/.5)]" style={{ background: accent }}>
          {playing ? <>
            <span className="flex h-4 items-end gap-[3px]" aria-hidden>{[0, .2, .4, .1].map((dl, i) => <span key={i} className="e360-anim block w-[3px] origin-bottom rounded-full bg-white" style={{ height: 16, animation: `e360-bar .9s ease-in-out ${dl}s infinite` }} />)}</span>
            <Pause className="size-4" /></> : <><Music className="size-4" />Música</>}
        </button>
      )}
    </>
  );
}

/** Botones para guardar la fecha en el calendario del celular (Google o archivo .ics para iPhone/Outlook). */
export function CalendarButtons({ title, starts, ends, location, details, color }: { title: string; starts: string | null; ends: string | null; location?: string | null; details?: string; color: string }) {
  if (!starts) return null;
  const s = new Date(starts); const e = ends ? new Date(ends) : new Date(s.getTime() + 5 * 3600e3);
  const z = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const google = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${z(s)}/${z(e)}&location=${encodeURIComponent(location ?? "")}&details=${encodeURIComponent(details ?? "")}`;
  function ics() {
    const esc = (x: string) => x.replace(/[\\,;]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
    const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Eventos360//Invitacion//ES", "BEGIN:VEVENT", `UID:${z(s)}-${Math.random().toString(36).slice(2)}@eventos360`, `DTSTAMP:${z(new Date())}`,
      `DTSTART:${z(s)}`, `DTEND:${z(e)}`, `SUMMARY:${esc(title)}`, location ? `LOCATION:${esc(location)}` : "", details ? `DESCRIPTION:${esc(details)}` : "", "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/calendar" }));
    const a = document.createElement("a"); a.href = url; a.download = "evento.ics"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return (
    <div className="mb-6 text-center">
      <p className="mb-2.5 text-sm font-semibold" style={{ color }}><CalendarPlus className="mr-1.5 inline size-4" />Guarda la fecha</p>
      <div className="flex flex-wrap justify-center gap-2">
        <a href={google} target="_blank" rel="noreferrer" className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: `${color}66`, color }}>Google Calendar</a>
        <button type="button" onClick={ics} className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: `${color}66`, color }}><Download className="size-3.5" />iPhone / Outlook</button>
      </div>
    </div>
  );
}
