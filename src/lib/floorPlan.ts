/**
 * Planos y mesas: el lugar dibujado a la medida (en metros) y su montaje.
 * Todo se guarda como un JSON (FloorPlan). Las mesas de un evento además existen en
 * event_tables (ahí se sientan los invitados); el plano guarda su posición y forma.
 */

export interface Pt { x: number; y: number }

export type ZoneType = "pool" | "garden" | "dance" | "stage" | "free" | "terrace" | "kitchen" | "restrooms" | "parking" | "other";
export interface Zone {
  id: string; type: ZoneType; label: string;
  shape: "rect" | "ellipse";
  x: number; y: number; w: number; h: number; rot: number;   // centro, medidas y giro (grados)
}

export type TableKind = "round" | "rect" | "square" | "imperial" | "head";
export type ObjectKind = "cocktail" | "dance" | "stage" | "buffet" | "bar" | "dj" | "cake" | "gifts" | "photo" | "lounge" | "plant" | "chairs" | "chair";
export type FixedKind = "wall" | "column" | "door" | "entrance" | "exit" | "stairs" | "tree";
export type ItemKind = TableKind | ObjectKind | FixedKind;

export interface Item {
  id: string; kind: ItemKind;
  x: number; y: number; w: number; h: number; rot: number;   // centro, medidas (m) y giro
  label?: string;
  seats?: number;          // mesas: sillas
  number?: number;         // mesas: número
  rows?: number; cols?: number;   // filas de sillas (auditorio)
}

export interface FloorPlan { v: 1; outline: Pt[]; zones: Zone[]; items: Item[] }

export const TABLE_KINDS: TableKind[] = ["round", "rect", "square", "imperial", "head"];
export const isTable = (k: ItemKind): k is TableKind => (TABLE_KINDS as string[]).includes(k);

export const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (Math.random() * 16) >> (+c / 4)).toString(16)));

// ------------------------------------------------------------------ catálogo
export interface CatalogEntry { kind: ItemKind; label: string; group: "mesa" | "objeto" | "fijo"; w: number; h: number; seats?: number; hint: string; color: string }
export const CATALOG: CatalogEntry[] = [
  { kind: "round", label: "Mesa redonda", group: "mesa", w: 1.8, h: 1.8, seats: 10, hint: "8, 10 o 12 personas", color: "#ffffff" },
  { kind: "rect", label: "Mesa rectangular", group: "mesa", w: 2.4, h: 0.9, seats: 8, hint: "Sillas en los dos lados", color: "#ffffff" },
  { kind: "square", label: "Mesa cuadrada", group: "mesa", w: 1.2, h: 1.2, seats: 4, hint: "4 u 8 personas", color: "#ffffff" },
  { kind: "imperial", label: "Mesa imperial", group: "mesa", w: 6, h: 1.2, seats: 20, hint: "Mesa larga para muchos", color: "#ffffff" },
  { kind: "head", label: "Mesa principal", group: "mesa", w: 4.8, h: 0.8, seats: 8, hint: "Sillas de un solo lado", color: "#ffffff" },
  { kind: "dance", label: "Pista de baile", group: "objeto", w: 6, h: 6, hint: "", color: "#e9d8ff" },
  { kind: "stage", label: "Tarima / escenario", group: "objeto", w: 6, h: 3, hint: "", color: "#d9c7a8" },
  { kind: "buffet", label: "Buffet", group: "objeto", w: 4, h: 0.9, hint: "", color: "#ffe2c2" },
  { kind: "bar", label: "Barra", group: "objeto", w: 3, h: 0.8, hint: "", color: "#cfe3ff" },
  { kind: "dj", label: "DJ / sonido", group: "objeto", w: 2, h: 1.2, hint: "", color: "#d6d6e6" },
  { kind: "cake", label: "Mesa de pastel", group: "objeto", w: 1.2, h: 1.2, hint: "", color: "#ffd6e5" },
  { kind: "gifts", label: "Mesa de regalos", group: "objeto", w: 1.8, h: 0.8, hint: "", color: "#e4f2d6" },
  { kind: "photo", label: "Fotomural", group: "objeto", w: 3, h: 0.5, hint: "", color: "#fff1b8" },
  { kind: "lounge", label: "Sala lounge", group: "objeto", w: 3, h: 2.5, hint: "", color: "#eadfd3" },
  { kind: "cocktail", label: "Mesa cóctel", group: "objeto", w: 0.7, h: 0.7, hint: "De pie", color: "#ffffff" },
  { kind: "chairs", label: "Filas de sillas", group: "objeto", w: 5, h: 4, hint: "Tipo auditorio o ceremonia", color: "#ffffff" },
  { kind: "chair", label: "Silla suelta", group: "objeto", w: 0.5, h: 0.5, hint: "", color: "#ffffff" },
  { kind: "plant", label: "Planta / arreglo", group: "objeto", w: 0.8, h: 0.8, hint: "", color: "#cfe8cf" },
  { kind: "wall", label: "Pared", group: "fijo", w: 4, h: 0.2, hint: "Divisiones interiores", color: "#5b5b66" },
  { kind: "column", label: "Columna", group: "fijo", w: 0.5, h: 0.5, hint: "", color: "#8a8a96" },
  { kind: "door", label: "Puerta", group: "fijo", w: 1.2, h: 0.2, hint: "", color: "#b08a5a" },
  { kind: "entrance", label: "Entrada principal", group: "fijo", w: 2.4, h: 0.4, hint: "", color: "#1f9d55" },
  { kind: "exit", label: "Salida de emergencia", group: "fijo", w: 1.6, h: 0.4, hint: "", color: "#d23b3b" },
  { kind: "stairs", label: "Escalera / rampa", group: "fijo", w: 1.5, h: 3, hint: "", color: "#c9c9d3" },
  { kind: "tree", label: "Árbol", group: "fijo", w: 2.5, h: 2.5, hint: "", color: "#9fcf9a" },
];
export const catalog = (k: ItemKind) => CATALOG.find((c) => c.kind === k)!;
export const itemName = (it: Item) => it.label?.trim() || (isTable(it.kind) ? `Mesa ${it.number ?? ""}`.trim() : catalog(it.kind).label);

