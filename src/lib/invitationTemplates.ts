/**
 * Catálogo de plantillas de invitación digital.
 * Cada plantilla define su diseño (layout), adornos, paletas y letras. Los adornos son
 * ilustraciones originales dibujadas en código (SVG): no usan imágenes de terceros y
 * cargan rápido en el celular.
 */

export type TemplateCategory = "boda" | "quince" | "cumple" | "bautizo" | "graduacion" | "fiesta" | "clasica";
export type Layout = "marco" | "acuarela" | "minimal" | "corona";

export interface Palette {
  key: string; label: string;
  bg: string;        // fondo de la tarjeta
  ink: string;       // texto principal
  soft: string;      // texto secundario
  accent: string;    // color principal (detalles, botones)
  accent2: string;   // segundo color (adornos)
  leaf?: string;     // hojas / follaje (plantillas florales)
  page: string;      // fondo de la página alrededor de la tarjeta
}
export interface FontOption { key: string; label: string; family: string; scale?: number }
export interface TemplateDef {
  key: string; name: string; description: string; category: TemplateCategory;
  layout: Layout; palettes: Palette[]; nameFonts: FontOption[]; bodyFont: string; titleFont: string;
  opening: "sobre" | "cortina" | "ninguna";
}

export const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  boda: "Bodas", quince: "XV años", cumple: "Cumpleaños", bautizo: "Bautizo y baby shower", graduacion: "Graduación", fiesta: "Fiestas y empresa", clasica: "Clásicas",
};
/** Qué categorías se recomiendan según el tipo de evento. */
export const CATEGORY_FOR_EVENT: Record<string, TemplateCategory> = {
  boda: "boda", aniversario: "boda", quinceanos: "quince", cumpleanos: "cumple", bautizo: "bautizo", baby_shower: "bautizo",
  graduacion: "graduacion", despedida: "fiesta", corporativo: "fiesta", fiesta: "fiesta", otro: "fiesta",
};

