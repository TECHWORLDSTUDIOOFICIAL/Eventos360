/**
 * Página web pública de cada negocio (eventos360oficial.com/<direccion>).
 * El diseño lo ponen las plantillas; todo el contenido (textos, imágenes, precios,
 * descuentos e IVA) lo edita el negocio y se guarda como JSON en `sites.content`.
 */
import { supabase } from "@/lib/supabase";
import { formatMoney } from "@/lib/format";

// ------------------------------------------------------------------ contenido
export type SectionKey = "promo" | "about" | "items" | "gallery" | "testimonials" | "faq" | "contact";
export type TaxMode = "plus" | "included" | "none";
export type DiscountType = "none" | "pct" | "amount";

export interface SiteItem {
  id: string;
  name: string;
  description: string;
  image: string | null;          // referencia de imagen (ver imageUrl)
  category: string;
  price: number | null;          // null = precio a consultar
  unit: string;                  // "por persona", "por día", "c/u"…
  discountType: DiscountType;
  discount: number;              // % o monto según discountType
  tax: TaxMode;
}

export interface SiteContent {
  order: SectionKey[];
  hero: { title: string; tagline: string; text: string; image: string | null; cta: string };
  promo: { enabled: boolean; title: string; text: string; ends_on: string | null };
  about: { enabled: boolean; title: string; text: string; image: string | null; highlights: string[] };
  items: { enabled: boolean; title: string; text: string; list: SiteItem[] };
  gallery: { enabled: boolean; title: string; text: string; images: string[] };
  testimonials: { enabled: boolean; title: string; list: { id: string; name: string; event: string; text: string }[] };
  faq: { enabled: boolean; title: string; list: { id: string; q: string; a: string }[] };
  contact: {
    enabled: boolean; title: string; text: string; whatsapp: string; phone: string; email: string; address: string;
    map_url: string; hours: string; instagram: string; facebook: string; tiktok: string;
  };
}

export interface SiteBusiness {
  name: string; phone: string | null; email: string | null; address: string | null; logo_path: string | null;
  currency: string; tax_rate: number; locale: string;
}
export interface PublicSiteData { template: string; palette: string | null; content: Partial<SiteContent>; business: SiteBusiness }

export const SECTION_LABELS: Record<SectionKey, string> = {
  promo: "Promoción", about: "Quiénes somos", items: "Servicios y productos", gallery: "Galería",
  testimonials: "Testimonios", faq: "Preguntas frecuentes", contact: "Contacto y ubicación",
};
export const DEFAULT_ORDER: SectionKey[] = ["promo", "items", "about", "gallery", "testimonials", "faq", "contact"];

export const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function newItem(): SiteItem {
  return { id: uid(), name: "", description: "", image: null, category: "", price: null, unit: "", discountType: "none", discount: 0, tax: "plus" };
}

/** Contenido inicial: solo datos reales del negocio y textos neutros para editar. Lo vacío no se muestra. */
export function defaultContent(b: { name: string; phone: string | null; email: string | null; address: string | null }, template: string): SiteContent {
  const xmas = template.startsWith("navidad");
  return {
    order: [...DEFAULT_ORDER],
    hero: {
      title: b.name,
      tagline: xmas ? "Celebra esta Navidad con nosotros" : "Hacemos realidad tu evento",
      text: xmas ? "Reserva con tiempo tu fecha de diciembre. Te ayudamos a que tu celebración sea inolvidable."
        : "Cuéntanos qué necesitas y te enviamos tu cotización por WhatsApp.",
      image: null, cta: "Cotizar por WhatsApp",
    },
    promo: { enabled: false, title: xmas ? "Promoción navideña" : "Promoción", text: "", ends_on: null },
    about: { enabled: true, title: "Quiénes somos", text: "", image: null, highlights: [] },
    items: { enabled: true, title: "Servicios y productos", text: "Elige lo que te interesa y envíanos tu solicitud por WhatsApp.", list: [] },
    gallery: { enabled: true, title: "Nuestros trabajos", text: "", images: [] },
    testimonials: { enabled: true, title: "Lo que dicen nuestros clientes", list: [] },
    faq: { enabled: true, title: "Preguntas frecuentes", list: [] },
    contact: {
      enabled: true, title: "Contáctanos", text: "", whatsapp: b.phone ?? "", phone: b.phone ?? "", email: b.email ?? "",
      address: b.address ?? "", map_url: "", hours: "", instagram: "", facebook: "", tiktok: "",
    },
  };
}