export const ZONES: { type: ZoneType; label: string; fill: string; stroke: string }[] = [
  { type: "pool", label: "Piscina", fill: "#bfe4ff", stroke: "#3b9ae1" },
  { type: "garden", label: "Jardín / área verde", fill: "#d7f0cf", stroke: "#5fae4f" },
  { type: "free", label: "Área libre", fill: "#f3f0e6", stroke: "#b9ad8c" },
  { type: "terrace", label: "Terraza", fill: "#f1e4d4", stroke: "#b88b5c" },
  { type: "dance", label: "Pista de baile", fill: "#ecdfff", stroke: "#8b5cf6" },
  { type: "stage", label: "Escenario", fill: "#eadcc4", stroke: "#a17d47" },
  { type: "kitchen", label: "Cocina / servicio", fill: "#e6e6ea", stroke: "#8b8b97" },
  { type: "restrooms", label: "Baños", fill: "#e3eef7", stroke: "#7d9cb8" },
  { type: "parking", label: "Estacionamiento", fill: "#e9e9e9", stroke: "#9a9a9a" },
  { type: "other", label: "Otra área", fill: "#f4efe9", stroke: "#a99b8a" },
];
export const zoneInfo = (t: ZoneType) => ZONES.find((z) => z.type === t) ?? ZONES[ZONES.length - 1]!;

// ------------------------------------------------------------------ mesas: medidas y sillas
/** Medidas que corresponden a la cantidad de sillas (tamaños comunes de alquiler). */
export function tableSize(kind: TableKind, seats: number): { w: number; h: number } {
  const n = Math.max(1, Math.round(seats));
  switch (kind) {
    case "round": { const d = n <= 4 ? 0.9 : n <= 6 ? 1.2 : n <= 8 ? 1.5 : n <= 10 ? 1.8 : n <= 12 ? 2.0 : 2.0 + (n - 12) * 0.12; return { w: d, h: d }; }
    case "square": return n <= 4 ? { w: 1.2, h: 1.2 } : { w: 1.8, h: 1.8 };
    case "rect": return { w: Math.max(1.2, Math.ceil(n / 2) * 0.6), h: 0.9 };
    case "imperial": return { w: Math.max(2.4, Math.ceil(Math.max(0, n - 2) / 2) * 0.6), h: 1.2 };
    case "head": return { w: Math.max(1.2, n * 0.6), h: 0.8 };
  }
}

