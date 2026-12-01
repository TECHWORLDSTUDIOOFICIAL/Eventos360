import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Gift, Mail, MapPin, MessageCircle, Minus, Navigation, Phone, Plus, Quote,
  ShoppingBag, Sparkles, Tag, Trash2, X,
} from "lucide-react";
import { loadTemplateFonts } from "@/lib/invitationTemplates";
import { supabase } from "@/lib/supabase";
import { formatMoney } from "@/lib/format";
import {
  EVENT_TYPES, TAX_LABEL, formatPhone, cartTotals, discountLabel, finalPrice, hasDiscount, imageUrl, normalizeContent, sectionVisible, siteTemplate, sitePalette,
  whatsappDigits, whatsappLink, whatsappMessage, type CartLine, type PublicSiteData, type QuoteForm, type SectionKey, type SiteContent, type SiteItem,
  type SitePalette, type SiteTemplate,
} from "@/lib/sites";
import {
  Bauble, Blossom, Confetti, CornerFlourish, Firework, GradCap, Heart, PineBranch, SITE_KEYFRAMES, SITE_KEYFRAMES_2, SocialGlyph, Snowfall, Snowflake, Sparkle, Stripes, XStar,
} from "./SiteOrnaments";
import { WatercolorBouquet } from "@/components/invitations/Ornaments";
import type { SiteLayout } from "@/lib/sites";

interface Ctx { t: SiteTemplate; p: SitePalette; c: SiteContent; data: PublicSiteData; money: (n: number) => string; preview?: boolean; slug?: string }