// Familias de Google Fonts (licencia libre OFL) que usan las plantillas
const GOOGLE: Record<string, string> = {
  "Great Vibes": "Great+Vibes",
  "Parisienne": "Parisienne",
  "Allura": "Allura",
  "Pinyon Script": "Pinyon+Script",
  "Cormorant Garamond": "Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500",
  "Playfair Display": "Playfair+Display:ital,wght@0,400;0,500;0,600;1,400",
  "Lora": "Lora:ital,wght@0,400;0,500;0,600;1,400",
  "Jost": "Jost:wght@300;400;500;600",
  "Cinzel": "Cinzel:wght@400;500;600",
  "Fredoka": "Fredoka:wght@400;500;600;700",
};
const loaded = new Set<string>();
/** Carga (una sola vez) las letras que necesita una plantilla. */
export function loadTemplateFonts(...families: string[]) {
  if (typeof document === "undefined") return;
  const need = families.filter((f) => GOOGLE[f] && !loaded.has(f));
  if (!need.length) return;
  need.forEach((f) => loaded.add(f));
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${need.map((f) => `family=${GOOGLE[f]}`).join("&")}&display=swap`;
  document.head.appendChild(link);
}

const SCRIPTS: FontOption[] = [
  { key: "vibes", label: "Caligráfica", family: "Great Vibes", scale: 1.25 },
  { key: "parisienne", label: "Romántica", family: "Parisienne", scale: 1.1 },
  { key: "allura", label: "Fina", family: "Allura", scale: 1.3 },
  { key: "pinyon", label: "Clásica", family: "Pinyon Script", scale: 1.05 },
];
const pick = (...keys: string[]) => SCRIPTS.filter((s) => keys.includes(s.key));

export const TEMPLATES: TemplateDef[] = [
  {
    key: "boda_dorada", name: "Clásica dorada", category: "boda", layout: "marco", opening: "sobre",
    description: "Marco con filigrana dorada y letra caligráfica. Elegante y atemporal.",
    titleFont: "Cinzel", bodyFont: "Cormorant Garamond",
    nameFonts: [...pick("pinyon", "vibes", "parisienne"), { key: "serif", label: "Mayúsculas", family: "Cinzel", scale: .62 }],
    palettes: [
      { key: "marfil", label: "Marfil y oro", bg: "#fbf7ee", ink: "#2b2418", soft: "#6f6352", accent: "#b08a3e", accent2: "#d9c08a", page: "#efe7d8" },
      { key: "champana", label: "Champaña", bg: "#f6eee2", ink: "#3a2c1e", soft: "#7a6a58", accent: "#a27a45", accent2: "#d8bd94", page: "#e9dccb" },
      { key: "noche", label: "Noche y oro", bg: "#16202f", ink: "#f4ead6", soft: "#c9bfa9", accent: "#d4b06a", accent2: "#8c7444", page: "#0d1520" },
      { key: "olivo", label: "Olivo", bg: "#f5f4ec", ink: "#2c3022", soft: "#676b58", accent: "#8f7a3e", accent2: "#a9b08a", page: "#e6e5d7" },
    ],
  },
  {
    key: "boda_acuarela", name: "Jardín acuarela", category: "boda", layout: "acuarela", opening: "sobre",
    description: "Flores pintadas en acuarela en las esquinas. Fresca y romántica.",
    titleFont: "Playfair Display", bodyFont: "Playfair Display",
    nameFonts: pick("allura", "parisienne", "vibes"),
    palettes: [
      { key: "peonia", label: "Peonía", bg: "#fffdfb", ink: "#3b2c2c", soft: "#7c6b6b", accent: "#c26d7e", accent2: "#f0b9c0", leaf: "#8fae8b", page: "#f6ece9" },
      { key: "lavanda", label: "Lavanda", bg: "#fdfcff", ink: "#2f2a3b", soft: "#736c80", accent: "#8a6fb3", accent2: "#cdb9ea", leaf: "#9bb39a", page: "#efebf6" },
      { key: "salvia", label: "Salvia", bg: "#fcfdfa", ink: "#27302a", soft: "#69756c", accent: "#6f8f72", accent2: "#f4d9c6", leaf: "#7f9e84", page: "#e9efe8" },
      { key: "durazno", label: "Durazno", bg: "#fffcf8", ink: "#3a2b22", soft: "#7d6a5e", accent: "#d0805a", accent2: "#f6c9a8", leaf: "#a3b48c", page: "#f7ebe0" },
    ],
  },
  {
    key: "boda_minimal", name: "Minimalista", category: "boda", layout: "minimal", opening: "cortina",
    description: "Tipografía grande, líneas finas y mucho aire. Moderna y sofisticada.",
    titleFont: "Jost", bodyFont: "Jost",
    nameFonts: [{ key: "serif", label: "Serif fina", family: "Cormorant Garamond", scale: 1 }, { key: "playfair", label: "Editorial", family: "Playfair Display", scale: .9 }, ...pick("allura")],
    palettes: [
      { key: "blanco", label: "Blanco y negro", bg: "#ffffff", ink: "#141414", soft: "#6b6b6b", accent: "#141414", accent2: "#d9d9d9", page: "#ececec" },
      { key: "arena", label: "Arena", bg: "#f7f3ec", ink: "#2a2520", soft: "#776c62", accent: "#9c7b5b", accent2: "#e3d6c4", page: "#ebe3d6" },
      { key: "piedra", label: "Piedra", bg: "#f4f5f5", ink: "#1f2a30", soft: "#66727a", accent: "#4f6470", accent2: "#cfd7db", page: "#e1e6e8" },
      { key: "terracota", label: "Terracota", bg: "#fbf6f1", ink: "#2d211b", soft: "#7a675b", accent: "#b4613f", accent2: "#ecd2c2", page: "#efe2d7" },
    ],
  },
  {
    key: "boda_romantica", name: "Romántica floral", category: "boda", layout: "corona", opening: "sobre",
    description: "Corona de flores y hojas alrededor de sus iniciales o de su foto.",
    titleFont: "Lora", bodyFont: "Lora",
    nameFonts: pick("parisienne", "vibes", "pinyon"),
    palettes: [
      { key: "rubor", label: "Rubor", bg: "#fdf5f3", ink: "#3d2a2c", soft: "#80686b", accent: "#b85c6e", accent2: "#f2c3c8", leaf: "#93a98a", page: "#f3e2df" },
      { key: "vino", label: "Vino", bg: "#fbf6f4", ink: "#341d23", soft: "#7a6066", accent: "#7d2638", accent2: "#d99aa6", leaf: "#6f8a6a", page: "#ecdcdc" },
      { key: "melocoton", label: "Melocotón", bg: "#fff8f2", ink: "#3b2a22", soft: "#806b5f", accent: "#cf7a55", accent2: "#f7c8ae", leaf: "#9cae86", page: "#f5e6da" },
      { key: "lila", label: "Lila", bg: "#faf6fb", ink: "#33293a", soft: "#76697d", accent: "#9a6aa6", accent2: "#dcc1e3", leaf: "#93a796", page: "#ece3ef" },
    ],
  },
];

export const LEGACY_KEYS = ["elegante", "floral", "moderno", "fiesta"] as const;
export const LEGACY_LABELS: Record<string, string> = { elegante: "Elegante", floral: "Floral", moderno: "Moderno", fiesta: "Noche de fiesta" };
export const isLegacy = (key: string) => (LEGACY_KEYS as readonly string[]).includes(key);

export const templateByKey = (key: string | null | undefined) => TEMPLATES.find((t) => t.key === key);
export function resolveDesign(key: string | null | undefined, paletteKey?: string | null, fontKey?: string | null) {
  const t = templateByKey(key) ?? TEMPLATES[0]!;
  const palette = t.palettes.find((p) => p.key === paletteKey) ?? t.palettes[0]!;
  const nameFont = t.nameFonts.find((f) => f.key === fontKey) ?? t.nameFonts[0]!;
  return { t, palette, nameFont };
}

/** Iniciales para monogramas y sellos ("Laura y Diego" → "L & D"). */
export function initials(text: string | null | undefined) {
  const parts = (text ?? "").split(/\s+(?:y|&|e)\s+|\s*&\s*/i).map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]!.charAt(0)} & ${parts[1]!.charAt(0)}`.toUpperCase();
  return (parts[0] ?? "").charAt(0).toUpperCase();
}