/** Posición (relativa al centro de la mesa, sin girar) de cada silla. */
export function chairSpots(it: Item): Pt[] {
  if (!isTable(it.kind)) return [];
  const n = Math.max(0, it.seats ?? 0); const out: Pt[] = []; const gap = 0.32;
  if (it.kind === "round") {
    const r = it.w / 2 + gap;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2; out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r }); }
    return out;
  }
  const along = (count: number, len: number, y: number) => { for (let i = 0; i < count; i++) out.push({ x: -len / 2 + (len / count) * (i + 0.5), y }); };
  const hw = it.w / 2, hh = it.h / 2;
  if (it.kind === "head") { along(n, it.w, -hh - gap); return out; }
  if (it.kind === "square") {
    const per = Math.ceil(n / 4); let left = n;
    for (const side of [0, 1, 2, 3]) {
      const c = Math.min(per, left); left -= c;
      for (let i = 0; i < c; i++) {
        const t = -it.w / 2 + (it.w / c) * (i + 0.5);
        out.push(side === 0 ? { x: t, y: -hh - gap } : side === 1 ? { x: hw + gap, y: t } : side === 2 ? { x: -t, y: hh + gap } : { x: -hw - gap, y: -t });
      }
    }
    return out;
  }
  // rectangular e imperial: dos lados largos; en la imperial, una silla en cada cabecera
  let ends = 0;
  if (it.kind === "imperial" && n >= 4) { ends = 2; out.push({ x: -hw - gap, y: 0 }, { x: hw + gap, y: 0 }); }
  const rest = n - ends; const top = Math.ceil(rest / 2);
  along(top, it.w, -hh - gap); along(rest - top, it.w, hh + gap);
  return out;
}

// ------------------------------------------------------------------ geometría
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const rotatePt = (p: Pt, deg: number): Pt => { const a = rad(deg), c = Math.cos(a), s = Math.sin(a); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const snap = (n: number, step: number) => (step > 0 ? Math.round(n / step) * step : n);

export function polygonArea(p: Pt[]) {
  let a = 0; for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; a += p[i]!.x * p[j]!.y - p[j]!.x * p[i]!.y; }
  return Math.abs(a) / 2;
}
export function pointInPolygon(pt: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export function bounds(points: Pt[]) {
  if (!points.length) return { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  return { minX: Math.min(...points.map((p) => p.x)), minY: Math.min(...points.map((p) => p.y)), maxX: Math.max(...points.map((p) => p.x)), maxY: Math.max(...points.map((p) => p.y)) };
}

/** Contorno (convexo) de un elemento en el plano. `withChairs` incluye el espacio de las sillas. */
export function itemPolygon(it: Item, withChairs = false): Pt[] {
  const pad = withChairs && isTable(it.kind) ? 0.55 : 0;
  const round = it.kind === "round" || it.kind === "cocktail" || it.kind === "plant" || it.kind === "tree";
  if (round) {
    const r = it.w / 2 + pad; const n = 16;
    return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return { x: it.x + Math.cos(a) * r, y: it.y + Math.sin(a) * (it.h / 2 + pad) }; });
  }
  const hw = it.w / 2 + (withChairs && (it.kind === "imperial" || it.kind === "square") ? pad : 0);
  const hh = it.h / 2 + pad;
  const top = withChairs && it.kind === "head" ? hh : hh;
  const bottom = withChairs && it.kind === "head" ? it.h / 2 : hh;
  return [{ x: -hw, y: -top }, { x: hw, y: -top }, { x: hw, y: bottom }, { x: -hw, y: bottom }].map((p) => { const r = rotatePt(p, it.rot); return { x: it.x + r.x, y: it.y + r.y }; });
}
export function zonePolygon(z: Zone): Pt[] {
  if (z.shape === "ellipse") return Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; const r = rotatePt({ x: Math.cos(a) * z.w / 2, y: Math.sin(a) * z.h / 2 }, z.rot); return { x: z.x + r.x, y: z.y + r.y }; });
  return [{ x: -z.w / 2, y: -z.h / 2 }, { x: z.w / 2, y: -z.h / 2 }, { x: z.w / 2, y: z.h / 2 }, { x: -z.w / 2, y: z.h / 2 }].map((p) => { const r = rotatePt(p, z.rot); return { x: z.x + r.x, y: z.y + r.y }; });
}

/** ¿Se tocan dos polígonos convexos? (teorema del eje separador) */
export function convexOverlap(a: Pt[], b: Pt[], tol = 0.02) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i]!, p2 = poly[(i + 1) % poly.length]!;
      const nx = p2.y - p1.y, ny = p1.x - p2.x; const len = Math.hypot(nx, ny) || 1;
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const p of a) { const d = (p.x * nx + p.y * ny) / len; minA = Math.min(minA, d); maxA = Math.max(maxA, d); }
      for (const p of b) { const d = (p.x * nx + p.y * ny) / len; minB = Math.min(minB, d); maxB = Math.max(maxB, d); }
      if (maxA < minB + tol || maxB < minA + tol) return false;
    }
  }
  return true;
}