/** Completa lo que falte (páginas guardadas con versiones anteriores del editor). */
export function normalizeContent(c: Partial<SiteContent> | null | undefined, b: SiteBusiness | { name: string; phone: string | null; email: string | null; address: string | null }, template: string): SiteContent {
  const d = defaultContent(b, template);
  const x = c ?? {};
  const order = (x.order ?? d.order).filter((k): k is SectionKey => DEFAULT_ORDER.includes(k as SectionKey));
  for (const k of DEFAULT_ORDER) if (!order.includes(k)) order.push(k);
  return {
    order,
    hero: { ...d.hero, ...x.hero }, promo: { ...d.promo, ...x.promo }, about: { ...d.about, ...x.about, highlights: x.about?.highlights ?? [] },
    items: { ...d.items, ...x.items, list: (x.items?.list ?? []).map((i) => ({ ...newItem(), ...i })) },
    gallery: { ...d.gallery, ...x.gallery, images: x.gallery?.images ?? [] },
    testimonials: { ...d.testimonials, ...x.testimonials, list: x.testimonials?.list ?? [] },
    faq: { ...d.faq, ...x.faq, list: x.faq?.list ?? [] },
    contact: { ...d.contact, ...x.contact },
  };
}

/** ¿La sección tiene algo que mostrar? (las vacías no aparecen en la página). */
export function sectionVisible(c: SiteContent, k: SectionKey, today = new Date().toISOString().slice(0, 10)): boolean {
  switch (k) {
    case "promo": return c.promo.enabled && !!(c.promo.title.trim() || c.promo.text.trim()) && (!c.promo.ends_on || c.promo.ends_on >= today);
    case "about": return c.about.enabled && !!(c.about.text.trim() || c.about.image || c.about.highlights.some((h) => h.trim()));
    case "items": return c.items.enabled && c.items.list.some((i) => i.name.trim());
    case "gallery": return c.gallery.enabled && c.gallery.images.length > 0;
    case "testimonials": return c.testimonials.enabled && c.testimonials.list.some((t) => t.text.trim());
    case "faq": return c.faq.enabled && c.faq.list.some((f) => f.q.trim() && f.a.trim());
    case "contact": return c.contact.enabled;
  }
}

// ------------------------------------------------------------------ imágenes
export const SITE_BUCKET = "site-media";
/** Las imágenes propias de la página van en "site-media"; las traídas del catálogo llevan el prefijo "e:" (event-media). */
export function imageUrl(ref: string | null | undefined): string | null {
  if (!ref) return null;
  if (ref.startsWith("e:")) return supabase.storage.from("event-media").getPublicUrl(ref.slice(2)).data.publicUrl;
  return supabase.storage.from(SITE_BUCKET).getPublicUrl(ref).data.publicUrl;
}

// ------------------------------------------------------------------ precios
export function finalPrice(i: Pick<SiteItem, "price" | "discountType" | "discount">): number | null {
  if (i.price == null) return null;
  const d = Number(i.discount) || 0;
  const v = i.discountType === "pct" ? i.price * (1 - Math.min(100, Math.max(0, d)) / 100) : i.discountType === "amount" ? i.price - Math.max(0, d) : i.price;
  return Math.max(0, Math.round(v * 100) / 100);
}
export const hasDiscount = (i: SiteItem) => i.price != null && i.discountType !== "none" && (Number(i.discount) || 0) > 0 && finalPrice(i)! < i.price;
export function discountLabel(i: SiteItem, currency: string, locale: string) {
  if (!hasDiscount(i)) return null;
  return i.discountType === "pct" ? `-${Number(i.discount)}%` : `-${formatMoney(i.discount, currency, locale)}`;
}
export const TAX_LABEL: Record<TaxMode, string> = { plus: "+ IVA", included: "IVA incluido", none: "" };

