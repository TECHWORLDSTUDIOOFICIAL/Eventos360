import { useEffect, useState, type ReactNode } from "react";
import { Clock, Gift, Hash, MapPin, Navigation, Shirt } from "lucide-react";
import { initials, loadTemplateFonts, resolveDesign, type Palette } from "@/lib/invitationTemplates";
import { cx } from "@/components/ui";
import type { InvitationView } from "@/components/InvitationCard";
import { Flourish, FrameCorner, ThinRule, WatercolorBouquet, Wreath } from "./Ornaments";

function parts(iso: string | null, tz: string, locale: string) {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: tz, ...o }).format(d);
    return { weekday: f({ weekday: "long" }), day: f({ day: "numeric" }), month: f({ month: "long" }), year: f({ year: "numeric" }), time: f({ hour: "numeric", minute: "2-digit" }) };
  } catch { return null; }
}

/** Cuenta regresiva (en vivo en la página del invitado; fija en la vista previa). */
export function Countdown({ target, palette, live, compact }: { target: string; palette: Palette; live?: boolean; compact?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!live) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [live]);
  const ms = new Date(target).getTime() - now;
  if (!(ms > 0)) return null;
  const s = Math.floor(ms / 1000);
  const units = [[Math.floor(s / 86400), "días"], [Math.floor((s % 86400) / 3600), "horas"], [Math.floor((s % 3600) / 60), "min"], [s % 60, "seg"]] as const;
  return (
    <div className="mx-auto grid max-w-sm grid-cols-4 gap-2">
      {units.map(([n, l]) => (
        <div key={l} className={cx("rounded-2xl text-center", compact ? "py-2" : "py-3")} style={{ background: `${palette.accent}12`, border: `1px solid ${palette.accent}30` }}>
          <div className={cx("font-semibold lining-nums tabular-nums leading-none", compact ? "text-xl" : "text-[1.7rem]")} style={{ color: palette.accent }}>{String(n).padStart(2, "0")}</div>
          <div className="mt-1 text-[10px] uppercase tracking-[0.18em]" style={{ color: palette.soft }}>{l}</div>
        </div>
      ))}
    </div>
  );
}

