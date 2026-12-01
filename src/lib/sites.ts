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
  const t = SITE_TEMPLATES.find((x) => x.key === template);
  return {
    order: [...DEFAULT_ORDER],
    hero: {
      title: b.name,
      tagline: t?.tagline ?? "Hacemos realidad tu evento",
      text: t?.text ?? "Cuéntanos qué necesitas y te enviamos tu cotización por WhatsApp.",
      image: null, cta: "Cotizar por WhatsApp",
    },
    promo: { enabled: false, title: t?.season ? `Promoción de ${t.season.toLowerCase()}` : "Promoción", text: "", ends_on: null },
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
export type SiteLayout = "pine" | "frost" | "frame" | "bold" | "floral" | "corporate" | "confetti" | "sparkle" | "hearts" | "ribbon" | "cap";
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
  /** Temporada (para agrupar y recomendar): nombre y meses en que conviene (1-12). */
  season?: string; months?: number[];
  /** Textos de ejemplo de la portada al crear la página con esta plantilla. */
  tagline?: string; text?: string;
}

export const SITE_TEMPLATES: SiteTemplate[] = [
  {
    key: "navidad_clasica", name: "Navidad clásica", seasonal: true, layout: "pine", season: "Navidad", months: [11, 12],
    tagline: "Celebra esta Navidad con nosotros", text: "Reserva con tiempo tu fecha de diciembre. Te ayudamos a que tu celebración sea inolvidable.",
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
    key: "navidad_invierno", name: "Invierno elegante", seasonal: true, layout: "frost", season: "Navidad", months: [11, 12],
    tagline: "Celebra esta Navidad con nosotros", text: "Reserva con tiempo tu fecha de diciembre. Te ayudamos a que tu celebración sea inolvidable.",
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
  // ---------------------------------------------------------------- generales
  {
    key: "floral", name: "Jardín floral", layout: "floral",
    description: "Flores en acuarela y letra caligráfica. Para decoración, bodas y quince años.",
    titleFont: "Playfair Display", bodyFont: "Jost", scriptFont: "Parisienne", tagline: "Detalles que enamoran",
    palettes: [
      { key: "rosa", label: "Rosa", bg: "#fffaf8", surface: "#ffffff", ink: "#3a2a2b", soft: "#7c686a", line: "#f0e1de",
        accent: "#c0697a", accentInk: "#ffffff", accent2: "#f2bcc4", heroBg: "#fdf1ee", heroInk: "#3a2a2b", heroSoft: "#7c686a", extra: "#8fae8b" },
      { key: "lavanda", label: "Lavanda", bg: "#fcfbff", surface: "#ffffff", ink: "#2f2a3b", soft: "#736c80", line: "#e9e4f2",
        accent: "#8a6fb3", accentInk: "#ffffff", accent2: "#d4c4ee", heroBg: "#f4f0fb", heroInk: "#2f2a3b", heroSoft: "#736c80", extra: "#9bb39a" },
      { key: "salvia", label: "Salvia", bg: "#fbfcf9", surface: "#ffffff", ink: "#27302a", soft: "#69756c", line: "#e2e9e0",
        accent: "#5f8466", accentInk: "#ffffff", accent2: "#f3d6c4", heroBg: "#eff4ec", heroInk: "#27302a", heroSoft: "#69756c", extra: "#7f9e84" },
    ],
  },
  {
    key: "corporativa", name: "Corporativa", layout: "corporate",
    description: "Sobria y ordenada, con líneas finas. Para alquiler, sonido, producción y eventos de empresa.",
    titleFont: "Jost", bodyFont: "Jost", tagline: "Soluciones para eventos de empresa",
    palettes: [
      { key: "ejecutivo", label: "Azul ejecutivo", bg: "#f7f9fc", surface: "#ffffff", ink: "#0f1b2d", soft: "#5a6678", line: "#e0e6ef",
        accent: "#1f5eff", accentInk: "#ffffff", accent2: "#9db6ff", heroBg: "#0b1526", heroInk: "#ffffff", heroSoft: "#a6b3c8" },
      { key: "grafito", label: "Grafito y oro", bg: "#f8f7f5", surface: "#ffffff", ink: "#18181b", soft: "#62626b", line: "#e6e4e0",
        accent: "#c39a4b", accentInk: "#141414", accent2: "#e2c78f", heroBg: "#18181b", heroInk: "#fafafa", heroSoft: "#b4b4bb" },
      { key: "petroleo", label: "Verde petróleo", bg: "#f5f9f9", surface: "#ffffff", ink: "#0e2224", soft: "#566a6c", line: "#dbe7e7",
        accent: "#0f7c80", accentInk: "#ffffff", accent2: "#8fd0d1", heroBg: "#0b2426", heroInk: "#f2fbfb", heroSoft: "#9fc2c3" },
    ],
  },
  {
    key: "fiesta", name: "Fiesta", layout: "confetti",
    description: "Confeti y colores alegres. Para cumpleaños, fiestas infantiles, piñatas y animación.",
    titleFont: "Fredoka", bodyFont: "Jost", tagline: "¡Que empiece la fiesta!",
    palettes: [
      { key: "arcoiris", label: "Arcoíris", bg: "#fffdf7", surface: "#ffffff", ink: "#1d1a2e", soft: "#615c76", line: "#efe9dc",
        accent: "#ff4f8b", accentInk: "#ffffff", accent2: "#ffc93c", heroBg: "#fff4dc", heroInk: "#1d1a2e", heroSoft: "#615c76", extra: "#3db8ff" },
      { key: "rosa_lila", label: "Rosa y lila", bg: "#fffafd", surface: "#ffffff", ink: "#2b1830", soft: "#755f7b", line: "#f1e2ef",
        accent: "#d63fa0", accentInk: "#ffffff", accent2: "#b79cff", heroBg: "#fbe8f5", heroInk: "#2b1830", heroSoft: "#755f7b", extra: "#ffb3d9" },
      { key: "azul_sol", label: "Azul y sol", bg: "#f8fbff", surface: "#ffffff", ink: "#10233f", soft: "#566882", line: "#dfe8f4",
        accent: "#1e78ff", accentInk: "#ffffff", accent2: "#ffcf33", heroBg: "#e3efff", heroInk: "#10233f", heroSoft: "#566882", extra: "#ff7a45" },
    ],
  },
  // ---------------------------------------------------------------- temporadas
  {
    key: "ano_nuevo", name: "Año Nuevo", seasonal: true, layout: "sparkle", season: "Año Nuevo", months: [12, 1],
    description: "Fuegos artificiales y destellos dorados sobre negro. Para fiestas de fin de año.",
    titleFont: "Cinzel", bodyFont: "Jost", scriptFont: "Great Vibes", tagline: "Recibe el año nuevo a lo grande",
    text: "Fiestas de fin de año para empresas, familias y amigos. Reserva tu fecha.",
    palettes: [
      { key: "negro_oro", label: "Negro y oro", bg: "#0e0d0c", surface: "#171513", ink: "#f6eedd", soft: "#b9ae98", line: "#2c2823",
        accent: "#d8b062", accentInk: "#121212", accent2: "#f0d28c", heroBg: "#070707", heroInk: "#fbf3df", heroSoft: "#c8bb9e" },
      { key: "medianoche", label: "Medianoche y plata", bg: "#0b1020", surface: "#121a30", ink: "#eef2fb", soft: "#a9b3cb", line: "#232d48",
        accent: "#c8d2e8", accentInk: "#0b1020", accent2: "#e6ecf9", heroBg: "#060a16", heroInk: "#f4f7ff", heroSoft: "#a9b3cb" },
      { key: "champana", label: "Burdeos y champaña", bg: "#fbf7f1", surface: "#ffffff", ink: "#2a1418", soft: "#735d60", line: "#ecdfd4",
        accent: "#7a1f2e", accentInk: "#ffffff", accent2: "#d9b97c", heroBg: "#2a0c13", heroInk: "#fbeedd", heroSoft: "#d6bfa6" },
    ],
  },
  {
    key: "amor", name: "San Valentín", seasonal: true, layout: "hearts", season: "San Valentín", months: [1, 2],
    description: "Corazones suaves y tonos románticos. Para cenas, pedidas de mano y detalles de febrero.",
    titleFont: "Playfair Display", bodyFont: "Jost", scriptFont: "Parisienne", tagline: "Celebra el amor",
    text: "Cenas románticas, pedidas de mano y detalles especiales. Reserva tu fecha de febrero.",
    palettes: [
      { key: "rojo", label: "Rojo pasión", bg: "#fff8f8", surface: "#ffffff", ink: "#2e1416", soft: "#7a5e61", line: "#f2dede",
        accent: "#c81d3a", accentInk: "#ffffff", accent2: "#f6a7b4", heroBg: "#7d0f22", heroInk: "#fff3f4", heroSoft: "#f4c4cb" },
      { key: "rosa", label: "Rosa", bg: "#fffafb", surface: "#ffffff", ink: "#341b24", soft: "#7d6470", line: "#f3e2e8",
        accent: "#d9467a", accentInk: "#ffffff", accent2: "#f8c4d5", heroBg: "#fde7ee", heroInk: "#341b24", heroSoft: "#7d6470" },
      { key: "vino", label: "Vino", bg: "#fbf7f7", surface: "#ffffff", ink: "#2b1218", soft: "#765c62", line: "#ecdcdf",
        accent: "#8c1d3c", accentInk: "#ffffff", accent2: "#e3a5b6", heroBg: "#3a0d1a", heroInk: "#fceef1", heroSoft: "#dcb3be" },
    ],
  },
  {
    key: "mama", name: "Día de las Madres", seasonal: true, layout: "floral", season: "Día de las Madres", months: [4, 5],
    description: "Flores delicadas para celebrar a mamá. Desayunos, arreglos, cenas y regalos.",
    titleFont: "Playfair Display", bodyFont: "Jost", scriptFont: "Great Vibes", tagline: "Para mamá, con amor",
    text: "Desayunos sorpresa, arreglos, cenas y regalos para celebrar a mamá. Haz tu pedido con tiempo.",
    palettes: [
      { key: "empolvado", label: "Rosa empolvado", bg: "#fffafa", surface: "#ffffff", ink: "#3b2a2c", soft: "#7c6a6c", line: "#f1e3e2",
        accent: "#b55d72", accentInk: "#ffffff", accent2: "#f4c7cf", heroBg: "#fbeef0", heroInk: "#3b2a2c", heroSoft: "#7c6a6c", extra: "#97ae8f" },
      { key: "coral", label: "Coral", bg: "#fffaf7", surface: "#ffffff", ink: "#3a261f", soft: "#7f685e", line: "#f2e3db",
        accent: "#d7654a", accentInk: "#ffffff", accent2: "#f8c5b3", heroBg: "#fdeee7", heroInk: "#3a261f", heroSoft: "#7f685e", extra: "#a3b48c" },
      { key: "lila", label: "Lila", bg: "#fdfaff", surface: "#ffffff", ink: "#33293a", soft: "#76697d", line: "#ece3f1",
        accent: "#9a68ad", accentInk: "#ffffff", accent2: "#dcc4e6", heroBg: "#f4ecf8", heroInk: "#33293a", heroSoft: "#76697d", extra: "#93a796" },
    ],
  },
  {
    key: "patrias", name: "Fiestas patrias", seasonal: true, layout: "ribbon", season: "Fiestas patrias", months: [8, 9],
    description: "Franjas azul y blanco con estrellas. Para actos, desfiles y celebraciones de septiembre.",
    titleFont: "Jost", bodyFont: "Jost", tagline: "Celebremos nuestras fiestas patrias",
    text: "Decoración, mobiliario y todo lo que necesitas para los actos y celebraciones de septiembre.",
    palettes: [
      { key: "azul_blanco", label: "Azul y blanco", bg: "#f7faff", surface: "#ffffff", ink: "#0d1f3c", soft: "#56657d", line: "#dfe7f3",
        accent: "#0067c6", accentInk: "#ffffff", accent2: "#7fb6ea", heroBg: "#ffffff", heroInk: "#0d1f3c", heroSoft: "#56657d", extra: "#0067c6" },
      { key: "marino", label: "Azul marino", bg: "#f6f8fc", surface: "#ffffff", ink: "#0c1730", soft: "#55617a", line: "#dee4ef",
        accent: "#13306b", accentInk: "#ffffff", accent2: "#8aa6dc", heroBg: "#0c1f47", heroInk: "#ffffff", heroSoft: "#a8b8db", extra: "#2a63c9" },
    ],
  },
  {
    key: "graduacion", name: "Graduaciones", seasonal: true, layout: "cap", season: "Graduaciones", months: [11, 12, 1],
    description: "Birretes y estrellas en azul y dorado. Para fiestas de graduación y promociones.",
    titleFont: "Playfair Display", bodyFont: "Jost", scriptFont: "Great Vibes", tagline: "¡Felicidades, graduados!",
    text: "Fiestas de graduación, cenas de promoción y fotos de recuerdo. Reserva la fecha de tu promoción.",
    palettes: [
      { key: "azul_oro", label: "Azul y oro", bg: "#f7f8fc", surface: "#ffffff", ink: "#111a33", soft: "#59617a", line: "#e0e4ef",
        accent: "#1a2a5e", accentInk: "#ffffff", accent2: "#d2a94e", heroBg: "#101b3f", heroInk: "#fbf6e8", heroSoft: "#c9c2ab" },
      { key: "negro_oro", label: "Negro y oro", bg: "#f9f8f6", surface: "#ffffff", ink: "#161514", soft: "#615d58", line: "#e7e3dd",
        accent: "#161514", accentInk: "#ffffff", accent2: "#cfa449", heroBg: "#121110", heroInk: "#fbf3df", heroSoft: "#c2b597" },
      { key: "vino_oro", label: "Vino y oro", bg: "#fbf7f7", surface: "#ffffff", ink: "#2a1218", soft: "#765c62", line: "#ecdcdf",
        accent: "#6e1a2c", accentInk: "#ffffff", accent2: "#d4ad5a", heroBg: "#3a0e19", heroInk: "#fcf1e2", heroSoft: "#d9bfa8" },
    ],
  },
];
export const siteTemplate = (key: string | null | undefined) => SITE_TEMPLATES.find((t) => t.key === key) ?? SITE_TEMPLATES[0]!;
/** Plantillas de temporada que conviene usar este mes. */
export const seasonalNow = (month = new Date().getMonth() + 1) => SITE_TEMPLATES.filter((t) => t.months?.includes(month));
export const sitePalette = (t: SiteTemplate, key: string | null | undefined) => t.palettes.find((p) => p.key === key) ?? t.palettes[0]!;