// ------------------------------------------------------------------ avisos
export interface Warning { id: string; text: string }
/** Mesas encimadas, fuera del lugar o dentro de la piscina. */
export function planWarnings(plan: FloorPlan): Warning[] {
  const out: Warning[] = [];
  const movable = plan.items.filter((i) => catalog(i.kind)?.group !== "fijo" && i.kind !== "chairs");
  const hasOutline = plan.outline.length >= 3;
  for (const it of movable) {
    const poly = itemPolygon(it);
    if (hasOutline && !poly.every((p) => pointInPolygon(p, plan.outline))) out.push({ id: it.id, text: `${itemName(it)} queda fuera del lugar.` });
    for (const z of plan.zones) if (z.type === "pool" && convexOverlap(poly, zonePolygon(z))) out.push({ id: it.id, text: `${itemName(it)} está sobre la piscina.` });
  }
  const tables = plan.items.filter((i) => catalog(i.kind)?.group !== "fijo");
  for (let i = 0; i < tables.length; i++) {
    for (let j = i + 1; j < tables.length; j++) {
      const a = tables[i]!, b = tables[j]!;
      if (a.kind === "dance" || b.kind === "dance") { if (!(isTable(a.kind) || isTable(b.kind))) continue; }
      if (convexOverlap(itemPolygon(a, true), itemPolygon(b, true), 0.05)) out.push({ id: a.id, text: `${itemName(a)} y ${itemName(b)} están encimadas.` });
    }
  }
  // un aviso por elemento y situación
  return out.filter((w, i) => out.findIndex((x) => x.text === w.text) === i);
}

// ------------------------------------------------------------------ resumen
export function planStats(plan: FloorPlan) {
  const tables = plan.items.filter((i) => isTable(i.kind));
  const rowChairs = plan.items.filter((i) => i.kind === "chairs").reduce((s, i) => s + (i.rows ?? 0) * (i.cols ?? 0), 0)
    + plan.items.filter((i) => i.kind === "chair").length;
  const seats = tables.reduce((s, t) => s + (t.seats ?? 0), 0);
  return { tables: tables.length, seats, rowChairs, totalSeats: seats + rowChairs, area: plan.outline.length >= 3 ? polygonArea(plan.outline) : 0 };
}

// ------------------------------------------------------------------ formas de partida
export type StartShape = "rect" | "l" | "u" | "free";
export function startOutline(shape: StartShape, w: number, l: number): Pt[] {
  const W = Math.max(3, w), L = Math.max(3, l);
  const h = (n: number) => Math.round(n * 2) / 2;   // medidas a medio metro
  if (shape === "l") return [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: h(L * 0.45) }, { x: h(W * 0.55), y: h(L * 0.45) }, { x: h(W * 0.55), y: L }, { x: 0, y: L }];
  if (shape === "u") return [{ x: 0, y: 0 }, { x: h(W * 0.32), y: 0 }, { x: h(W * 0.32), y: h(L * 0.55) }, { x: h(W * 0.68), y: h(L * 0.55) }, { x: h(W * 0.68), y: 0 }, { x: W, y: 0 }, { x: W, y: L }, { x: 0, y: L }];
  return [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: L }, { x: 0, y: L }];
}

export const emptyPlan = (): FloorPlan => ({ v: 1, outline: [], zones: [], items: [] });

/** Valida y completa un plano guardado (o vacío). */
export function normalizePlan(raw: unknown): FloorPlan {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<FloorPlan>;
  const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    v: 1,
    outline: Array.isArray(p.outline) ? p.outline.map((q) => ({ x: num(q?.x), y: num(q?.y) })) : [],
    zones: Array.isArray(p.zones) ? p.zones.filter((z) => z && z.id).map((z) => ({ ...z, x: num(z.x), y: num(z.y), w: Math.max(0.3, num(z.w, 3)), h: Math.max(0.3, num(z.h, 3)), rot: num(z.rot), shape: z.shape === "ellipse" ? "ellipse" : "rect", label: z.label ?? "" })) : [],
    items: Array.isArray(p.items) ? p.items.filter((i) => i && i.id && CATALOG.some((c) => c.kind === i.kind)).map((i) => ({ ...i, x: num(i.x), y: num(i.y), w: Math.max(0.2, num(i.w, 1)), h: Math.max(0.1, num(i.h, 1)), rot: num(i.rot) })) : [],
  };
}