export function InvitationDesign({ v, children, print, live }: { v: InvitationView; children?: ReactNode; print?: boolean; live?: boolean }) {
  const { t, palette: p0, nameFont } = resolveDesign(v.template, v.palette, v.name_font);
  // Un color personalizado reemplaza el color principal de la paleta
  const p: Palette = v.accent_color && v.palette === "custom" ? { ...p0, accent: v.accent_color } : p0;
  useEffect(() => { loadTemplateFonts(nameFont.family, t.bodyFont, t.titleFont); }, [nameFont.family, t.bodyFont, t.titleFont]);
  const e = v.event;
  const d = parts(e.starts_at, e.timezone, e.locale);
  const names = e.honorees || e.name;
  const deadline = v.rsvp_deadline ? new Intl.DateTimeFormat(e.locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${v.rsvp_deadline}T00:00:00Z`)) : null;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const layout = t.layout;
  const minimal = layout === "minimal";
  const body = { fontFamily: `'${t.bodyFont}', Georgia, serif` };
  const titleStyle = { fontFamily: `'${t.titleFont}', Georgia, serif`, color: p.accent };
  const nameSize = (print ? 2.6 : 3.2) * (nameFont.scale ?? 1);
  const divider = layout === "marco" ? <Flourish color={p.accent} width={print ? 170 : 210} /> : minimal ? <ThinRule color={p.accent} width={print ? 90 : 120} /> : <Flourish color={p.accent} width={print ? 150 : 180} />;
  const photo = e.cover_url;

  // ---------------------------------------------------------------- encabezado según el diseño
  let header: ReactNode = null;
  if (layout === "marco" && photo) header = (
    <div className={cx("mx-auto overflow-hidden", print ? "mt-6 h-[1.6in] w-[1.8in]" : "mt-10 aspect-[4/5] w-[62%] max-w-[250px]")} style={{ borderRadius: "999px 999px 14px 14px", boxShadow: `0 0 0 6px ${p.bg}, 0 0 0 7.5px ${p.accent}` }}>
      <img src={photo} alt="" className="size-full object-cover" />
    </div>);
  if (layout === "acuarela" && photo) header = (
    <div className={cx("relative mx-auto rounded-full", print ? "mt-6 size-[1.5in]" : "mt-12 size-44 sm:size-52")} style={{ boxShadow: `0 0 0 5px ${p.bg}, 0 0 0 6px ${p.accent2}` }}>
      <img src={photo} alt="" className="size-full rounded-full object-cover" />
    </div>);
  if (minimal && photo) header = (
    <div className={cx("overflow-hidden", print ? "h-[1.9in]" : "aspect-[4/3]")}><img src={photo} alt="" className="size-full object-cover" /></div>);
  if (layout === "corona") header = (
    <div className={print ? "mt-5" : "mt-9"}>
      <Wreath leaf={p.leaf ?? p.accent} flower={p.accent} flower2={p.accent2} size={print ? 150 : 220}>
        {photo ? <img src={photo} alt="" className="size-full object-cover" />
          : <span className="whitespace-nowrap" style={{ fontFamily: `'${nameFont.family}', cursive`, color: p.accent, fontSize: print ? 28 : 40 }}>{initials(names)}</span>}
      </Wreath>
    </div>);

  const block = (icon: ReactNode, content: ReactNode) => (
    <div className="flex items-start justify-center gap-2.5 text-center">
      <span className="mt-0.5 shrink-0" style={{ color: p.accent }}>{icon}</span><div className="min-w-0">{content}</div>
    </div>);

  return (
    <article className={cx("relative overflow-hidden", print ? "flex min-h-[8.4in] flex-col" : "rounded-[26px] shadow-[0_30px_80px_-30px_rgb(29_21_48/0.45)]")}
      style={{ background: p.bg, color: p.ink, ...body }}>
      {/* adornos de fondo */}
      {layout === "marco" && <>
        <div className="pointer-events-none absolute inset-[10px] rounded-[18px]" style={{ border: `1.5px solid ${p.accent}` }} />
        <div className="pointer-events-none absolute inset-[16px] rounded-[14px]" style={{ border: `0.7px solid ${p.accent2}` }} />
        {[0, 90, 180, 270].map((r) => <FrameCorner key={r} color={p.accent} size={print ? 44 : 58} rotate={r}
          className={cx("pointer-events-none absolute", r === 0 && "left-3 top-3", r === 90 && "right-3 top-3", r === 180 && "bottom-3 right-3", r === 270 && "bottom-3 left-3")} />)}
      </>}
      {layout === "acuarela" && <>
        <WatercolorBouquet flower={p.accent} flower2={p.accent2} leaf={p.leaf ?? p.accent} size={print ? 150 : 210} className="pointer-events-none absolute -left-10 -top-10" />
        <WatercolorBouquet flower={p.accent} flower2={p.accent2} leaf={p.leaf ?? p.accent} size={print ? 150 : 210} flip seed={7} className="pointer-events-none absolute -bottom-10 -right-10" />
      </>}

      {header}
      <div className={cx("relative text-center", print ? "flex flex-1 flex-col px-10 pb-7 pt-5" : minimal ? "px-7 pb-10 pt-8 sm:px-12" : layout === "acuarela" ? "px-8 pb-24 pt-9 sm:px-12" : "px-8 pb-12 pt-9 sm:px-12")}>
        {v.guestName && <p className="text-[15px]" style={{ color: p.soft }}>{minimal ? "Para" : "Querido(a)"} <strong style={{ color: p.ink }}>{v.guestName}</strong></p>}
        <p className={cx("mt-4 uppercase", minimal ? "text-[12px] tracking-[0.45em]" : "text-[12px] tracking-[0.32em]")} style={titleStyle}>{v.title || "Estás invitado"}</p>
        <h1 className={cx("leading-[1.05]", print ? "mt-2" : "mt-3", nameFont.family === "Cinzel" && "uppercase tracking-[0.08em]", minimal && nameFont.family !== "Allura" && "font-light")}
          style={{ fontFamily: `'${nameFont.family}', cursive`, fontSize: `${nameSize}rem`, color: minimal ? p.ink : p.accent }}>{names}</h1>
        {e.honorees && <p className="mt-2 text-[15px] italic" style={{ color: p.soft }}>{e.name}</p>}
        <div className={print ? "my-3" : "my-6"}>{divider}</div>
        {v.message && <p className={cx("mx-auto max-w-md whitespace-pre-line leading-relaxed", print ? "line-clamp-5 text-[13px]" : "text-[16px]")} style={{ color: p.soft }}>{v.message}</p>}

        {d && (
          <div className={cx("mx-auto flex max-w-sm items-center justify-center", print ? "mt-4 gap-4" : "mt-8 gap-5")}>
            <div className={cx("flex-1 whitespace-nowrap border-y py-2 uppercase", print ? "text-[11px] tracking-[0.14em]" : "text-[13px] tracking-[0.2em]")} style={{ borderColor: `${p.accent}66` }}>{d.weekday}</div>
            <div className="text-center leading-none">
              <div className={cx("font-semibold lining-nums", print ? "text-4xl" : "text-[3.4rem]")} style={{ fontFamily: `'${t.titleFont}', Georgia, serif`, color: p.accent }}>{d.day}</div>
            </div>
            <div className={cx("flex-1 whitespace-nowrap border-y py-2 uppercase", print ? "text-[11px] tracking-[0.14em]" : "text-[13px] tracking-[0.2em]")} style={{ borderColor: `${p.accent}66` }}>{d.month} {d.year}</div>
          </div>
        )}
        <div className={cx("mx-auto grid max-w-md", print ? "mt-3 gap-1.5 text-[13px]" : "mt-6 gap-3 text-[15.5px]")}>
          {d && block(<Clock className="size-4" />, <span>{cap(d.time)}</span>)}
          {(e.venue_name || e.venue_address) && block(<MapPin className="size-4" />, <><span className="font-semibold">{e.venue_name}</span>{e.venue_address && <span className="block text-sm" style={{ color: p.soft }}>{e.venue_address}</span>}</>)}
          {v.dress_code && block(<Shirt className="size-4" />, <>Vestimenta: <span className="font-semibold">{v.dress_code}</span></>)}
        </div>
        {e.venue_map_url && !print && (
          <a href={e.venue_map_url} target="_blank" rel="noreferrer" className="mx-auto mt-6 inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold" style={{ borderColor: p.accent, color: p.accent }}>
            <Navigation className="size-4" /> Cómo llegar
          </a>
        )}

        {v.show_countdown !== false && e.starts_at && !print && (
          <div className="mt-9"><p className="mb-3 text-[12px] uppercase tracking-[0.3em]" style={titleStyle}>Faltan</p><Countdown target={e.starts_at} palette={p} live={live} /></div>
        )}
        {v.show_schedule && !!v.schedule?.length && (
          <div className={print ? "mt-4" : "mt-10"}>
            <p className="mb-3 text-[12px] uppercase tracking-[0.3em]" style={titleStyle}>Itinerario</p>
            <ol className="mx-auto max-w-xs space-y-0 text-left">
              {v.schedule.map((s, i) => (
                <li key={i} className="relative flex gap-4 pb-3 pl-5">
                  <span className="absolute left-0 top-1.5 size-2.5 rounded-full" style={{ background: p.accent }} />
                  {i < v.schedule!.length - 1 && <span className="absolute left-[4.5px] top-4 h-full w-px" style={{ background: `${p.accent}55` }} />}
                  <span className="w-12 shrink-0 font-semibold lining-nums tabular-nums" style={{ color: p.accent }}>{s.time}</span><span>{s.title}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {v.gifts_text && (
          <div className={cx("mx-auto max-w-md rounded-2xl px-5 text-[15px] leading-relaxed", print ? "mt-3 py-2 text-[13px]" : "mt-9 py-4")} style={{ background: `${p.accent}10` }}>
            <Gift className="mx-auto mb-1.5 size-5" style={{ color: p.accent }} />
            <span className="whitespace-pre-line" style={{ color: p.soft }}>{v.gifts_text}</span>
          </div>
        )}
        {v.hashtag && <p className={cx("inline-flex items-center justify-center gap-1.5 font-semibold", print ? "mt-3 text-sm" : "mt-7 text-lg")} style={{ color: p.accent }}><Hash className="size-4" />{v.hashtag.replace(/^#/, "")}</p>}

        {children && <div className={cx("mx-auto w-full max-w-md border-t text-left", print ? "mt-auto pt-4" : "mt-10 pt-8")} style={{ borderColor: `${p.accent}40` }}>{children}</div>}
        {deadline && <p className={cx("text-xs", print ? "mt-3" : "mt-6")} style={{ color: p.soft }}>Por favor confirma tu asistencia antes del {deadline}.</p>}
      </div>
    </article>
  );
}