export interface CartLine { item: SiteItem; qty: number }
export function cartTotals(lines: CartLine[], taxRate: number) {
  let subtotal = 0, tax = 0, priced = 0;
  for (const { item, qty } of lines) {
    const p = finalPrice(item);
    if (p == null) continue;
    priced++;
    subtotal += p * qty;
    if (item.tax === "plus") tax += (p * qty * taxRate) / 100;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { subtotal: r(subtotal), tax: r(tax), total: r(subtotal + tax), priced, unpriced: lines.length - priced };
}

export const EVENT_TYPES = ["Boda", "XV años", "Cumpleaños", "Bautizo", "Baby shower", "Graduación", "Fiesta navideña", "Evento corporativo", "Aniversario", "Otro"];

export interface QuoteForm { name: string; eventType: string; date: string; guests: string; place: string; message: string }

/** Mensaje de WhatsApp con lo elegido y los datos del evento. */
export function whatsappMessage(b: SiteBusiness, lines: CartLine[], f: QuoteForm) {
  const money = (n: number) => formatMoney(n, b.currency, b.locale);
  const out: string[] = [`¡Hola, ${b.name}! Vi su página web y quiero cotizar.`];
  if (lines.length) {
    out.push("", "*Lo que me interesa:*");
    for (const { item, qty } of lines) {
      const p = finalPrice(item);
      const unit = item.unit ? ` ${item.unit}` : "";
      out.push(p == null ? `• ${qty} × ${item.name} (precio a consultar)`
        : `• ${qty} × ${item.name}: ${money(p * qty)}${item.tax === "plus" ? " + IVA" : item.tax === "included" ? " (IVA incluido)" : ""}${qty > 1 ? ` (${money(p)}${unit})` : unit ? ` (${unit.trim()})` : ""}`);
    }
    const t = cartTotals(lines, b.tax_rate);
    if (t.priced) {
      out.push("", `Subtotal: ${money(t.subtotal)}`);
      if (t.tax > 0) out.push(`IVA (${b.tax_rate}%): ${money(t.tax)}`);
      out.push(`*Total estimado: ${money(t.total)}*${t.unpriced ? " (sin contar lo que es a consultar)" : ""}`);
    }
  }
  const d: string[] = [];
  if (f.name.trim()) d.push(`Nombre: ${f.name.trim()}`);
  if (f.eventType) d.push(`Evento: ${f.eventType}`);
  if (f.date) {
    const [y, m, day] = f.date.split("-").map(Number);
    d.push(`Fecha: ${new Intl.DateTimeFormat(b.locale || "es-NI", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y!, m! - 1, day!)))}`);
  }
  if (f.guests.trim()) d.push(`Invitados: ${f.guests.trim()}`);
  if (f.place.trim()) d.push(`Lugar: ${f.place.trim()}`);
  if (d.length) out.push("", "*Mis datos:*", ...d);
  if (f.message.trim()) out.push("", f.message.trim());
  return out.join("\n");
}
export const whatsappDigits = (phone: string | null | undefined) => {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length === 8 ? `505${d}` : d;
};
/** Número legible: "50581294177" → "+505 8129 4177"; "88881234" → "8888 1234". */
export function formatPhone(phone: string | null | undefined) {
  const raw = (phone ?? "").trim();
  const d = raw.replace(/\D/g, "");
  if (d.length === 8) return `${d.slice(0, 4)} ${d.slice(4)}`;
  if (d.length === 11 && d.startsWith("505")) return `+505 ${d.slice(3, 7)} ${d.slice(7)}`;
  return raw;
}
export const whatsappLink = (phone: string | null | undefined, text: string) => {
  const n = whatsappDigits(phone);
  return n.length >= 8 ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
};

// ------------------------------------------------------------------ direcciones
export function slugify(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " y ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 40).replace(/-+$/, "");
}
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
export const siteUrl = (slug: string) => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/${slug}`;

// ------------------------------------------------------------------ plantillas
export type SiteLayout = "pine" | "frost" | "frame" | "bold";
export interface SitePalette {
  key: string; label: string;
  bg: string; surface: string; ink: string; soft: string; line: string;
  accent: string; accentInk: string;   // botones (fondo y texto)
  accent2: string;                     // detalles / adornos
  heroBg: string; heroInk: string; heroSoft: string;
  extra?: string;                      // tercer color de adornos (p. ej. verde pino)
}
export interface SiteTemplate {
  key: string; name: string; description: string; seasonal?: boolean; layout: SiteLayout;
  titleFont: string; bodyFont: string; scriptFont?: string; palettes: SitePalette[];
}

export const SITE_TEMPLATES: SiteTemplate[] = [
  {
    key: "navidad_clasica", name: "Navidad clásica", seasonal: true, layout: "pine",
    description: "Ramas de pino, esferas y estrellas doradas con nieve suave. Cálida y festiva.",
    titleFont: "Playfair Display", bodyFont: "Jost", scriptFont: "Great Vibes",
    palettes: [
      { key: "rojo_oro", label: "Rojo y oro", bg: "#fbf6ee", surface: "#ffffff", ink: "#2b1414", soft: "#6e5a55", line: "#ead9c6",
        accent: "#a3172c", accentInk: "#ffffff", accent2: "#c49a3f", heroBg: "#123d2c", heroInk: "#fdf6e7", heroSoft: "#d9c9a3", extra: "#1d5a40" },
      { key: "pino", label: "Verde pino", bg: "#f6f8f3", surface: "#ffffff", ink: "#132219", soft: "#556659", line: "#d8e2d6",
        accent: "#1d5a40", accentInk: "#ffffff", accent2: "#c49a3f", heroBg: "#7d1424", heroInk: "#fff7ec", heroSoft: "#f0cfa8", extra: "#2a7350" },
      { key: "noche", label: "Noche dorada", bg: "#0f1a2b", surface: "#16243a", ink: "#f6ecd6", soft: "#b9ad93", line: "#2a3a55",
        accent: "#d4ab54", accentInk: "#141414", accent2: "#d4ab54", heroBg: "#0a1220", heroInk: "#f8eccf", heroSoft: "#c5b48c", extra: "#2f6b4c" },
    ],
  },
  {
    key: "navidad_invierno", name: "Invierno elegante", seasonal: true, layout: "frost",
    description: "Copos de nieve finos en blanco, plata y azul noche. Sobria y sofisticada.",
    titleFont: "Cormorant Garamond", bodyFont: "Jost",
    palettes: [
      { key: "azul_noche", label: "Azul noche", bg: "#f6f8fb", surface: "#ffffff", ink: "#0f1b2d", soft: "#5b6779", line: "#dfe5ee",
        accent: "#1d3461", accentInk: "#ffffff", accent2: "#9fb0c8", heroBg: "#0e1c35", heroInk: "#f3f6fb", heroSoft: "#a9b8d0", extra: "#c9d5e6" },
      { key: "plata", label: "Plata", bg: "#f7f7f8", surface: "#ffffff", ink: "#1a1c20", soft: "#61656d", line: "#e2e3e6",
        accent: "#3b4049", accentInk: "#ffffff", accent2: "#a8adb6", heroBg: "#e9ebef", heroInk: "#15171b", heroSoft: "#5d626b", extra: "#c3c8d0" },
      { key: "escarcha", label: "Escarcha", bg: "#f3f8f8", surface: "#ffffff", ink: "#0f2526", soft: "#566c6d", line: "#d7e6e6",
        accent: "#1f5f63", accentInk: "#ffffff", accent2: "#8fbcbf", heroBg: "#123b3e", heroInk: "#eef8f8", heroSoft: "#a6cfd1", extra: "#cfe5e6" },
    ],
  },
  {
    key: "elegante", name: "Elegante", layout: "frame",
    description: "Marcos finos, letras clásicas y dorado. Para bodas, salones y decoración.",
    titleFont: "Cormorant Garamond", bodyFont: "Jost", scriptFont: "Great Vibes",
    palettes: [
      { key: "marfil", label: "Marfil y oro", bg: "#fbf8f2", surface: "#ffffff", ink: "#2a241a", soft: "#6f6555", line: "#ebe1cf",
        accent: "#a8843f", accentInk: "#ffffff", accent2: "#d6bf8c", heroBg: "#f3ecdf", heroInk: "#2a241a", heroSoft: "#6f6555" },
      { key: "negro_oro", label: "Negro y oro", bg: "#faf8f4", surface: "#ffffff", ink: "#161412", soft: "#625d55", line: "#e7e0d4",
        accent: "#b48d45", accentInk: "#111111", accent2: "#c8a86a", heroBg: "#121110", heroInk: "#f5ecd9", heroSoft: "#bfb29a" },
      { key: "rubor", label: "Rubor", bg: "#fcf7f6", surface: "#ffffff", ink: "#30201f", soft: "#78625f", line: "#efdfdb",
        accent: "#b0646c", accentInk: "#ffffff", accent2: "#e4bfc2", heroBg: "#f6e6e3", heroInk: "#30201f", heroSoft: "#78625f" },
    ],
  },
  {
    key: "moderna", name: "Moderna", layout: "bold",
    description: "Tipografía grande, bloques de color y mucho aire. Para cualquier negocio.",
    titleFont: "Jost", bodyFont: "Jost",
    palettes: [
      { key: "coral", label: "Coral", bg: "#ffffff", surface: "#f6f5f3", ink: "#121212", soft: "#5f5f5f", line: "#e6e4e1",
        accent: "#e4572e", accentInk: "#ffffff", accent2: "#ffd8c9", heroBg: "#121212", heroInk: "#ffffff", heroSoft: "#bdbdbd" },
      { key: "azul", label: "Azul", bg: "#ffffff", surface: "#f3f6fb", ink: "#0d1525", soft: "#56607a", line: "#e1e7f0",
        accent: "#2563eb", accentInk: "#ffffff", accent2: "#d6e4ff", heroBg: "#0b1a3a", heroInk: "#ffffff", heroSoft: "#a9b9db" },
      { key: "verde", label: "Verde", bg: "#ffffff", surface: "#f2f7f4", ink: "#0f1d16", soft: "#55665c", line: "#dde9e2",
        accent: "#0f8a5f", accentInk: "#ffffff", accent2: "#cdeedd", heroBg: "#0d2a1f", heroInk: "#ffffff", heroSoft: "#a7cbb9" },
      { key: "morado", label: "Morado", bg: "#ffffff", surface: "#f6f3fb", ink: "#17112a", soft: "#615a78", line: "#e7e1f2",
        accent: "#6d3fd6", accentInk: "#ffffff", accent2: "#e3d8fb", heroBg: "#1a1033", heroInk: "#ffffff", heroSoft: "#bfb3dd" },
    ],
  },
];
export const siteTemplate = (key: string | null | undefined) => SITE_TEMPLATES.find((t) => t.key === key) ?? SITE_TEMPLATES[0]!;
export const sitePalette = (t: SiteTemplate, key: string | null | undefined) => t.palettes.find((p) => p.key === key) ?? t.palettes[0]!;