/** Cuenta una visita (una por sesión) o un pedido enviado por WhatsApp. No guarda datos del visitante. */
export function trackSite(slug: string | undefined, kind: "view" | "whatsapp") {
  if (!slug) return;
  if (kind === "view") {
    try { const k = `e360:site:v:${slug}`; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { /* sin almacenamiento: se cuenta igual */ }
  }
  void supabase.rpc("site_track", { p_slug: slug, p_kind: kind }).then(() => undefined);
}

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");
/** Forma de la portada según el diseño. */
const SHAPE: Record<SiteLayout, "split" | "center" | "framed" | "left"> = {
  pine: "split", hearts: "split", cap: "split", confetti: "split", frost: "center", sparkle: "center", ribbon: "center",
  frame: "framed", floral: "framed", bold: "left", corporate: "left",
};
/** Diseños de líneas rectas (títulos sin serifa, alineados a la izquierda, botones menos redondeados). */
const plain = (l: SiteLayout) => l === "bold" || l === "corporate";

/** Adorno pequeño propio de cada diseño (divisores, pie de página, portada). */
function Glyph({ ctx, size = 20, color }: { ctx: Ctx; size?: number; color?: string }) {
  const { t, p } = ctx; const c = color ?? p.accent2;
  switch (t.layout) {
    case "pine": case "ribbon": return <XStar color={c} size={size} />;
    case "frost": return <Snowflake color={c} size={size + 4} strokeWidth={3} />;
    case "floral": return <Blossom color={c} center={p.accent} size={size + 2} />;
    case "sparkle": return <Sparkle color={c} size={size} />;
    case "hearts": return <Heart color={c} size={size} />;
    case "cap": return <GradCap color={p.accent} tassel={p.accent2} size={size + 12} />;
    case "confetti": return <span className="flex gap-1.5">{[p.accent, p.accent2, p.extra ?? p.accent].map((x, i) => <span key={i} className="size-2 rounded-full" style={{ background: x }} />)}</span>;
    case "frame": return <svg viewBox="0 0 20 20" width={size * 0.7} height={size * 0.7} aria-hidden><path d="M10 1 L19 10 L10 19 L1 10 Z" fill={c} /></svg>;
    default: return null;
  }
}
function Divider({ ctx, light }: { ctx: Ctx; light?: boolean }) {
  const { t, p } = ctx;
  if (plain(t.layout)) return <span className="block h-1.5 w-14 rounded-full" style={{ background: p.accent }} aria-hidden />;
  const line = light ? p.heroSoft : p.accent2;
  return (
    <div className="mx-auto flex w-44 items-center gap-3" aria-hidden>
      <span className="h-px flex-1" style={{ background: line, opacity: 0.6 }} /><Glyph ctx={ctx} size={18} /><span className="h-px flex-1" style={{ background: line, opacity: 0.6 }} />
    </div>
  );
}

const NAV: { k: SectionKey; label: string }[] = [{ k: "items", label: "Servicios" }, { k: "about", label: "Nosotros" }, { k: "gallery", label: "Galería" }, { k: "faq", label: "Preguntas" }, { k: "contact", label: "Contacto" }];

/**
 * Página pública del negocio. Se usa en la página real y en la vista previa del editor.
 * Todo el diseño responde al ancho de su contenedor (@container), así la vista previa
 * de "celular" dentro del editor se ve exactamente como en un teléfono.
 */
export function SiteRenderer({ data, preview, slug }: { data: PublicSiteData; preview?: boolean; slug?: string }) {
  const t = siteTemplate(data.template);
  const p = sitePalette(t, data.palette);
  const c = useMemo(() => normalizeContent(data.content, data.business, t.key), [data.content, data.business, t.key]);
  useEffect(() => { loadTemplateFonts(t.titleFont, t.bodyFont, ...(t.scriptFont ? [t.scriptFont] : [])); }, [t]);
  const money = (n: number) => formatMoney(n, data.business.currency, data.business.locale);
  const ctx: Ctx = { t, p, c, data, money, preview, slug };

  const [cart, setCart] = useState<Record<string, number>>({});
  const [sheet, setSheet] = useState(false);
  const lines: CartLine[] = c.items.list.filter((i) => cart[i.id]).map((item) => ({ item, qty: cart[item.id]! }));
  const setQty = (id: string, q: number) => setCart((s) => { const n = { ...s }; if (q <= 0) delete n[id]; else n[id] = Math.min(999, q); return n; });
  const phone = c.contact.whatsapp || data.business.phone;
  const visible = c.order.filter((k) => sectionVisible(c, k));

  const vars = {
    "--s-bg": p.bg, "--s-surface": p.surface, "--s-ink": p.ink, "--s-soft": p.soft, "--s-line": p.line,
    "--s-accent": p.accent, "--s-accent-ink": p.accentInk, "--s-accent2": p.accent2,
    background: p.bg, color: p.ink, fontFamily: `'${t.bodyFont}', system-ui, sans-serif`,
  } as CSSProperties;

  return (
    <div className="@container relative min-h-full" style={vars}>
      <style>{SITE_KEYFRAMES + SITE_KEYFRAMES_2}</style>
      <Header ctx={ctx} visible={visible} onQuote={() => setSheet(true)} />
      <Hero ctx={ctx} onQuote={() => setSheet(true)} hasItems={visible.includes("items")} />
      {visible.map((k) => (
        <div key={k} id={`s-${k}`} className="scroll-mt-20">
          {k === "promo" && <Promo ctx={ctx} />}
          {k === "items" && <Items ctx={ctx} cart={cart} setQty={setQty} />}
          {k === "about" && <About ctx={ctx} />}
          {k === "gallery" && <Gallery ctx={ctx} />}
          {k === "testimonials" && <Testimonials ctx={ctx} />}
          {k === "faq" && <Faq ctx={ctx} />}
          {k === "contact" && <Contact ctx={ctx} phone={phone} onQuote={() => setSheet(true)} />}
        </div>
      ))}
      <Footer ctx={ctx} />

      {/* Barra de lo elegido / botón de WhatsApp */}
      {lines.length > 0 ? (
        <button type="button" onClick={() => setSheet(true)}
          className="fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-xl items-center gap-3 rounded-2xl px-4 py-3 text-left shadow-[0_18px_40px_-12px_rgb(0_0_0/.45)] @3xl:bottom-5"
          style={{ background: p.accent, color: p.accentInk }}>
          <span className="relative grid size-10 shrink-0 place-items-center rounded-xl bg-white/15"><ShoppingBag className="size-5" />
            <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-white text-[11px] font-bold" style={{ color: p.accent }}>{lines.reduce((a, l) => a + l.qty, 0)}</span></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Tu selección ({lines.length})</span>
            <span className="block truncate text-xs opacity-85">{(() => { const tt = cartTotals(lines, data.business.tax_rate); return tt.priced ? `Total estimado ${money(tt.total)}` : "Precios a consultar"; })()}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold"><MessageCircle className="size-4" />Enviar</span>
        </button>
      ) : whatsappDigits(phone).length >= 8 && (
        <button type="button" onClick={() => setSheet(true)} aria-label="Cotizar por WhatsApp"
          className="fixed bottom-4 right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-[#1f9d55] px-5 font-semibold text-white shadow-[0_14px_30px_-10px_rgb(0_0_0/.5)] @3xl:bottom-6 @3xl:right-6">
          <MessageCircle className="size-5" /><span className="hidden @md:inline">Cotizar</span>
        </button>
      )}
      {sheet && <QuoteSheet ctx={ctx} lines={lines} setQty={setQty} phone={phone} onClose={() => setSheet(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------ piezas comunes
function SectionHead({ ctx, eyebrow, title, text, light }: { ctx: Ctx; eyebrow?: string; title: string; text?: string; light?: boolean }) {
  const { t, p } = ctx;
  const bold = plain(t.layout);
  return (
    <div className={cx("mx-auto mb-10 max-w-2xl @3xl:mb-12", bold ? "text-left @3xl:mx-0" : "text-center")}>
      {eyebrow && <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.28em]" style={{ color: light ? p.heroSoft : p.accent }}>{eyebrow}</p>}
      <h2 className={cx("text-balance leading-[1.08]", bold ? "text-[2.1rem] font-semibold tracking-tight @3xl:text-[2.9rem]" : "text-[2.2rem] @3xl:text-[3rem]",
        !bold && "font-medium", t.layout === "confetti" && "font-semibold")}
        style={{ fontFamily: `'${t.titleFont}', Georgia, serif`, color: light ? p.heroInk : p.ink }}>{title}</h2>
      <div className="mt-5"><Divider ctx={ctx} light={light} /></div>
      {text && <p className="mt-5 whitespace-pre-line text-[16.5px] leading-relaxed" style={{ color: light ? p.heroSoft : p.soft }}>{text}</p>}
    </div>
  );
}

function Btn({ ctx, children, onClick, href, variant = "solid", light, className }: { ctx: Ctx; children: ReactNode; onClick?: () => void; href?: string; variant?: "solid" | "outline"; light?: boolean; className?: string }) {
  const { p, t } = ctx;
  const style: CSSProperties = variant === "solid" ? { background: p.accent, color: p.accentInk } : { borderColor: light ? `${p.heroInk}66` : `${p.ink}33`, color: light ? p.heroInk : p.ink };
  const cls = cx("inline-flex min-h-12 items-center justify-center gap-2 px-6 text-[15px] font-semibold transition hover:brightness-110 active:scale-[.98]",
    plain(t.layout) ? "rounded-xl" : "rounded-full", variant === "outline" && "border bg-transparent hover:brightness-100 hover:opacity-80", className);
  return href ? <a href={href} target="_blank" rel="noreferrer" className={cls} style={style}>{children}</a> : <button type="button" onClick={onClick} className={cls} style={style}>{children}</button>;
}

// ------------------------------------------------------------------ encabezado
function Header({ ctx, visible, onQuote }: { ctx: Ctx; visible: SectionKey[]; onQuote: () => void }) {
  const { p, t, data, c } = ctx;
  const logo = imageUrl(data.business.logo_path ? `e:${data.business.logo_path}` : null);
  const [scrolled, setScrolled] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = ctx.preview ? ref.current?.closest<HTMLElement>("[data-site-scroll]") ?? null : null;
    const on = () => setScrolled((box ? box.scrollTop : window.scrollY) > 40);
    on(); (box ?? window).addEventListener("scroll", on, { passive: true });
    return () => (box ?? window).removeEventListener("scroll", on);
  }, [ctx.preview]);
  const solid = scrolled;
  const go = (k: SectionKey) => document.getElementById(`s-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <header ref={ref} className={cx("sticky top-0 z-20 transition-colors duration-300", solid && "shadow-[0_1px_0_0_var(--s-line)]")}
      style={{ background: solid ? `${p.bg}f2` : p.heroBg, backdropFilter: solid ? "saturate(1.4) blur(10px)" : undefined }}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 @3xl:h-[72px] @3xl:px-8">
        {logo && <img src={logo} alt="" className="size-9 shrink-0 rounded-lg object-contain @3xl:size-10" />}
        <span className="min-w-0 flex-1 truncate text-[17px] font-semibold @3xl:text-lg" style={{ fontFamily: `'${t.titleFont}', Georgia, serif`, color: solid ? p.ink : p.heroInk }}>{c.hero.title || data.business.name}</span>
        <nav className="hidden items-center gap-1 @4xl:flex">
          {NAV.filter((n) => visible.includes(n.k)).map((n) => (
            <button key={n.k} type="button" onClick={() => go(n.k)} className="rounded-full px-3 py-2 text-sm font-medium opacity-80 transition hover:opacity-100" style={{ color: solid ? p.ink : p.heroInk }}>{n.label}</button>
          ))}
        </nav>
        <button type="button" onClick={onQuote} className={cx("inline-flex h-10 shrink-0 items-center gap-1.5 px-4 text-sm font-semibold", plain(t.layout) ? "rounded-xl" : "rounded-full")}
          style={{ background: p.accent, color: p.accentInk }}><MessageCircle className="size-4" />Cotizar</button>
      </div>
    </header>
  );
}

// ------------------------------------------------------------------ portada
function Hero({ ctx, onQuote, hasItems }: { ctx: Ctx; onQuote: () => void; hasItems: boolean }) {
  const { t, p, c } = ctx;
  const img = imageUrl(c.hero.image);
  const shape = SHAPE[t.layout];
  const left = shape === "left";
  const title = (
    <h1 className={cx("text-balance leading-[1.02]", left ? "text-[2.8rem] font-semibold tracking-tight @xl:text-[3.6rem] @4xl:text-[4.6rem]"
      : t.layout === "confetti" ? "text-[2.9rem] font-semibold @xl:text-[3.8rem] @4xl:text-[4.6rem]"
      : t.layout === "ribbon" ? "text-[2.7rem] font-bold uppercase tracking-tight @xl:text-[3.5rem] @4xl:text-[4.3rem]"
      : shape === "center" ? "text-[2.9rem] font-medium @xl:text-[3.8rem] @4xl:text-[4.8rem]" : "text-[2.7rem] @xl:text-[3.5rem] @4xl:text-[4.4rem]")}
      style={{ fontFamily: `'${t.titleFont}', Georgia, serif`, color: p.heroInk }}>{c.hero.title}</h1>
  );
  const tagline = c.hero.tagline && (t.scriptFont
    ? <p className="mb-3 text-[2rem] leading-none @3xl:text-[2.6rem]" style={{ fontFamily: `'${t.scriptFont}', cursive`, color: t.layout === "floral" ? p.accent : p.accent2 }}>{c.hero.tagline}</p>
    : <p className="mb-4 text-[12.5px] font-semibold uppercase tracking-[0.32em]" style={{ color: left ? p.accent2 : t.layout === "confetti" || t.layout === "ribbon" ? p.accent : p.heroSoft }}>{c.hero.tagline}</p>);
  const actions = (
    <div className={cx("mt-8 flex flex-wrap gap-3", !left && "justify-center")}>
      <Btn ctx={ctx} onClick={onQuote}><MessageCircle className="size-[18px]" />{c.hero.cta || "Cotizar por WhatsApp"}</Btn>
      {hasItems && <Btn ctx={ctx} variant="outline" light onClick={() => document.getElementById("s-items")?.scrollIntoView({ behavior: "smooth" })}>Ver servicios</Btn>}
    </div>
  );
  const badge = !left && t.layout !== "confetti" && t.layout !== "frame" && t.layout !== "floral" && (
    <div className={cx("mb-5 flex justify-center", t.layout === "pine" || t.layout === "sparkle" ? "e360-twinkle" : "")} style={t.layout === "pine" || t.layout === "sparkle" ? { animation: "e360-twinkle 3s ease-in-out infinite" } : undefined}>
      {t.layout === "pine" ? <XStar color={p.accent2} size={44} /> : t.layout === "frost" ? <Snowflake color={p.heroSoft} size={34} strokeWidth={2.4} />
        : t.layout === "sparkle" ? <Sparkle color={p.accent2} size={34} /> : t.layout === "hearts" ? <Heart color={p.accent2} size={34} />
        : t.layout === "cap" ? <GradCap color={p.accent2} tassel={p.heroInk} size={64} /> : t.layout === "ribbon" ? <XStar color={p.accent} size={36} /> : null}
    </div>
  );
  const textBlock = (align: "center" | "left") => (
    <div className={cx("relative", align === "center" ? "mx-auto max-w-3xl text-center" : "max-w-2xl")}>
      {badge}{tagline}{title}
      {c.hero.text && <p className={cx("mt-6 whitespace-pre-line text-[17px] leading-relaxed @3xl:text-[18.5px]", align === "center" && "mx-auto max-w-2xl")} style={{ color: p.heroSoft }}>{c.hero.text}</p>}
      {actions}
    </div>
  );

  // --- capas de fondo de cada diseño
  const decor = (() => {
    switch (t.layout) {
      case "pine": return <>
        <Snowfall color="#ffffff" count={42} />
        <PineBranch color={p.extra ?? "#2d6b4b"} shade="#3b2a1a" width={340} className="pointer-events-none absolute -left-16 -top-6 opacity-95 @3xl:-left-6 @3xl:w-[420px]" />
        <PineBranch color={p.extra ?? "#2d6b4b"} shade="#3b2a1a" width={340} flip className="pointer-events-none absolute -right-16 -top-6 opacity-95 @3xl:-right-6 @3xl:w-[420px]" />
        <Bauble color={p.accent} cap={p.accent2} size={40} string={46} className="e360-sway pointer-events-none absolute left-[18%] top-3 hidden origin-top @xl:block" style={{ animation: "e360-sway 5s ease-in-out infinite" }} />
        <Bauble color={p.accent2} cap={p.accent2} size={30} string={78} className="e360-sway pointer-events-none absolute left-[8%] top-6 origin-top" style={{ animation: "e360-sway 6s ease-in-out .6s infinite" }} />
        <Bauble color={p.accent2} cap={p.accent2} size={34} string={64} className="e360-sway pointer-events-none absolute right-[9%] top-6 origin-top" style={{ animation: "e360-sway 5.5s ease-in-out .3s infinite" }} />
        <Bauble color={p.accent} cap={p.accent2} size={44} string={30} className="e360-sway pointer-events-none absolute right-[20%] top-2 hidden origin-top @xl:block" style={{ animation: "e360-sway 6.5s ease-in-out .9s infinite" }} />
      </>;
      case "frost": return <>
        <Snowfall color={p.heroInk} count={28} />
        {[[6, 14, 120, .14], [78, 8, 170, .1], [88, 58, 90, .16], [14, 66, 70, .12], [46, 4, 60, .1]].map(([l, tp, sz, o], i) => (
          <Snowflake key={i} color={p.heroInk} size={sz} strokeWidth={1.2} className="pointer-events-none absolute" style={{ left: `${l}%`, top: `${tp}%`, opacity: o }} />))}
      </>;
      case "sparkle": return <>
        <Snowfall color={p.accent2} count={30} />
        {[[-6, 4, 150, 0], [74, 2, 220, 1.2], [80, 56, 120, .6], [10, 58, 120, 1.8], [44, -6, 110, 2.4]].map(([l, tp, sz, dl], i) => (
          <Firework key={i} color={i % 2 ? p.accent2 : p.accent} size={sz} className={cx("e360-pop pointer-events-none absolute", i % 2 === 1 || i === 4 ? "hidden @3xl:block" : "opacity-60 @3xl:opacity-100")}
            style={{ left: `${l}%`, top: `${tp}%`, animation: `e360-pop 3.6s ease-in-out ${dl}s infinite` }} />))}
        {[[22, 30], [64, 22], [90, 30], [30, 80], [70, 78]].map(([l, tp], i) => <Sparkle key={i} color={p.accent2} size={14 + (i % 3) * 6} className="e360-twinkle pointer-events-none absolute" style={{ left: `${l}%`, top: `${tp}%`, animation: `e360-twinkle ${2.4 + i * .4}s ease-in-out infinite` }} />)}
      </>;
      case "hearts": return <>
        {Array.from({ length: 14 }, (_, i) => {
          const r = (n: number) => { const x = Math.sin(i * 9.17 + n * 3.1) * 1000; return x - Math.floor(x); };
          return <Heart key={i} color={i % 3 ? p.accent2 : p.heroInk} outline={i % 2 === 0} size={14 + r(1) * 26} className="e360-float pointer-events-none absolute"
            style={{ left: `${r(2) * 96}%`, bottom: -40, opacity: 0, animation: `e360-float ${9 + r(3) * 8}s linear ${-r(4) * 14}s infinite` }} />;
        })}
      </>;
      case "cap": return <>
        <Snowfall color={p.accent2} count={20} />
        {[[5, 12, 70, -18], [82, 8, 90, 14], [88, 60, 60, -10], [8, 64, 56, 12]].map(([l, tp, sz, rot], i) => (
          <GradCap key={i} color={p.heroInk} tassel={p.accent2} size={sz} className="pointer-events-none absolute opacity-15" style={{ left: `${l}%`, top: `${tp}%`, transform: `rotate(${rot}deg)` }} />))}
        {[[26, 18], [70, 30], [16, 40], [92, 40], [52, 6]].map(([l, tp], i) => <span key={i} className="e360-twinkle pointer-events-none absolute" style={{ left: `${l}%`, top: `${tp}%`, animation: `e360-twinkle ${2.6 + i * .5}s ease-in-out infinite` }}><XStar color={p.accent2} size={10 + (i % 3) * 6} /></span>)}
      </>;
      case "confetti": return (
        <div className="pointer-events-none absolute inset-0" style={{ WebkitMaskImage: "radial-gradient(ellipse 38% 46% at 50% 52%, transparent 55%, #000 100%)", maskImage: "radial-gradient(ellipse 38% 46% at 50% 52%, transparent 55%, #000 100%)" }}>
          <Confetti colors={[p.accent, p.accent2, p.extra ?? p.accent, p.heroInk]} count={70} />
        </div>);
      case "ribbon": return <>
        <Stripes a={p.accent} b="#ffffff" className="top-0" />
        <Stripes a={p.accent} b="#ffffff" className="bottom-0" />
        {[[6, 30, 26], [88, 26, 34], [12, 72, 18], [82, 70, 22], [50, 14, 14]].map(([l, tp, sz], i) => <span key={i} className="pointer-events-none absolute opacity-25" style={{ left: `${l}%`, top: `${tp}%` }}><XStar color={p.extra ?? p.accent} size={sz} /></span>)}
      </>;
      default: return null;
    }
  })();

  const centerImg = img && (
    <div className="mx-auto mt-14 max-w-5xl overflow-hidden rounded-[28px] p-2 shadow-[0_40px_80px_-40px_rgb(0_0_0/.55)]" style={{ background: `${p.heroInk}22`, border: `1px solid ${p.heroInk}33` }}>
      <img src={img} alt="" className="aspect-[16/9] w-full rounded-[22px] object-cover" />
    </div>
  );

  if (shape === "split") return (
    <section className="relative overflow-hidden" style={{ background: t.layout === "pine" ? `radial-gradient(120% 90% at 50% 0%, ${p.extra ?? p.heroBg} 0%, ${p.heroBg} 62%)` : p.heroBg }}>
      {decor}
      <div className={cx("relative mx-auto max-w-6xl px-5 pb-20 @3xl:px-8 @3xl:pb-28", t.layout === "pine" ? "pt-24 @3xl:pt-32" : "pt-20 @3xl:pt-28", img && "@4xl:grid @4xl:grid-cols-[1.1fr_.9fr] @4xl:items-center @4xl:gap-14")}>
        {textBlock("center")}
        {img && (
          <div className="relative mx-auto mt-12 w-full max-w-md @4xl:mt-0">
            <div className="overflow-hidden rounded-t-[999px] rounded-b-3xl border-[6px] shadow-[0_30px_60px_-25px_rgb(0_0_0/.6)]" style={{ borderColor: t.layout === "confetti" ? p.accent : p.accent2 }}>
              <img src={img} alt="" className="aspect-[4/5] w-full object-cover" />
            </div>
            {t.layout === "pine" && <Bauble color={p.accent} cap={p.accent2} size={50} string={20} className="pointer-events-none absolute -right-4 -top-2" />}
            {t.layout === "hearts" && <Heart color={p.accent2} size={46} className="pointer-events-none absolute -right-3 -top-3" />}
            {t.layout === "cap" && <GradCap color={p.accent2} tassel={p.heroInk} size={72} className="pointer-events-none absolute -right-6 -top-6 rotate-12" />}
          </div>
        )}
      </div>
      {t.layout === "pine" && <svg viewBox="0 0 1440 60" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-10 w-full @3xl:h-14" aria-hidden><path d="M0 60 V30 Q 120 0 240 24 T 480 22 T 720 26 T 960 20 T 1200 26 T 1440 18 V60 Z" fill={p.bg} /></svg>}
    </section>
  );

  if (shape === "center") return (
    <section className="relative overflow-hidden" style={{ background: t.layout === "frost" ? `linear-gradient(180deg, ${p.heroBg} 0%, ${p.heroBg} 70%, ${p.bg} 100%)` : p.heroBg }}>
      {decor}
      <div className={cx("relative mx-auto max-w-6xl px-5 pb-16 @3xl:px-8 @3xl:pb-24", t.layout === "ribbon" ? "pt-24 @3xl:pt-32" : "pt-24 @3xl:pt-32")}>
        {textBlock("center")}
        {centerImg}
      </div>
    </section>
  );

  if (shape === "framed") return (
    <section className="relative px-3 pb-6 pt-3 @3xl:px-6 @3xl:pt-6" style={{ background: p.bg }}>
      <div className="relative overflow-hidden rounded-[28px]" style={{ background: p.heroBg }}>
        {t.layout === "floral" ? <>
          <WatercolorBouquet flower={p.accent} flower2={p.accent2} leaf={p.extra ?? p.accent} size={260} className="pointer-events-none absolute -left-14 -top-14 @3xl:-left-6 @3xl:-top-8" />
          <WatercolorBouquet flower={p.accent} flower2={p.accent2} leaf={p.extra ?? p.accent} size={260} flip seed={7} className="pointer-events-none absolute -bottom-14 -right-14 @3xl:-bottom-8 @3xl:-right-6" />
        </> : <>
          <div className="pointer-events-none absolute inset-3 rounded-[22px] border" style={{ borderColor: p.accent2 }} />
          <div className="pointer-events-none absolute inset-[18px] rounded-[18px] border" style={{ borderColor: `${p.accent2}88` }} />
          {[0, 90, 180, 270].map((r) => <CornerFlourish key={r} color={p.accent} size={64} rotate={r}
            className={cx("pointer-events-none absolute", r === 0 && "left-4 top-4", r === 90 && "right-4 top-4", r === 180 && "bottom-4 right-4", r === 270 && "bottom-4 left-4")} />)}
        </>}
        <div className={cx("relative mx-auto max-w-6xl px-8 py-20 @3xl:px-14 @3xl:py-28", img && "@4xl:grid @4xl:grid-cols-2 @4xl:items-center @4xl:gap-14")}>
          {textBlock("center")}
          {img && <div className="mx-auto mt-12 w-full max-w-sm @4xl:mt-0"><div className="overflow-hidden rounded-t-[999px] rounded-b-2xl" style={{ boxShadow: `0 0 0 6px ${p.heroBg}, 0 0 0 7.5px ${p.accent}` }}><img src={img} alt="" className="aspect-[4/5] w-full object-cover" /></div></div>}
        </div>
      </div>
    </section>
  );

  // left: Moderna y Corporativa
  return (
    <section className="relative overflow-hidden" style={{ background: p.heroBg }}>
      {t.layout === "corporate" ? <>
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: `linear-gradient(${p.heroInk} 1px, transparent 1px), linear-gradient(90deg, ${p.heroInk} 1px, transparent 1px)`, backgroundSize: "56px 56px" }} />
        <div className="pointer-events-none absolute -right-20 top-0 h-full w-1/3 -skew-x-12 opacity-20" style={{ background: `linear-gradient(180deg, ${p.accent}, transparent)` }} />
        <div className="pointer-events-none absolute bottom-0 left-0 h-1 w-full" style={{ background: `linear-gradient(90deg, ${p.accent}, ${p.accent2}, transparent)` }} />
      </> : <>
        <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full opacity-25" style={{ background: p.accent }} />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full opacity-10" style={{ background: p.accent2 }} />
      </>}
      <div className={cx("relative mx-auto max-w-6xl px-5 pb-16 pt-20 @3xl:px-8 @3xl:pb-24 @3xl:pt-28", img && "@4xl:grid @4xl:grid-cols-[1.15fr_.85fr] @4xl:items-center @4xl:gap-12")}>
        {textBlock("left")}
        {img && <div className="mt-12 @4xl:mt-0"><img src={img} alt="" className={cx("aspect-[4/5] w-full object-cover shadow-[0_40px_80px_-40px_rgb(0_0_0/.7)]", t.layout === "corporate" ? "rounded-2xl" : "rounded-3xl")} /></div>}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ promoción
function Promo({ ctx }: { ctx: Ctx }) {
  const { p, t, c, data } = ctx;
  const until = c.promo.ends_on ? new Intl.DateTimeFormat(data.business.locale || "es-NI", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${c.promo.ends_on}T00:00:00Z`)) : null;
  const deco = !plain(t.layout);
  return (
    <section className="px-4 pt-10 @3xl:px-8 @3xl:pt-14">
      <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl px-6 py-8 text-center @3xl:px-12 @3xl:py-10" style={{ background: p.accent, color: p.accentInk }}>
        {deco && <><span className="pointer-events-none absolute -left-4 -top-4 opacity-20"><Glyph ctx={ctx} size={90} color={p.accentInk} /></span><span className="pointer-events-none absolute -bottom-4 -right-2 opacity-20"><Glyph ctx={ctx} size={64} color={p.accentInk} /></span></>}
        <div className="relative">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-white/15">{t.seasonal ? <Gift className="size-6" /> : <Tag className="size-6" />}</span>
          {c.promo.title && <h2 className="text-balance text-[1.9rem] leading-tight @3xl:text-[2.4rem]" style={{ fontFamily: `'${t.titleFont}', Georgia, serif` }}>{c.promo.title}</h2>}
          {c.promo.text && <p className="mx-auto mt-3 max-w-2xl whitespace-pre-line text-[16.5px] leading-relaxed opacity-90">{c.promo.text}</p>}
          {until && <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold">Válido hasta el {until}</p>}
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ servicios y productos
function PriceBlock({ ctx, item, big }: { ctx: Ctx; item: SiteItem; big?: boolean }) {
  const { p, money } = ctx;
  const fp = finalPrice(item);
  if (fp == null) return <p className="text-[15px] font-semibold" style={{ color: p.accent }}>Precio a consultar</p>;
  return (
    <div>
      {hasDiscount(item) && <p className="text-sm line-through" style={{ color: p.soft }}>{money(item.price!)}</p>}
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        <span className={cx("font-semibold tabular-nums", big ? "text-2xl" : "text-[1.35rem]")} style={{ color: p.ink }}>{money(fp)}</span>
        {item.unit && <span className="text-sm" style={{ color: p.soft }}>{item.unit}</span>}
      </p>
      {TAX_LABEL[item.tax] && <p className="text-xs font-medium" style={{ color: p.soft }}>{TAX_LABEL[item.tax]}</p>}
    </div>
  );
}

function Items({ ctx, cart, setQty }: { ctx: Ctx; cart: Record<string, number>; setQty: (id: string, q: number) => void }) {
  const { p, t, c, data } = ctx;
  const list = c.items.list.filter((i) => i.name.trim());
  const cats = [...new Set(list.map((i) => i.category.trim()).filter(Boolean))];
  const [cat, setCat] = useState<string | null>(null);
  const shown = cat ? list.filter((i) => i.category.trim() === cat) : list;
  return (
    <section className="px-4 py-16 @3xl:px-8 @3xl:py-24">
      <div className="mx-auto max-w-6xl">
        <SectionHead ctx={ctx} eyebrow={t.season === "Navidad" ? "Temporada navideña" : t.season ?? "Lo que ofrecemos"} title={c.items.title} text={c.items.text} />
        {cats.length > 1 && (
          <div className={cx("-mx-4 mb-8 flex gap-2 overflow-x-auto px-4 pb-1", !plain(t.layout) && "@3xl:justify-center")}>
            {[null, ...cats].map((k) => (
              <button key={k ?? "all"} type="button" onClick={() => setCat(k)} className="shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition"
                style={cat === k ? { background: p.ink, color: p.bg, borderColor: p.ink } : { borderColor: p.line, color: p.ink, background: p.surface }}>{k ?? "Todo"}</button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 gap-5 @xl:grid-cols-2 @4xl:grid-cols-3 @3xl:gap-6">
          {shown.map((i) => {
            const img = imageUrl(i.image);
            const q = cart[i.id] ?? 0;
            const off = discountLabel(i, data.business.currency, data.business.locale);
            return (
              <article key={i.id} className={cx("group flex flex-col overflow-hidden border transition", plain(t.layout) ? "rounded-2xl" : "rounded-3xl")}
                style={{ background: p.surface, borderColor: q ? p.accent : p.line, boxShadow: q ? `0 0 0 1px ${p.accent}` : undefined }}>
                <div className={cx("relative overflow-hidden", img ? "aspect-[4/3]" : "aspect-[16/7]")} style={{ background: `${p.accent2}22` }}>
                  {img ? <img src={img} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : <ItemArt ctx={ctx} />}
                  {off && <span className="absolute left-3 top-3 rounded-full px-3 py-1 text-[13px] font-bold shadow" style={{ background: p.accent, color: p.accentInk }}>{off}</span>}
                  {i.category && <span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1 text-[12px] font-semibold text-neutral-800 backdrop-blur">{i.category}</span>}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-[1.2rem] font-semibold leading-snug" style={{ fontFamily: plain(t.layout) ? undefined : `'${t.titleFont}', Georgia, serif`, fontSize: plain(t.layout) ? undefined : "1.4rem" }}>{i.name}</h3>
                  {i.description && <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed" style={{ color: p.soft }}>{i.description}</p>}
                  <div className="mt-auto flex items-end justify-between gap-3 pt-5">
                    <PriceBlock ctx={ctx} item={i} />
                    {q === 0 ? (
                      <button type="button" onClick={() => setQty(i.id, 1)} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition active:scale-95"
                        style={{ background: p.accent, color: p.accentInk }}><Plus className="size-4" />Agregar</button>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1 rounded-full border p-1" style={{ borderColor: p.accent }}>
                        <button type="button" onClick={() => setQty(i.id, q - 1)} className="grid size-9 place-items-center rounded-full" style={{ color: p.accent }} aria-label={`Quitar uno de ${i.name}`}>{q === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}</button>
                        <input type="number" inputMode="numeric" min={1} value={q} onChange={(e) => setQty(i.id, Math.max(1, Number(e.target.value) || 1))}
                          className="w-10 bg-transparent text-center text-sm font-semibold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" aria-label={`Cantidad de ${i.name}`} />
                        <button type="button" onClick={() => setQty(i.id, q + 1)} className="grid size-9 place-items-center rounded-full" style={{ background: p.accent, color: p.accentInk }} aria-label={`Agregar otro ${i.name}`}><Plus className="size-4" /></button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** Imagen de reemplazo cuando un producto no tiene foto (adorno de la plantilla). */
function ItemArt({ ctx }: { ctx: Ctx }) {
  const { t, p } = ctx;
  return (
    <div className="grid size-full place-items-center" style={{ background: `radial-gradient(circle at 30% 20%, ${p.accent2}40, transparent 60%), ${p.accent2}1f` }}>
      {t.layout === "pine" ? <Bauble color={p.accent} cap={p.accent2} size={44} string={18} /> : t.layout === "frost" ? <Snowflake color={p.accent} size={52} strokeWidth={2} />
        : t.layout === "frame" ? <CornerFlourish color={p.accent} size={60} /> : t.layout === "floral" ? <Blossom color={p.accent2} center={p.accent} size={56} />
        : t.layout === "hearts" ? <Heart color={p.accent} size={50} /> : t.layout === "cap" ? <GradCap color={p.accent} tassel={p.accent2} size={70} />
        : t.layout === "sparkle" ? <Sparkle color={p.accent} size={46} /> : t.layout === "ribbon" ? <XStar color={p.accent} size={46} />
        : t.layout === "confetti" ? <span className="relative block h-full w-full"><Confetti colors={[p.accent, p.accent2, p.extra ?? p.accent]} count={18} /></span>
        : <Sparkles className="size-12" style={{ color: p.accent }} />}
    </div>
  );
}

// ------------------------------------------------------------------ nosotros
function About({ ctx }: { ctx: Ctx }) {
  const { p, c } = ctx;
  const img = imageUrl(c.about.image);
  const hl = c.about.highlights.filter((h) => h.trim());
  return (
    <section className="px-4 py-16 @3xl:px-8 @3xl:py-24" style={{ background: p.surface }}>
      <div className={cx("mx-auto max-w-6xl", img && "@4xl:grid @4xl:grid-cols-2 @4xl:items-center @4xl:gap-16")}>
        {img && <img src={img} alt="" loading="lazy" className="mb-10 aspect-[4/3] w-full rounded-3xl object-cover @4xl:mb-0 @4xl:aspect-[4/5]" />}
        <div>
          <SectionHead ctx={ctx} eyebrow="Nosotros" title={c.about.title} />
          {c.about.text && <p className={cx("whitespace-pre-line text-[17px] leading-[1.75]", !img && "mx-auto max-w-3xl text-center")} style={{ color: p.soft }}>{c.about.text}</p>}
          {hl.length > 0 && (
            <ul className={cx("mt-8 grid gap-3 @md:grid-cols-2", !img && "mx-auto max-w-3xl")}>
              {hl.map((h, k) => (
                <li key={k} className="flex items-start gap-3 rounded-2xl border px-4 py-3 text-[15px] font-medium" style={{ borderColor: p.line, background: p.bg }}>
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full" style={{ background: p.accent, color: p.accentInk }}><Check className="size-3.5" /></span>{h}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ galería
function Gallery({ ctx }: { ctx: Ctx }) {
  const { c, p } = ctx;
  const imgs = c.gallery.images.map(imageUrl).filter((u): u is string => !!u);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    if (open == null) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); if (e.key === "ArrowRight") setOpen((i) => (i! + 1) % imgs.length); if (e.key === "ArrowLeft") setOpen((i) => (i! - 1 + imgs.length) % imgs.length); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [open, imgs.length]);
  return (
    <section className="px-4 py-16 @3xl:px-8 @3xl:py-24">
      <div className="mx-auto max-w-6xl">
        <SectionHead ctx={ctx} eyebrow="Galería" title={c.gallery.title} text={c.gallery.text} />
        <div className="columns-2 gap-3 @3xl:columns-3 @3xl:gap-4">
          {imgs.map((u, i) => (
            <button key={u} type="button" onClick={() => setOpen(i)} className="mb-3 block w-full overflow-hidden rounded-2xl @3xl:mb-4" aria-label={`Ver foto ${i + 1}`}>
              <img src={u} alt="" loading="lazy" className="w-full transition duration-500 hover:scale-[1.03]" />
            </button>
          ))}
        </div>
      </div>
      {open != null && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-3" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <img src={imgs[open]} alt="" className="max-h-[86%] max-w-full rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
          <button type="button" className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-white/15 text-white" aria-label="Cerrar"><X className="size-5" /></button>
          {imgs.length > 1 && <>
            <button type="button" onClick={(e) => { e.stopPropagation(); setOpen((open - 1 + imgs.length) % imgs.length); }} className="absolute left-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white" aria-label="Anterior"><ChevronLeft className="size-6" /></button>
            <button type="button" onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % imgs.length); }} className="absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white" aria-label="Siguiente"><ChevronRight className="size-6" /></button>
          </>}
          <p className="absolute bottom-4 text-sm text-white/70">{open + 1} de {imgs.length}</p>
        </div>
      )}
      <span className="hidden" style={{ color: p.ink }} />
    </section>
  );
}

// ------------------------------------------------------------------ testimonios
function Testimonials({ ctx }: { ctx: Ctx }) {
  const { c, p, t } = ctx;
  const list = c.testimonials.list.filter((x) => x.text.trim());
  return (
    <section className="px-4 py-16 @3xl:px-8 @3xl:py-24" style={{ background: p.surface }}>
      <div className="mx-auto max-w-6xl">
        <SectionHead ctx={ctx} eyebrow="Testimonios" title={c.testimonials.title} />
        <div className="grid gap-5 @xl:grid-cols-2 @4xl:grid-cols-3">
          {list.map((x) => (
            <figure key={x.id} className="flex flex-col rounded-3xl border p-6" style={{ borderColor: p.line, background: p.bg }}>
              <Quote className="size-7" style={{ color: p.accent2 }} />
              <blockquote className="mt-3 flex-1 whitespace-pre-line text-[16px] leading-relaxed" style={{ fontFamily: plain(t.layout) ? undefined : `'${t.titleFont}', Georgia, serif`, fontSize: plain(t.layout) ? undefined : "1.15rem" }}>{x.text}</blockquote>
              <figcaption className="mt-5 text-sm"><span className="font-semibold">{x.name || "Cliente"}</span>{x.event && <span style={{ color: p.soft }}> · {x.event}</span>}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ preguntas
function Faq({ ctx }: { ctx: Ctx }) {
  const { c, p } = ctx;
  return (
    <section className="px-4 py-16 @3xl:px-8 @3xl:py-24">
      <div className="mx-auto max-w-3xl">
        <SectionHead ctx={ctx} eyebrow="Dudas" title={c.faq.title} />
        <div className="divide-y rounded-3xl border" style={{ borderColor: p.line, background: p.surface }}>
          {c.faq.list.filter((f) => f.q.trim() && f.a.trim()).map((f) => (
            <details key={f.id} className="group px-5 py-1 [&_summary::-webkit-details-marker]:hidden" style={{ borderColor: p.line }}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-semibold">
                {f.q}<ChevronDown className="size-5 shrink-0 transition group-open:rotate-180" style={{ color: p.accent }} />
              </summary>
              <p className="whitespace-pre-line pb-5 text-[15.5px] leading-relaxed" style={{ color: p.soft }}>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ contacto
function Contact({ ctx, phone, onQuote }: { ctx: Ctx; phone: string | null; onQuote: () => void }) {
  const { c, p, t, data } = ctx;
  const k = c.contact;
  const tel = (k.phone || data.business.phone || "").trim();
  const map = k.map_url.trim() || (k.address.trim() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.address)}` : "");
  const socials = ([["instagram", k.instagram], ["facebook", k.facebook], ["tiktok", k.tiktok]] as const).filter(([, v]) => v.trim());
  const socialUrl = (kind: string, v: string) => /^https?:\/\//.test(v) ? v : kind === "instagram" ? `https://instagram.com/${v.replace(/^@/, "")}` : kind === "tiktok" ? `https://www.tiktok.com/@${v.replace(/^@/, "")}` : `https://facebook.com/${v.replace(/^@/, "")}`;
  const card = (icon: ReactNode, label: string, value: ReactNode, href?: string) => {
    const inner = (<><span className="grid size-11 shrink-0 place-items-center rounded-2xl" style={{ background: `${p.accent}14`, color: p.accent }}>{icon}</span>
      <span className="min-w-0"><span className="block text-xs font-semibold uppercase tracking-wider" style={{ color: p.soft }}>{label}</span><span className="block break-words text-[15.5px] font-medium">{value}</span></span></>);
    return href ? <a href={href} target="_blank" rel="noreferrer" className="flex items-center gap-4 rounded-2xl border p-4 transition hover:-translate-y-0.5" style={{ borderColor: p.line, background: p.surface }}>{inner}</a>
      : <div className="flex items-center gap-4 rounded-2xl border p-4" style={{ borderColor: p.line, background: p.surface }}>{inner}</div>;
  };
  return (
    <section className="px-4 py-16 @3xl:px-8 @3xl:py-24" style={{ background: plain(t.layout) ? p.surface : undefined }}>
      <div className="mx-auto max-w-5xl">
        <SectionHead ctx={ctx} eyebrow="Contacto" title={k.title} text={k.text} />
        <div className="grid gap-3 @xl:grid-cols-2">
          {whatsappDigits(phone).length >= 8 && card(<MessageCircle className="size-5" />, "WhatsApp", formatPhone(phone), whatsappLink(phone, `¡Hola, ${data.business.name}! Vi su página web y quiero más información.`) ?? undefined)}
          {tel && card(<Phone className="size-5" />, "Teléfono", formatPhone(tel), `tel:${tel.replace(/[^\d+]/g, "")}`)}
          {k.email.trim() && card(<Mail className="size-5" />, "Correo", k.email, `mailto:${k.email.trim()}`)}
          {k.address.trim() && card(<MapPin className="size-5" />, "Dirección", k.address, map || undefined)}
          {k.hours.trim() && card(<Clock className="size-5" />, "Horario", <span className="whitespace-pre-line">{k.hours}</span>)}
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Btn ctx={ctx} onClick={onQuote}><MessageCircle className="size-[18px]" />Cotizar por WhatsApp</Btn>
          {map && <Btn ctx={ctx} variant="outline" href={map}><Navigation className="size-4" />Cómo llegar</Btn>}
        </div>
        {socials.length > 0 && (
          <div className="mt-8 flex justify-center gap-3">
            {socials.map(([kind, v]) => (
              <a key={kind} href={socialUrl(kind, v)} target="_blank" rel="noreferrer" aria-label={kind} className="grid size-12 place-items-center rounded-full border transition hover:-translate-y-0.5" style={{ borderColor: p.line, color: p.ink, background: p.surface }}>
                <SocialGlyph kind={kind} className="size-5" />
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Footer({ ctx }: { ctx: Ctx }) {
  const { p, t, c, data } = ctx;
  return (
    <footer className="px-4 pb-28 pt-12 text-center @3xl:pb-24" style={{ background: p.heroBg, color: p.heroSoft }}>
      {!plain(t.layout) && <div className="mb-4 flex justify-center"><Glyph ctx={ctx} size={26} /></div>}
      <p className="text-lg font-semibold" style={{ fontFamily: `'${t.titleFont}', Georgia, serif`, color: p.heroInk }}>{c.hero.title || data.business.name}</p>
      <p className="mt-2 text-sm">© {new Date().getFullYear()} {data.business.name}. Todos los derechos reservados.</p>
      <a href={`${import.meta.env.BASE_URL}`} target="_blank" rel="noreferrer" className="mt-4 inline-block text-xs opacity-70 hover:opacity-100">Página creada con Eventos360</a>
    </footer>
  );
}

// ------------------------------------------------------------------ enviar por WhatsApp
function QuoteSheet({ ctx, lines, setQty, phone, onClose }: { ctx: Ctx; lines: CartLine[]; setQty: (id: string, q: number) => void; phone: string | null; onClose: () => void }) {
  const { p, data, money, t } = ctx;
  const [f, setF] = useState<QuoteForm>({ name: "", eventType: "", date: "", guests: "", place: "", message: "" });
  const [err, setErr] = useState<string | null>(null);
  const tt = cartTotals(lines, data.business.tax_rate);
  const ok = whatsappDigits(phone).length >= 8;
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const set = <K extends keyof QuoteForm>(k: K, v: string) => setF((s) => ({ ...s, [k]: v }));
  function send() {
    if (!f.name.trim()) return setErr("Escribe tu nombre para que sepan quién les escribe.");
    const url = whatsappLink(phone, whatsappMessage(data.business, lines, f));
    if (!url) return setErr("Este negocio aún no tiene WhatsApp configurado.");
    if (!ctx.preview) trackSite(ctx.slug, "whatsapp");
    window.open(url, "_blank", "noopener");
  }
  const input = "h-12 w-full rounded-xl border px-3.5 text-[15px] outline-none transition focus:ring-2";
  const ist: CSSProperties = { borderColor: p.line, background: p.bg, color: p.ink, ["--tw-ring-color" as string]: `${p.accent}55` };
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 @3xl:items-center @3xl:p-6" onClick={onClose} role="dialog" aria-modal="true" aria-label="Cotizar por WhatsApp">
      <div className="flex max-h-[94%] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl @3xl:rounded-3xl" style={{ background: p.surface, color: p.ink, animation: "e360-sheet .25s ease-out" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: p.line }}>
          <div>
            <h2 className="text-lg font-semibold" style={{ fontFamily: plain(t.layout) ? undefined : `'${t.titleFont}', Georgia, serif`, fontSize: plain(t.layout) ? undefined : "1.35rem" }}>Cotizar por WhatsApp</h2>
            <p className="text-xs" style={{ color: p.soft }}>Se abrirá WhatsApp con tu mensaje listo para enviar.</p>
          </div>
          <button type="button" onClick={onClose} className="grid size-10 place-items-center rounded-full" style={{ background: `${p.ink}0d` }} aria-label="Cerrar"><X className="size-5" /></button>
        </div>
        <div className="space-y-5 overflow-y-auto px-5 py-5">
          {lines.length > 0 ? (
            <div>
              <p className="mb-2 text-sm font-semibold">Lo que elegiste</p>
              <ul className="divide-y rounded-2xl border" style={{ borderColor: p.line }}>
                {lines.map(({ item, qty }) => {
                  const fp = finalPrice(item);
                  return (
                    <li key={item.id} className="flex items-center gap-3 px-3.5 py-3" style={{ borderColor: p.line }}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium">{item.name}</span>
                        <span className="block text-xs" style={{ color: p.soft }}>{fp == null ? "Precio a consultar" : `${money(fp)}${item.unit ? ` ${item.unit}` : ""}${item.tax === "plus" ? " + IVA" : item.tax === "included" ? " · IVA incluido" : ""}`}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <button type="button" onClick={() => setQty(item.id, qty - 1)} className="grid size-8 place-items-center rounded-full border" style={{ borderColor: p.line }} aria-label={`Quitar uno de ${item.name}`}>{qty === 1 ? <Trash2 className="size-3.5" /> : <Minus className="size-3.5" />}</button>
                        <span className="w-7 text-center text-sm font-semibold tabular-nums">{qty}</span>
                        <button type="button" onClick={() => setQty(item.id, qty + 1)} className="grid size-8 place-items-center rounded-full border" style={{ borderColor: p.line }} aria-label={`Agregar otro ${item.name}`}><Plus className="size-3.5" /></button>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {tt.priced > 0 && (
                <dl className="mt-3 space-y-1 text-sm">
                  <div className="flex justify-between"><dt style={{ color: p.soft }}>Subtotal</dt><dd className="tabular-nums">{money(tt.subtotal)}</dd></div>
                  {tt.tax > 0 && <div className="flex justify-between"><dt style={{ color: p.soft }}>IVA ({data.business.tax_rate}%)</dt><dd className="tabular-nums">{money(tt.tax)}</dd></div>}
                  <div className="flex justify-between text-base font-semibold"><dt>Total estimado</dt><dd className="tabular-nums">{money(tt.total)}</dd></div>
                  {tt.unpriced > 0 && <p className="text-xs" style={{ color: p.soft }}>Sin contar {tt.unpriced === 1 ? "el artículo" : "los artículos"} con precio a consultar.</p>}
                  <p className="text-xs" style={{ color: p.soft }}>El negocio te confirmará el precio final y la disponibilidad.</p>
                </dl>
              )}
            </div>
          ) : <p className="rounded-2xl px-4 py-3 text-sm" style={{ background: `${p.accent}10`, color: p.soft }}>Cuéntanos sobre tu evento y te responderemos por WhatsApp. También puedes cerrar esta ventana y elegir servicios con <b>Agregar</b>.</p>}

          <div className="grid gap-3">
            <label className="block text-sm font-medium">Tu nombre<input className={cx(input, "mt-1.5")} style={ist} value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={80} autoComplete="name" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">Tipo de evento
                <select className={cx(input, "mt-1.5 appearance-none")} style={ist} value={f.eventType} onChange={(e) => set("eventType", e.target.value)}>
                  <option value="">Elegir…</option>{EVENT_TYPES.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium">Fecha<input type="date" className={cx(input, "mt-1.5")} style={ist} value={f.date} onChange={(e) => set("date", e.target.value)} /></label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">Invitados<input inputMode="numeric" className={cx(input, "mt-1.5")} style={ist} value={f.guests} onChange={(e) => set("guests", e.target.value.replace(/[^\d]/g, "").slice(0, 6))} placeholder="Opcional" /></label>
              <label className="block text-sm font-medium">Lugar<input className={cx(input, "mt-1.5")} style={ist} value={f.place} onChange={(e) => set("place", e.target.value)} maxLength={120} placeholder="Opcional" /></label>
            </div>
            <label className="block text-sm font-medium">Mensaje<textarea className="mt-1.5 min-h-20 w-full rounded-xl border px-3.5 py-3 text-[15px] outline-none focus:ring-2" style={ist} value={f.message} onChange={(e) => set("message", e.target.value)} maxLength={600} placeholder="Opcional" /></label>
          </div>
          {err && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{err}</p>}
          {!ok && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Este negocio aún no configuró su WhatsApp.</p>}
        </div>
        <div className="border-t px-5 py-4" style={{ borderColor: p.line }}>
          <button type="button" onClick={send} disabled={!ok} className="flex h-13 min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#1f9d55] text-base font-semibold text-white transition hover:brightness-105 disabled:opacity-50">
            <MessageCircle className="size-5" />Enviar por WhatsApp
          </button>
        </div>
      </div>
    </div>
  );
}