/** Nuevo elemento del catálogo en una posición. */
export function newItem(kind: ItemKind, at: Pt, number?: number): Item {
  const c = catalog(kind);
  const it: Item = { id: uid(), kind, x: round2(at.x), y: round2(at.y), w: c.w, h: c.h, rot: 0 };
  if (isTable(kind)) { it.seats = c.seats; it.number = number; Object.assign(it, tableSize(kind, c.seats ?? 8)); }
  if (kind === "chairs") { it.rows = 5; it.cols = 8; Object.assign(it, chairBlockSize(5, 8)); }
  return it;
}
export const chairBlockSize = (rows: number, cols: number) => ({ w: round2(Math.max(1, cols) * 0.55 + 0.1), h: round2(Math.max(1, rows) * 0.9) });

/** Busca un lugar libre dentro del lugar para un elemento nuevo (barrido en cuadrícula). */
export function freeSpot(plan: FloorPlan, probe: Item, near?: Pt): Pt {
  const b = plan.outline.length >= 3 ? bounds(plan.outline) : { minX: 0, minY: 0, maxX: 20, maxY: 15 };
  const others = plan.items.map((i) => itemPolygon(i, true));
  const step = 0.5; const cands: Pt[] = [];
  for (let y = b.minY + probe.h / 2 + 0.8; y <= b.maxY - probe.h / 2 - 0.3; y += step)
    for (let x = b.minX + probe.w / 2 + 0.8; x <= b.maxX - probe.w / 2 - 0.3; x += step) cands.push({ x, y });
  if (near) cands.sort((p, q) => dist(p, near) - dist(q, near));
  for (const c of cands) {
    const poly = itemPolygon({ ...probe, x: c.x, y: c.y }, true);
    if (plan.outline.length >= 3 && !itemPolygon({ ...probe, x: c.x, y: c.y }).every((p) => pointInPolygon(p, plan.outline))) continue;
    if (others.some((o) => convexOverlap(poly, o, 0.05))) continue;
    if (plan.zones.some((z) => z.type === "pool" && convexOverlap(poly, zonePolygon(z)))) continue;
    return c;
  }
  return near ?? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

/** Siguiente número de mesa libre. */
export const nextTableNumber = (plan: FloorPlan) => Math.max(0, ...plan.items.filter((i) => isTable(i.kind)).map((i) => i.number ?? 0)) + 1;

/** Renumera las mesas de arriba hacia abajo y de izquierda a derecha. */
export function renumber(plan: FloorPlan): FloorPlan {
  const tables = plan.items.filter((i) => isTable(i.kind)).sort((a, b) => (Math.abs(a.y - b.y) > 1 ? a.y - b.y : a.x - b.x));
  const num = new Map(tables.map((t, i) => [t.id, i + 1]));
  return { ...plan, items: plan.items.map((i) => (num.has(i.id) ? { ...i, number: num.get(i.id) } : i)) };
}

/** Crea un plano a partir de mesas que ya existían (versión anterior, sin plano). */
export function planFromTables(tables: { id: string; name: string; capacity: number; shape: string; pos_x?: number | null; pos_y?: number | null }[]): FloorPlan {
  const n = tables.length;
  const cols = Math.max(3, Math.ceil(Math.sqrt(n * 1.4)));
  const rows = Math.max(2, Math.ceil(n / cols));
  const W = Math.max(14, cols * 3.4 + 2), L = Math.max(12, rows * 3.4 + 6);
  const plan: FloorPlan = { v: 1, outline: startOutline("rect", W, L), zones: [], items: [] };
  tables.forEach((t, i) => {
    const kind: TableKind = t.shape === "round" ? "round" : "rect";
    const size = tableSize(kind, t.capacity);
    const x = t.pos_x != null ? (t.pos_x / 100) * W : 2 + (i % cols) * 3.4 + 1;
    const y = t.pos_y != null ? (t.pos_y / 100) * L : 2 + Math.floor(i / cols) * 3.4 + 1;
    const m = t.name.match(/(\d+)\s*$/);
    plan.items.push({ id: t.id, kind, x: round2(x), y: round2(y), ...size, rot: 0, seats: t.capacity, number: m ? Number(m[1]) : i + 1, label: /^mesa\s*\d+$/i.test(t.name.trim()) ? undefined : t.name });
  });
  return plan;
}
