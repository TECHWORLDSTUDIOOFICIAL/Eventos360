import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronUp, Copy, Hash, Loader2, Maximize, Minus, PenLine, Plus, Printer, Redo2, RotateCcw, RotateCw,
  Search, Shapes, Trash2, Undo2, UserMinus, Users, X,
} from "lucide-react";
import {
  CATALOG, TABLE_KINDS, ZONES, catalog, chairBlockSize, convexOverlap, dist, freeSpot, isTable, itemName, itemPolygon, newItem, nextTableNumber, planStats, planWarnings, pointInPolygon, polygonArea, zonePolygon,
  renumber, rotatePt, round2, snap, startOutline, tableSize, uid, zoneInfo, type FloorPlan, type Item, type ItemKind, type Pt, type StartShape, type TableKind,
  type Zone, type ZoneType,
} from "@/lib/floorPlan";
import { PlanDrawing, planBounds, type Occupancy, type Selection } from "./PlanDrawing";
import { cx } from "@/components/ui";

export interface PlanGuest { id: string; name: string; seats: number; table_id: string | null; group?: string | null }
type Mode = "place" | "setup" | "guests";

const TABLE_LABEL: Record<TableKind, string> = { round: "Redonda", rect: "Rectangular", square: "Cuadrada", imperial: "Imperial", head: "Principal" };

/**
 * Diseñador de planos (pantalla completa). Tres pasos: 1) el lugar, 2) el montaje, 3) los invitados.
 * Guarda solo, unos segundos después de cada cambio.
 */
export function FloorPlanEditor({ initial, title, onSave, onClose, onPrint, guests, onAssign, targetPeople, targetLabel }: {
  initial: FloorPlan; title: string;
  onSave: (plan: FloorPlan) => Promise<string | null>;
  onClose: () => void; onPrint?: () => void;
  guests?: PlanGuest[]; onAssign?: (guestId: string, tableId: string | null) => Promise<string | null>;
  targetPeople?: number; targetLabel?: string;
}) {
  const [plan, setPlan] = useState<FloorPlan>(initial);
  const [past, setPast] = useState<FloorPlan[]>([]);
  const [future, setFuture] = useState<FloorPlan[]>([]);
  const [mode, setMode] = useState<Mode>(initial.outline.length >= 3 ? "setup" : "place");
  const [selection, setSelection] = useState<Selection>(null);
  const [cam, setCam] = useState({ x: -2, y: -2, s: 30 });
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [draft, setDraft] = useState<Pt[] | null>(null);
  const [sheet, setSheet] = useState<null | "add" | "zone" | "fixed" | "many" | "shape">(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [status, setStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [gq, setGq] = useState("");                            // invitados: búsqueda
  const [gBusy, setGBusy] = useState<string | null>(null);
  const [gErr, setGErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const planRef = useRef(plan); planRef.current = plan;

  // ---------------------------------------------------------------- historial y guardado
  const commit = useCallback((next: FloorPlan, base?: FloorPlan) => {
    setPast((p) => [...p.slice(-59), base ?? planRef.current]);
    setFuture([]);
    setPlan(next);
    setStatus("dirty");
  }, []);
  const undo = () => { if (!past.length) return; setFuture((f) => [plan, ...f]); setPlan(past[past.length - 1]!); setPast((p) => p.slice(0, -1)); setStatus("dirty"); setSelection(null); };
  const redo = () => { if (!future.length) return; setPast((p) => [...p, plan]); setPlan(future[0]!); setFuture((f) => f.slice(1)); setStatus("dirty"); setSelection(null); };

  const saving = useRef<Promise<boolean> | null>(null);
  const save = useCallback(async (): Promise<boolean> => {
    if (saving.current) await saving.current;
    const snapshot = planRef.current;
    setStatus("saving");
    const run = onSave(snapshot).then((err) => {
      if (err) { setSaveError(err); setStatus("error"); return false; }
      setSaveError(null);
      setStatus(planRef.current === snapshot ? "saved" : "dirty");
      return true;
    });
    saving.current = run;
    const ok = await run; saving.current = null;
    return ok;
  }, [onSave]);
  useEffect(() => {
    if (status !== "dirty") return;
    const t = setTimeout(() => { void save(); }, 1200);
    return () => clearTimeout(t);
  }, [status, plan, save]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (status === "dirty" || status === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [status]);
  async function close() {
    if (status === "dirty" || status === "saving" || status === "error") {
      const ok = await save();
      if (!ok && !confirm("No se pudieron guardar los últimos cambios. ¿Salir de todas formas?")) return;
    }
    onClose();
  }

  // ---------------------------------------------------------------- cámara
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const fit = useCallback((p: FloorPlan = planRef.current) => {
    const el = box.current; if (!el) return;
    const w = el.clientWidth, h = el.clientHeight;
    const b = p.outline.length || p.items.length || p.zones.length ? planBounds(p) : { x: 0, y: 0, w: 20, h: 15 };
    // deja libre la franja de arriba (resumen) y la de la derecha (botones de zoom)
    const top = 52, right = 60, pad = 18;
    const aw = Math.max(120, w - right - pad * 2), ah = Math.max(120, h - top - pad * 2);
    const s = Math.max(4, Math.min(160, Math.min(aw / b.w, ah / b.h)));
    setCam({ s, x: b.x - (pad + (aw - b.w * s) / 2) / s, y: b.y - (top + pad + (ah - b.h * s) / 2) / s });
  }, []);
  useEffect(() => { const t = setTimeout(() => fit(), 30); return () => clearTimeout(t); }, [fit, panelOpen]);
  const zoom = (f: number, at?: { x: number; y: number }) => setCam((c) => {
    const s = Math.max(4, Math.min(200, c.s * f));
    const px = at?.x ?? size.w / 2, py = at?.y ?? size.h / 2;
    const wx = c.x + px / c.s, wy = c.y + py / c.s;
    return { s, x: wx - px / s, y: wy - py / s };
  });
  const toWorld = (clientX: number, clientY: number): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return { x: cam.x + (clientX - r.left) / cam.s, y: cam.y + (clientY - r.top) / cam.s };
  };
  const center = (): Pt => ({ x: cam.x + size.w / 2 / cam.s, y: cam.y + size.h / 2 / cam.s });
  const focusOn = (p: Pt) => setCam((c) => ({ ...c, x: p.x - size.w / 2 / c.s, y: p.y - size.h / 2 / c.s }));

  // ---------------------------------------------------------------- puntero (mouse y dedos)
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<null | { kind: string; id?: string; index?: number; start: Pt; startClient: { x: number; y: number }; base: FloorPlan; offset?: Pt; moved: boolean; cam0?: typeof cam; d0?: number; mid0?: { x: number; y: number } }>(null);
  const SNAP = 0.1;

  function onPointerDown(e: React.PointerEvent) {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const r = svg.current!.getBoundingClientRect();
      drag.current = { kind: "pinch", start: { x: 0, y: 0 }, startClient: { x: 0, y: 0 }, base: planRef.current, moved: true, cam0: cam, d0: Math.hypot(a.x - b.x, a.y - b.y), mid0: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top } };
      return;
    }
    const el = (e.target as Element).closest("[data-hit]");
    const hit = el?.getAttribute("data-hit") ?? null;
    const id = el?.getAttribute("data-id") ?? undefined;
    const w = toWorld(e.clientX, e.clientY);
    const base = planRef.current;
    if (hit === "close" && draft && draft.length >= 3) { finishDraft(); return; }
    if (hit === "item" && id) {
      const it = base.items.find((i) => i.id === id)!;
      setSelection({ type: "item", id });
      if (mode === "guests") { drag.current = null; return; }
      drag.current = { kind: "item", id, start: w, startClient: { x: e.clientX, y: e.clientY }, base, offset: { x: it.x - w.x, y: it.y - w.y }, moved: false };
      return;
    }
    if (hit === "zone" && id) {
      const z = base.zones.find((q) => q.id === id)!;
      setSelection({ type: "zone", id });
      drag.current = { kind: "zone", id, start: w, startClient: { x: e.clientX, y: e.clientY }, base, offset: { x: z.x - w.x, y: z.y - w.y }, moved: false };
      return;
    }
    if ((hit === "rotate" || hit === "resize") && selection && (selection.type === "item" || selection.type === "zone")) {
      drag.current = { kind: hit, id: selection.id, start: w, startClient: { x: e.clientX, y: e.clientY }, base, moved: false };
      return;
    }
    if (hit === "vertex" && id != null) {
      setSelection({ type: "vertex", id, index: Number(id) });
      drag.current = { kind: "vertex", index: Number(id), start: w, startClient: { x: e.clientX, y: e.clientY }, base, moved: false };
      return;
    }
    if (hit === "edge" && id != null) { setSelection({ type: "edge", id, index: Number(id) }); drag.current = null; return; }
    // fondo: mover la vista (o agregar punto si se está dibujando)
    drag.current = { kind: "pan", start: w, startClient: { x: e.clientX, y: e.clientY }, base, moved: false, cam0: cam };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current; if (!d) return;
    if (d.kind === "pinch" && pointers.current.size >= 2 && d.cam0 && d.d0 && d.mid0) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const r = svg.current!.getBoundingClientRect();
      const s = Math.max(4, Math.min(200, d.cam0.s * (Math.hypot(a.x - b.x, a.y - b.y) / d.d0)));
      const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const wx = d.cam0.x + d.mid0.x / d.cam0.s, wy = d.cam0.y + d.mid0.y / d.cam0.s;
      setCam({ s, x: wx - mid.x / s, y: wy - mid.y / s });
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.startClient.x, e.clientY - d.startClient.y) < 5) return;
    d.moved = true;
    const w = toWorld(e.clientX, e.clientY);
    if (d.kind === "pan" && d.cam0) {
      setCam({ ...d.cam0, x: d.cam0.x - (e.clientX - d.startClient.x) / d.cam0.s, y: d.cam0.y - (e.clientY - d.startClient.y) / d.cam0.s });
      return;
    }
    const b = d.base;
    if (d.kind === "item" && d.id && d.offset) {
      const x = round2(snap(w.x + d.offset.x, SNAP)), y = round2(snap(w.y + d.offset.y, SNAP));
      setPlan({ ...b, items: b.items.map((i) => (i.id === d.id ? { ...i, x, y } : i)) });
    } else if (d.kind === "zone" && d.id && d.offset) {
      const x = round2(snap(w.x + d.offset.x, SNAP)), y = round2(snap(w.y + d.offset.y, SNAP));
      setPlan({ ...b, zones: b.zones.map((z) => (z.id === d.id ? { ...z, x, y } : z)) });
    } else if (d.kind === "vertex" && d.index != null) {
      const x = round2(snap(w.x, SNAP)), y = round2(snap(w.y, SNAP));
      setPlan({ ...b, outline: b.outline.map((p, i) => (i === d.index ? { x, y } : p)) });
    } else if ((d.kind === "rotate" || d.kind === "resize") && d.id) {
      const target = b.items.find((i) => i.id === d.id) ?? b.zones.find((z) => z.id === d.id);
      if (!target) return;
      if (d.kind === "rotate") {
        let deg = (Math.atan2(w.y - target.y, w.x - target.x) * 180) / Math.PI + 90;
        deg = ((Math.round(deg / 15) * 15) % 360 + 360) % 360;
        apply(b, d.id, { rot: deg });
      } else {
        const l = rotatePt({ x: w.x - target.x, y: w.y - target.y }, -target.rot);
        const nw = round2(Math.max(0.3, snap(Math.abs(l.x) * 2, SNAP))), nh = round2(Math.max(0.2, snap(Math.abs(l.y) * 2, SNAP)));
        const it = b.items.find((i) => i.id === d.id);
        if (it?.kind === "chairs") {
          const cols = Math.max(1, Math.round((nw - 0.1) / 0.55)), rows = Math.max(1, Math.round(nh / 0.9));
          apply(b, d.id, { cols, rows, ...chairBlockSize(rows, cols) });
        } else apply(b, d.id, { w: nw, h: nh });
      }
    }
  }
  function apply(b: FloorPlan, id: string, patch: Partial<Item & Zone>) {
    setPlan({ ...b, items: b.items.map((i) => (i.id === id ? { ...i, ...patch } as Item : i)), zones: b.zones.map((z) => (z.id === id ? { ...z, ...patch } as Zone : z)) });
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (d?.kind === "pinch") { if (pointers.current.size === 0) drag.current = null; return; }
    drag.current = null;
    if (!d) return;
    if (d.moved && d.kind !== "pan") { commit(planRef.current, d.base); return; }
    if (!d.moved && d.kind === "pan") {
      if (draft) { const w = toWorld(e.clientX, e.clientY); setDraft([...draft, { x: round2(snap(w.x, 0.5)), y: round2(snap(w.y, 0.5)) }]); return; }
      setSelection(null);
    }
  }
  const onWheel = (e: React.WheelEvent) => { const r = svg.current!.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, { x: e.clientX - r.left, y: e.clientY - r.top }); };

  // teclado (computadora)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && selection) { e.preventDefault(); removeSelected(); }
      else if (e.key === "Escape") { setSelection(null); setSheet(null); setDraft(null); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  // ---------------------------------------------------------------- acciones
  const selItem = selection?.type === "item" ? plan.items.find((i) => i.id === selection.id) : undefined;
  const selZone = selection?.type === "zone" ? plan.zones.find((z) => z.id === selection.id) : undefined;
  const update = (id: string, patch: Partial<Item & Zone>) => commit({ ...plan, items: plan.items.map((i) => (i.id === id ? { ...i, ...patch } as Item : i)), zones: plan.zones.map((z) => (z.id === id ? { ...z, ...patch } as Zone : z)) });

  const occupancy = useMemo(() => {
    const m = new Map<string, Occupancy>();
    for (const t of plan.items) if (isTable(t.kind)) m.set(t.id, { used: 0, cap: t.seats ?? 0 });
    for (const g of guests ?? []) if (g.table_id && m.has(g.table_id)) m.get(g.table_id)!.used += g.seats;
    return m;
  }, [plan.items, guests]);

  function removeSelected() {
    if (!selection) return;
    if (selection.type === "item" && selItem) {
      const used = occupancy.get(selItem.id)?.used ?? 0;
      if (used > 0 && !confirm(`${itemName(selItem)} tiene ${used} persona(s) sentadas. Si la quitas, quedarán sin mesa. ¿Quitarla?`)) return;
      commit({ ...plan, items: plan.items.filter((i) => i.id !== selItem.id) });
    } else if (selection.type === "zone") commit({ ...plan, zones: plan.zones.filter((z) => z.id !== selection.id) });
    else if (selection.type === "vertex") {
      if (plan.outline.length <= 3) { setToast("El lugar necesita al menos 3 esquinas."); return; }
      commit({ ...plan, outline: plan.outline.filter((_, i) => i !== selection.index) });
    }
    setSelection(null);
  }
  function duplicate() {
    if (selItem) {
      const copy: Item = { ...selItem, id: uid(), x: round2(selItem.x + Math.max(1, selItem.w + 0.8)), y: selItem.y, number: isTable(selItem.kind) ? nextTableNumber(plan) : undefined };
      commit({ ...plan, items: [...plan.items, copy] }); setSelection({ type: "item", id: copy.id });
    } else if (selZone) {
      const copy: Zone = { ...selZone, id: uid(), x: round2(selZone.x + selZone.w + 1) };
      commit({ ...plan, zones: [...plan.zones, copy] }); setSelection({ type: "zone", id: copy.id });
    }
  }
  function rotate(by: number) { const t = selItem ?? selZone; if (t) update(t.id, { rot: ((t.rot + by) % 360 + 360) % 360 }); }
  function addItem(kind: ItemKind) {
    const it = newItem(kind, center(), isTable(kind) ? nextTableNumber(plan) : undefined);
    const spot = freeSpot(plan, it, center());
    const placed = { ...it, x: round2(spot.x), y: round2(spot.y) };
    commit({ ...plan, items: [...plan.items, placed] });
    setSelection({ type: "item", id: placed.id }); setSheet(null);
    setToast(`${catalog(kind).label} agregada. Arrástrala para moverla.`);
  }
  function addZone(type: ZoneType, shape: "rect" | "ellipse") {
    const sizes: Partial<Record<ZoneType, [number, number]>> = { pool: [8, 4], garden: [8, 6], dance: [6, 6], stage: [6, 3], kitchen: [4, 4], restrooms: [3, 3], parking: [10, 6], terrace: [6, 4] };
    const [w, h] = sizes[type] ?? [5, 4];
    const c = zoneSpot(plan, w, h, center());
    const z: Zone = { id: uid(), type, label: "", shape, x: round2(c.x), y: round2(c.y), w, h, rot: 0 };
    commit({ ...plan, zones: [...plan.zones, z] }); setSelection({ type: "zone", id: z.id }); setSheet(null);
  }
  function startShape(shape: StartShape, w: number, l: number) {
    if (shape === "free") { setDraft([]); setSheet(null); setSelection(null); setToast("Toca cada esquina del lugar. Para cerrar, toca el primer punto."); return; }
    const next = { ...plan, outline: startOutline(shape, w, l) };
    commit(next); setSheet(null); setTimeout(() => fit(next), 20);
  }
  function finishDraft() {
    if (!draft || draft.length < 3) return;
    const next = { ...plan, outline: draft };
    setDraft(null); commit(next); setTimeout(() => fit(next), 20);
  }
  function setEdgeLength(i: number, len: number) {
    if (!(len > 0.2)) return;
    const n = plan.outline.length; const p = plan.outline[i]!, q = plan.outline[(i + 1) % n]!;
    const d = dist(p, q) || 1;
    const nq = { x: round2(p.x + ((q.x - p.x) / d) * len), y: round2(p.y + ((q.y - p.y) / d) * len) };
    // Si el lado siguiente forma una esquina recta, se mueve junto para conservar el ángulo recto
    const ri = (i + 2) % n; const r = plan.outline[ri]!;
    const dot = (q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y);
    const perpendicular = n > 3 && ri !== i && Math.abs(dot) < 0.01 * d * (dist(q, r) || 1);
    const delta = { x: nq.x - q.x, y: nq.y - q.y };
    commit({ ...plan, outline: plan.outline.map((v, k) => (k === (i + 1) % n ? nq : perpendicular && k === ri ? { x: round2(v.x + delta.x), y: round2(v.y + delta.y) } : v)) });
  }
  function addVertexOnEdge(i: number) {
    const n = plan.outline.length; const p = plan.outline[i]!, q = plan.outline[(i + 1) % n]!;
    const m = { x: round2((p.x + q.x) / 2), y: round2((p.y + q.y) / 2) };
    const outline = [...plan.outline.slice(0, i + 1), m, ...plan.outline.slice(i + 1)];
    commit({ ...plan, outline }); setSelection({ type: "vertex", id: String(i + 1), index: i + 1 });
  }
  function addMany(count: number, cols: number, gap: number) {
    if (!selItem) return;
    const stepX = selItem.w + (isTable(selItem.kind) ? 1.1 : 0) + gap, stepY = selItem.h + (isTable(selItem.kind) ? 1.1 : 0) + gap;
    let num = nextTableNumber(plan);
    let next = plan; let outside = 0;
    for (let k = 1; k <= count; k++) {
      const col = k % cols, row = Math.floor(k / cols);
      const want = { x: round2(selItem.x + col * stepX), y: round2(selItem.y + row * stepY) };
      const copy: Item = { ...selItem, id: uid(), ...want, number: isTable(selItem.kind) ? num++ : undefined };
      // si el lugar deseado choca o queda fuera, se busca el espacio libre más cercano dentro del lugar
      const ok = fits(next, copy);
      const at = ok ? want : freeSpot(next, copy, want);
      const placed = { ...copy, x: round2(at.x), y: round2(at.y) };
      if (!fits(next, placed)) outside++;
      next = { ...next, items: [...next.items, placed] };
    }
    commit(next); setSheet(null);
    setToast(outside ? `Se agregaron ${count}, pero ${outside} no caben bien: revisa los avisos o agranda el lugar.` : `Se agregaron ${count} ${isTable(selItem.kind) ? "mesas" : "elementos"} iguales.`);
  }

  async function goMode(m: Mode) {
    if (m === mode) return;
    if (m !== "place" && plan.outline.length < 3) { setToast("Primero crea la forma del lugar (paso 1)."); return; }
    if (m === "guests" && (status !== "saved")) { const ok = await save(); if (!ok) return; }
    setDraft(null); setSelection(null); setSheet(null); setMode(m);
  }

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3200); return () => clearTimeout(t); }, [toast]);

  const deferred = useDeferredValue(plan);
  const warnings = useMemo(() => planWarnings(deferred), [deferred]);
  const warnSet = useMemo(() => new Set(warnings.map((w) => w.id)), [warnings]);
  const stats = planStats(plan);
  const people = guests ? guests.reduce((s, g) => s + g.seats, 0) : targetPeople ?? 0;

  // ---------------------------------------------------------------- interfaz
  const steps: { k: Mode; label: string }[] = [{ k: "place", label: "Lugar" }, { k: "setup", label: "Montaje" }, ...(guests ? [{ k: "guests" as Mode, label: "Invitados" }] : [])];
  const hint = draft ? "Toca cada esquina del lugar. Para cerrar la forma, toca el primer punto (naranja) o «Terminar»."
    : mode === "place" ? (plan.outline.length < 3 ? "Paso 1: crea la forma de tu lugar." : "Arrastra las esquinas o toca una medida para escribirla. Agrega áreas como piscina o jardín.")
    : mode === "setup" ? "Paso 2: agrega mesas y objetos y arrástralos a su lugar. Dos dedos para acercar."
    : "Paso 3: toca una mesa para sentar a tus invitados.";

  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-paper text-ink" role="dialog" aria-modal="true" aria-label={`Diseñador de planos: ${title}`}>
      {/* barra superior */}
      <header className="flex items-center gap-2 border-b border-line bg-card px-2 py-2 sm:px-4">
        <button type="button" onClick={() => void close()} className="flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold hover:bg-ink/5" aria-label="Salir del diseñador">
          <ArrowLeft className="size-5" /><span className="hidden sm:inline">Salir</span>
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold sm:text-base">{title}</div>
          <div className="flex items-center gap-1 text-xs text-muted">
            {status === "saving" ? <><Loader2 className="size-3 animate-spin" />Guardando…</> : status === "saved" ? <><Check className="size-3 text-ok" />Guardado</>
              : status === "error" ? <span className="text-danger">No se guardó</span> : <>Cambios sin guardar</>}
          </div>
        </div>
        <button type="button" onClick={undo} disabled={!past.length} className="grid size-10 place-items-center rounded-xl hover:bg-ink/5 disabled:opacity-30" aria-label="Deshacer"><Undo2 className="size-5" /></button>
        <button type="button" onClick={redo} disabled={!future.length} className="grid size-10 place-items-center rounded-xl hover:bg-ink/5 disabled:opacity-30" aria-label="Rehacer"><Redo2 className="size-5" /></button>
        {onPrint && <button type="button" onClick={async () => { if (status !== "saved") await save(); onPrint(); }} className="hidden size-10 place-items-center rounded-xl hover:bg-ink/5 sm:grid" aria-label="Imprimir"><Printer className="size-5" /></button>}
      </header>

      {/* pasos */}
      <div className="flex items-center gap-2 border-b border-line bg-card px-2 py-2 sm:px-4">
        <div className="grid flex-1 gap-1 rounded-xl bg-paper p-1 sm:flex-none" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          {steps.map((s, i) => (
            <button key={s.k} type="button" onClick={() => void goMode(s.k)} aria-pressed={mode === s.k}
              className={cx("flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition", mode === s.k ? "bg-ink text-paper shadow-sm" : "text-ink-soft hover:bg-ink/5")}>
              <span className={cx("grid size-5 place-items-center rounded-full text-[11px]", mode === s.k ? "bg-paper text-ink" : "bg-ink/10")}>{i + 1}</span>{s.label}
            </button>
          ))}
        </div>
        <p className="hidden min-w-0 flex-1 truncate text-sm text-muted lg:block">{hint}</p>
      </div>

      {saveError && (
        <div className="flex items-start gap-2 border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /><span className="flex-1">{saveError}</span>
          <button type="button" onClick={() => void save()} className="font-semibold underline">Reintentar</button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* lienzo */}
        <div ref={box} className="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-[#eef0f3]">
          <svg ref={svg} width={size.w} height={size.h} viewBox={`${cam.x} ${cam.y} ${size.w / cam.s} ${size.h / cam.s}`} className="block"
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel}>
            <PlanDrawing plan={plan} px={cam.s} mode={mode} selection={selection} occupancy={guests ? occupancy : undefined} highlight={highlight} warnings={warnSet} draft={draft ?? undefined} />
          </svg>

          {/* resumen */}
          <div className="pointer-events-none absolute left-2 top-2 flex max-w-[calc(100%-4.5rem)] flex-wrap gap-1.5">
            <span className="rounded-full bg-card/95 px-3 py-1 text-xs font-semibold shadow-sm">{stats.tables} mesas · {stats.totalSeats} sillas</span>
            {stats.area > 0 && <span className="rounded-full bg-card/95 px-3 py-1 text-xs font-medium text-muted shadow-sm">{Math.round(stats.area)} m²</span>}
            {people > 0 && mode !== "place" && <span className={cx("rounded-full px-3 py-1 text-xs font-semibold shadow-sm", stats.totalSeats >= people ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn")}>
              {stats.totalSeats >= people ? `Alcanza para ${people} ${targetLabel ?? "personas"}` : `Faltan ${people - stats.totalSeats} sillas para ${people} ${targetLabel ?? "personas"}`}</span>}
            {warnings.length > 0 && mode !== "place" && (
              <button type="button" onClick={() => { const w = warnings[0]!; const it = plan.items.find((i) => i.id === w.id); if (it) { setSelection({ type: "item", id: it.id }); focusOn(it); } setToast(w.text); }}
                className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 shadow-sm">
                <AlertTriangle className="size-3.5" />{warnings.length} {warnings.length === 1 ? "aviso" : "avisos"}
              </button>
            )}
          </div>
          {/* zoom */}
          <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-xl border border-line bg-card shadow-md">
            <button type="button" onClick={() => zoom(1.25)} className="grid size-11 place-items-center hover:bg-ink/5" aria-label="Acercar"><Plus className="size-5" /></button>
            <button type="button" onClick={() => zoom(1 / 1.25)} className="grid size-11 place-items-center border-t border-line hover:bg-ink/5" aria-label="Alejar"><Minus className="size-5" /></button>
            <button type="button" onClick={() => fit()} className="grid size-11 place-items-center border-t border-line hover:bg-ink/5" aria-label="Ver todo"><Maximize className="size-4" /></button>
          </div>
          {toast && <div className="pointer-events-none absolute inset-x-3 bottom-3 mx-auto w-fit max-w-[calc(100%-5rem)] rounded-xl bg-ink px-4 py-2.5 text-center text-sm text-paper shadow-lg">{toast}</div>}
        </div>

        {/* panel */}
        <aside className={cx("flex min-h-0 flex-col border-line bg-card lg:w-[360px] lg:border-l", "border-t lg:border-t-0", panelOpen ? "max-h-[46%] lg:max-h-none" : "max-h-12 lg:max-h-none")}>
          <button type="button" onClick={() => setPanelOpen(!panelOpen)} className="flex items-center gap-2 px-4 py-2.5 text-left text-sm lg:hidden" aria-expanded={panelOpen}>
            <span className="min-w-0 flex-1 truncate text-muted">{hint}</span>{panelOpen ? <ChevronDown className="size-4 shrink-0" /> : <ChevronUp className="size-4 shrink-0" />}
          </button>
          <div className={cx("min-h-0 flex-1 overflow-y-auto px-4 pb-4 lg:pt-4", !panelOpen && "hidden lg:block")}>
            {mode === "place" && placePanel()}
            {mode === "setup" && setupPanel()}
            {mode === "guests" && guests && onAssign && guestsPanel()}
          </div>
        </aside>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onClick={() => setSheet(null)}>
          <div className="max-h-[88%] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-card p-5 shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{sheet === "add" ? "Agregar al montaje" : sheet === "zone" ? "Agregar un área" : sheet === "fixed" ? "Elementos fijos del lugar" : sheet === "many" ? "Agregar varias iguales" : "Forma del lugar"}</h2>
              <button type="button" onClick={() => setSheet(null)} className="grid size-9 place-items-center rounded-full hover:bg-ink/5" aria-label="Cerrar"><X className="size-5" /></button>
            </div>
            {sheet === "add" && <Palette groups={["mesa", "objeto"]} onPick={addItem} />}
            {sheet === "fixed" && <Palette groups={["fijo"]} onPick={addItem} />}
            {sheet === "zone" && <ZonePicker onPick={addZone} />}
            {sheet === "shape" && <ShapePicker onPick={startShape} hasOutline={plan.outline.length >= 3} />}
            {sheet === "many" && selItem && <ManyForm item={selItem} onAdd={addMany} />}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );

  // ---------------------------------------------------------------- paneles (usan el estado de arriba)
  function placePanel() {
    if (draft) return (
      <div className="space-y-3">
        <p className="text-sm">Toca en el plano cada esquina del lugar, en orden. Llevas <b>{draft.length}</b> {draft.length === 1 ? "punto" : "puntos"}.</p>
        <div className="flex flex-wrap gap-2">
          <Btn onClick={finishDraft} disabled={draft.length < 3} primary>Terminar forma</Btn>
          <Btn onClick={() => setDraft(draft.slice(0, -1))} disabled={!draft.length}>Quitar último punto</Btn>
          <Btn onClick={() => setDraft(null)}>Cancelar</Btn>
        </div>
      </div>
    );
    if (plan.outline.length < 3) return <ShapePicker onPick={startShape} hasOutline={false} inline />;
    if (selection?.type === "edge") {
      const i = selection.index!; const p = plan.outline[i]!, q = plan.outline[(i + 1) % plan.outline.length]!;
      return (
        <div className="space-y-3">
          <PanelTitle>Lado del lugar</PanelTitle>
          <NumberField label="Largo de este lado (m)" value={round2(dist(p, q))} onCommit={(v) => setEdgeLength(i, v)} step={0.1} />
          <div className="flex flex-wrap gap-2"><Btn onClick={() => addVertexOnEdge(i)}><Plus className="size-4" />Agregar esquina aquí</Btn></div>
          <p className="text-xs text-muted">Al cambiar el largo se mueve el final de este lado; si la pared de al lado es recta, se mueve con él para conservar la escuadra. Con «Agregar esquina» puedes hacer formas irregulares.</p>
        </div>
      );
    }
    if (selection?.type === "vertex") return (
      <div className="space-y-3">
        <PanelTitle>Esquina</PanelTitle>
        <p className="text-sm text-muted">Arrástrala para cambiar la forma del lugar.</p>
        <Btn onClick={removeSelected} danger><Trash2 className="size-4" />Quitar esta esquina</Btn>
      </div>
    );
    if (selZone) return zoneForm(selZone);
    if (selItem && catalog(selItem.kind).group === "fijo") return itemForm(selItem);
    return (
      <div className="space-y-4">
        <div className="rounded-2xl bg-paper px-4 py-3 text-sm"><b>{Math.round(polygonArea(plan.outline))} m²</b> · {plan.outline.length} esquinas<span className="block text-xs text-muted">Arrastra una esquina naranja o toca una medida para escribirla.</span></div>
        <div className="grid gap-2">
          <BigBtn icon={<Shapes className="size-5" />} title="Agregar un área" sub="Piscina, jardín, terraza, pista, baños…" onClick={() => setSheet("zone")} />
          <BigBtn icon={<PenLine className="size-5" />} title="Elementos fijos" sub="Paredes, columnas, puertas, entradas, árboles" onClick={() => setSheet("fixed")} />
          <BigBtn icon={<RotateCcw className="size-5" />} title="Cambiar la forma" sub="Empezar el contorno de nuevo" onClick={() => setSheet("shape")} />
        </div>
        <Btn onClick={() => void goMode("setup")} primary>Siguiente: montaje →</Btn>
      </div>
    );
  }

  function setupPanel() {
    if (selItem && catalog(selItem.kind).group !== "fijo") return itemForm(selItem);
    return (
      <div className="space-y-4">
        <Btn onClick={() => setSheet("add")} primary><Plus className="size-4" />Agregar mesa u objeto</Btn>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <Stat label="Mesas" value={stats.tables} /><Stat label="Sillas en mesas" value={stats.seats} />
          {stats.rowChairs > 0 && <Stat label="Sillas en filas" value={stats.rowChairs} />}
          {people > 0 && <Stat label={guests ? "Personas invitadas" : "Personas esperadas"} value={people} />}
        </div>
        {stats.tables > 1 && <Btn onClick={() => { commit(renumber(plan)); setToast("Mesas numeradas de arriba hacia abajo y de izquierda a derecha."); }}><Hash className="size-4" />Numerar mesas en orden</Btn>}
        {warnings.length > 0 && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-red-800"><AlertTriangle className="size-4" />Revisa</p>
            <ul className="space-y-1 text-sm">{warnings.slice(0, 8).map((w, k) => (
              <li key={k}><button type="button" className="text-left text-red-800 underline-offset-2 hover:underline" onClick={() => { const it = plan.items.find((i) => i.id === w.id); if (it) { setSelection({ type: "item", id: it.id }); focusOn(it); } }}>{w.text}</button></li>
            ))}</ul>
          </div>
        )}
        <p className="text-xs text-muted">Toca un elemento para editarlo. Arrastra el círculo naranja para girarlo. Las paredes y áreas se editan en el paso 1.</p>
        {guests && <Btn onClick={() => void goMode("guests")}>Siguiente: invitados →</Btn>}
      </div>
    );
  }

  function itemForm(it: Item) {
    const table = isTable(it.kind);
    const used = occupancy.get(it.id)?.used ?? 0;
    return (
      <div className="space-y-3">
        <PanelTitle>{table ? `${TABLE_LABEL[it.kind as TableKind]} · ${itemName(it)}` : catalog(it.kind).label}</PanelTitle>
        {table && <>
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="Número" value={it.number ?? 0} step={1} min={0} onCommit={(v) => update(it.id, { number: Math.max(0, Math.round(v)) })} />
            <NumberField label="Sillas" value={it.seats ?? 0} step={1} min={Math.max(1, used)} max={60}
              onCommit={(v) => { const n = Math.max(1, Math.min(60, Math.round(v))); if (n < used) { setToast(`Hay ${used} personas sentadas: deja al menos ${used} sillas.`); return; } update(it.id, { seats: n, ...tableSize(it.kind as TableKind, n) }); }} />
          </div>
          <TextField label="Nombre (opcional)" value={it.label ?? ""} placeholder="Ej. Familia de la novia" onCommit={(v) => update(it.id, { label: v.slice(0, 40) || undefined })} />
          <div>
            <div className="mb-1.5 text-xs font-semibold text-muted">Tipo de mesa</div>
            <div className="flex flex-wrap gap-1.5">{TABLE_KINDS.map((k) => (
              <button key={k} type="button" onClick={() => update(it.id, { kind: k, ...tableSize(k, it.seats ?? 8) })}
                className={cx("rounded-full border px-3 py-1.5 text-xs font-semibold", it.kind === k ? "border-ink bg-ink text-paper" : "border-line")}>{TABLE_LABEL[k]}</button>))}</div>
          </div>
          {used > 0 && <p className="text-xs text-muted">{used} persona(s) sentadas en esta mesa.</p>}
        </>}
        {!table && it.kind !== "wall" && it.kind !== "column" && <TextField label="Nombre (opcional)" value={it.label ?? ""} placeholder={catalog(it.kind).label} onCommit={(v) => update(it.id, { label: v.slice(0, 40) || undefined })} />}
        {it.kind === "chairs" ? (
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="Filas" value={it.rows ?? 1} step={1} min={1} max={60} onCommit={(v) => { const rows = Math.max(1, Math.min(60, Math.round(v))); update(it.id, { rows, ...chairBlockSize(rows, it.cols ?? 1) }); }} />
            <NumberField label="Sillas por fila" value={it.cols ?? 1} step={1} min={1} max={60} onCommit={(v) => { const cols = Math.max(1, Math.min(60, Math.round(v))); update(it.id, { cols, ...chairBlockSize(it.rows ?? 1, cols) }); }} />
          </div>
        ) : !table && it.kind !== "chair" && it.kind !== "cocktail" && (
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="Ancho (m)" value={it.w} step={0.1} min={0.2} onCommit={(v) => update(it.id, { w: round2(Math.max(0.2, v)) })} />
            <NumberField label="Largo (m)" value={it.h} step={0.1} min={0.1} onCommit={(v) => update(it.id, { h: round2(Math.max(0.1, v)) })} />
          </div>
        )}
        {actions({ onRotateL: () => rotate(-15), onRotateR: () => rotate(15), onDuplicate: duplicate, onMany: () => setSheet("many"), onDelete: removeSelected })}
        <button type="button" onClick={() => setSelection(null)} className="text-sm font-semibold text-muted">Listo</button>
      </div>
    );
  }

  function zoneForm(z: Zone) {
    return (
      <div className="space-y-3">
        <PanelTitle>Área · {z.label || zoneInfo(z.type).label}</PanelTitle>
        <label className="block text-xs font-semibold text-muted">Tipo
          <select value={z.type} onChange={(e) => update(z.id, { type: e.target.value as ZoneType })} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-sm">
            {ZONES.map((o) => <option key={o.type} value={o.type}>{o.label}</option>)}
          </select>
        </label>
        <TextField label="Nombre (opcional)" value={z.label} placeholder={zoneInfo(z.type).label} onCommit={(v) => update(z.id, { label: v.slice(0, 40) })} />
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Ancho (m)" value={z.w} step={0.5} min={0.5} onCommit={(v) => update(z.id, { w: round2(Math.max(0.5, v)) })} />
          <NumberField label="Largo (m)" value={z.h} step={0.5} min={0.5} onCommit={(v) => update(z.id, { h: round2(Math.max(0.5, v)) })} />
        </div>
        <div className="flex gap-1.5">{(["rect", "ellipse"] as const).map((s) => (
          <button key={s} type="button" onClick={() => update(z.id, { shape: s })} className={cx("rounded-full border px-3 py-1.5 text-xs font-semibold", z.shape === s ? "border-ink bg-ink text-paper" : "border-line")}>{s === "rect" ? "Rectangular" : "Ovalada"}</button>))}</div>
        {actions({ onRotateL: () => rotate(-15), onRotateR: () => rotate(15), onDuplicate: duplicate, onDelete: removeSelected })}
        <button type="button" onClick={() => setSelection(null)} className="text-sm font-semibold text-muted">Listo</button>
      </div>
    );
  }

  function guestsPanel() {
    const [q, setQ] = [gq, setGq] as const;
    const [busy, setBusy] = [gBusy, setGBusy] as const;
    const [err, setErr] = [gErr, setGErr] as const;
    const list = guests ?? [];
    const table = selItem && isTable(selItem.kind) ? selItem : undefined;
    const tableName = (id: string | null) => { const t = plan.items.find((i) => i.id === id); return t ? itemName(t) : null; };
    async function assign(g: PlanGuest, tableId: string | null) {
      setBusy(g.id); setErr(null);
      const e = await onAssign!(g.id, tableId);
      setBusy(null); if (e) setErr(e);
    }
    const seatedPeople = list.filter((g) => g.table_id).reduce((s, g) => s + g.seats, 0);
    const total = list.reduce((s, g) => s + g.seats, 0);
    if (table) {
      const occ = occupancy.get(table.id) ?? { used: 0, cap: table.seats ?? 0 };
      const here = list.filter((g) => g.table_id === table.id);
      const free = occ.cap - occ.used;
      const waiting = list.filter((g) => !g.table_id).sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.name.localeCompare(b.name));
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2"><PanelTitle>{itemName(table)}</PanelTitle>
            <span className={cx("rounded-full px-2.5 py-1 text-xs font-semibold", occ.used > occ.cap ? "bg-red-50 text-red-700" : occ.used >= occ.cap ? "bg-ok-soft text-ok" : "bg-paper")}>{occ.used} de {occ.cap} sillas</span></div>
          {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          {here.length > 0 ? (
            <ul className="divide-y divide-line rounded-xl border border-line">{here.map((g) => (
              <li key={g.id} className="flex items-center gap-2 px-3 py-2 text-sm"><span className="min-w-0 flex-1 truncate">{g.name}{g.seats > 1 && <span className="text-muted"> · {g.seats} personas</span>}</span>
                <button type="button" disabled={busy === g.id} onClick={() => void assign(g, null)} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={`Quitar a ${g.name} de la mesa`}>{busy === g.id ? <Loader2 className="size-4 animate-spin" /> : <UserMinus className="size-4" />}</button></li>))}</ul>
          ) : <p className="text-sm text-muted">Nadie sentado todavía.</p>}
          <div className="pt-1 text-xs font-semibold uppercase tracking-wider text-muted">Sentar aquí ({free > 0 ? `${free} libres` : "llena"})</div>
          {waiting.length ? (
            <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">{waiting.map((g) => (
              <li key={g.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1"><span className="block truncate">{g.name}</span><span className="block text-xs text-muted">{g.seats} {g.seats === 1 ? "persona" : "personas"}{g.group ? ` · ${g.group}` : ""}</span></span>
                <button type="button" disabled={busy === g.id || g.seats > free} onClick={() => void assign(g, table.id)}
                  className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-paper disabled:opacity-30">{busy === g.id ? "…" : "Sentar"}</button>
              </li>))}</ul>
          ) : <p className="text-sm text-muted">Todos los invitados ya tienen mesa.</p>}
          <button type="button" onClick={() => setSelection(null)} className="text-sm font-semibold text-muted">← Ver todas las mesas</button>
        </div>
      );
    }
    const results = q.trim() ? list.filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12) : [];
    return (
      <div className="space-y-3">
        <div className="rounded-2xl bg-paper px-4 py-3 text-sm"><b>{seatedPeople} de {total}</b> personas con mesa<span className="block text-xs text-muted">Toca una mesa en el plano para sentar invitados.</span></div>
        <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar a un invitado" className="h-11 w-full rounded-xl border border-line bg-card pl-9 pr-3 text-sm" /></label>
        {results.length > 0 && <ul className="divide-y divide-line rounded-xl border border-line">{results.map((g) => (
          <li key={g.id}><button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-ink/5" onClick={() => {
            const t = plan.items.find((i) => i.id === g.table_id);
            if (t) { setHighlight(t.id); focusOn(t); setTimeout(() => setHighlight(null), 4000); } else setToast(`${g.name} todavía no tiene mesa.`);
          }}><span className="min-w-0 flex-1 truncate">{g.name}</span><span className={cx("text-xs", g.table_id ? "font-semibold" : "text-muted")}>{tableName(g.table_id) ?? "Sin mesa"}</span></button></li>))}</ul>}
        <div className="flex flex-wrap gap-1.5 text-xs"><Legend color="#ffffff" label="Vacía" /><Legend color="#fff3d6" label="Con lugares" /><Legend color="#d9f4e4" label="Llena" /><Legend color="#fde2e2" label="Pasada" /></div>
        <p className="flex items-center gap-1.5 text-xs text-muted"><Users className="size-3.5" />Los pendientes ocupan el máximo de su invitación; los confirmados, las personas que confirmaron.</p>
      </div>
    );
  }

  function actions({ onRotateL, onRotateR, onDuplicate, onMany, onDelete }: { onRotateL: () => void; onRotateR: () => void; onDuplicate: () => void; onMany?: () => void; onDelete: () => void }) {
    return (
      <div className="grid grid-cols-4 gap-1.5">
        <IconAct label="Girar ←" onClick={onRotateL}><RotateCcw className="size-4" /></IconAct>
        <IconAct label="Girar →" onClick={onRotateR}><RotateCw className="size-4" /></IconAct>
        <IconAct label="Duplicar" onClick={onDuplicate}><Copy className="size-4" /></IconAct>
        <IconAct label="Quitar" onClick={onDelete} danger><Trash2 className="size-4" /></IconAct>
        {onMany && <button type="button" onClick={onMany} className="col-span-4 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold hover:bg-ink/5">Agregar varias iguales…</button>}
      </div>
    );
  }
}

// ------------------------------------------------------------------ ubicación
/** ¿El elemento cabe ahí? (dentro del lugar, sin chocar ni caer en la piscina) */
function fits(plan: FloorPlan, it: Item) {
  const mine = itemPolygon(it, true);
  if (plan.outline.length >= 3 && !itemPolygon(it).every((q) => pointInPolygon(q, plan.outline))) return false;
  if (plan.items.some((o) => o.id !== it.id && convexOverlap(mine, itemPolygon(o, true), 0.05))) return false;
  return !plan.zones.some((z) => z.type === "pool" && convexOverlap(mine, zonePolygon(z)));
}
/** Punto dentro del lugar donde cabe un área de w × h, lo más cerca posible de `near`. */
function zoneSpot(plan: FloorPlan, w: number, h: number, near: Pt): Pt {
  if (plan.outline.length < 3) return near;
  const inside = (c: Pt) => zonePolygon({ id: "", type: "free", label: "", shape: "rect", x: c.x, y: c.y, w, h, rot: 0 }).every((q) => pointInPolygon(q, plan.outline));
  if (inside(near)) return near;
  const xs = plan.outline.map((q) => q.x), ys = plan.outline.map((q) => q.y);
  const cands: Pt[] = [];
  for (let y = Math.min(...ys) + h / 2; y <= Math.max(...ys) - h / 2; y += 0.5) for (let x = Math.min(...xs) + w / 2; x <= Math.max(...xs) - w / 2; x += 0.5) cands.push({ x, y });
  cands.sort((a, b) => dist(a, near) - dist(b, near));
  return cands.find(inside) ?? near;
}

// ------------------------------------------------------------------ piezas
function Palette({ groups, onPick }: { groups: ("mesa" | "objeto" | "fijo")[]; onPick: (k: ItemKind) => void }) {
  const titles = { mesa: "Mesas", objeto: "Objetos y áreas del evento", fijo: "Elementos fijos" };
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g}>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{titles[g]}</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CATALOG.filter((c) => c.group === g).map((c) => (
              <button key={c.kind} type="button" onClick={() => onPick(c.kind)} className="flex flex-col items-center gap-1.5 rounded-2xl border border-line p-3 text-center hover:border-ink/30 hover:bg-ink/[.03] active:scale-[.98]">
                <MiniIcon kind={c.kind} color={c.color} />
                <span className="text-sm font-semibold leading-tight">{c.label}</span>
                {c.hint && <span className="text-[11px] leading-tight text-muted">{c.hint}</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function MiniIcon({ kind, color }: { kind: ItemKind; color: string }) {
  const s = "#55555f";
  const chairs = (pts: [number, number][]) => pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3" fill="#fff" stroke={s} strokeWidth="1.2" />);
  return (
    <svg viewBox="0 0 48 36" width="48" height="36" aria-hidden>
      {kind === "round" ? <>{chairs(Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return [24 + Math.cos(a) * 14, 18 + Math.sin(a) * 14] as [number, number]; }))}<circle cx="24" cy="18" r="9" fill="#fff" stroke={s} strokeWidth="1.5" /></>
        : kind === "rect" || kind === "imperial" ? <>{chairs([[12, 8], [20, 8], [28, 8], [36, 8], [12, 28], [20, 28], [28, 28], [36, 28]])}<rect x="7" y="12" width="34" height="12" rx="1.5" fill="#fff" stroke={s} strokeWidth="1.5" /></>
        : kind === "square" ? <>{chairs([[24, 5], [37, 18], [24, 31], [11, 18]])}<rect x="15" y="9" width="18" height="18" rx="1.5" fill="#fff" stroke={s} strokeWidth="1.5" /></>
        : kind === "head" ? <>{chairs([[10, 9], [18, 9], [26, 9], [34, 9], [42, 9]])}<rect x="5" y="14" width="40" height="9" rx="1.5" fill="#fff" stroke={s} strokeWidth="1.5" /></>
        : kind === "chairs" ? <>{Array.from({ length: 12 }, (_, k) => <rect key={k} x={8 + (k % 4) * 9} y={6 + Math.floor(k / 4) * 9} width="6" height="5" rx="1" fill="#fff" stroke={s} strokeWidth="1.1" />)}</>
        : kind === "cocktail" || kind === "plant" || kind === "tree" || kind === "chair" ? <circle cx="24" cy="18" r={kind === "chair" ? 6 : 11} fill={color} stroke={s} strokeWidth="1.5" />
        : kind === "door" ? <><rect x="10" y="22" width="28" height="4" fill={color} /><path d="M10 26 A 28 28 0 0 1 38 0" fill="none" stroke={s} strokeDasharray="2 2" /></>
        : <rect x={kind === "wall" ? 4 : 8} y={kind === "wall" || kind === "photo" || kind === "entrance" || kind === "exit" ? 15 : 7} width={kind === "wall" ? 40 : 32} height={kind === "wall" || kind === "photo" || kind === "entrance" || kind === "exit" ? 6 : 22} rx="2" fill={color} stroke={s} strokeWidth="1.5" />}
    </svg>
  );
}

function ZonePicker({ onPick }: { onPick: (t: ZoneType, s: "rect" | "ellipse") => void }) {
  const [shape, setShape] = useState<"rect" | "ellipse">("rect");
  return (
    <div className="space-y-3">
      <div className="flex gap-1.5">{(["rect", "ellipse"] as const).map((s) => (
        <button key={s} type="button" onClick={() => setShape(s)} className={cx("rounded-full border px-3 py-1.5 text-sm font-semibold", shape === s ? "border-ink bg-ink text-paper" : "border-line")}>{s === "rect" ? "Rectangular" : "Ovalada"}</button>))}</div>
      <div className="grid grid-cols-2 gap-2">{ZONES.map((z) => (
        <button key={z.type} type="button" onClick={() => onPick(z.type, shape)} className="flex items-center gap-2.5 rounded-2xl border border-line p-3 text-left text-sm font-semibold hover:border-ink/30">
          <span className={cx("size-7 shrink-0 border-2", shape === "ellipse" ? "rounded-full" : "rounded-md")} style={{ background: z.fill, borderColor: z.stroke }} />{z.label}
        </button>))}</div>
      <p className="text-xs text-muted">Después puedes cambiar sus medidas, girarla o moverla.</p>
    </div>
  );
}

function ShapePicker({ onPick, hasOutline, inline }: { onPick: (s: StartShape, w: number, l: number) => void; hasOutline: boolean; inline?: boolean }) {
  const [shape, setShape] = useState<StartShape>("rect");
  const [w, setW] = useState("20"); const [l, setL] = useState("15");
  const opts: { k: StartShape; label: string; d: string }[] = [
    { k: "rect", label: "Rectángulo", d: "M6 6 H42 V30 H6 Z" }, { k: "l", label: "En forma de L", d: "M6 6 H42 V17 H24 V30 H6 Z" },
    { k: "u", label: "En forma de U", d: "M6 6 H17 V20 H31 V6 H42 V30 H6 Z" }, { k: "free", label: "Dibujar a mano", d: "M8 10 L30 5 L42 18 L34 31 L12 28 Z" },
  ];
  return (
    <div className="space-y-4">
      {inline && <div><h3 className="font-semibold">¿Cómo es tu lugar?</h3><p className="text-sm text-muted">Elige la forma más parecida y escribe sus medidas. Después puedes ajustar cada esquina.</p></div>}
      {hasOutline && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Se reemplaza el contorno actual. Las mesas y áreas se quedan donde están.</p>}
      <div className="grid grid-cols-2 gap-2">{opts.map((o) => (
        <button key={o.k} type="button" onClick={() => setShape(o.k)} className={cx("flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 text-sm font-semibold", shape === o.k ? "border-[#ff6a00] bg-[#fff4ec]" : "border-line")}>
          <svg viewBox="0 0 48 36" width="56" height="42" aria-hidden><path d={o.d} fill="#fbfaf6" stroke="#33333d" strokeWidth="2" strokeLinejoin="round" /></svg>{o.label}
        </button>))}</div>
      {shape !== "free" ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-muted">Ancho total (m)<input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value.replace(",", "."))} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-base text-ink" /></label>
          <label className="text-xs font-semibold text-muted">Largo total (m)<input inputMode="decimal" value={l} onChange={(e) => setL(e.target.value.replace(",", "."))} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-base text-ink" /></label>
        </div>
      ) : <p className="text-sm text-muted">Tocarás cada esquina del lugar en el plano, como unir puntos. Ideal para lugares irregulares.</p>}
      <Btn primary onClick={() => { const W = Number(w), L = Number(l); if (shape !== "free" && (!(W >= 3 && W <= 500) || !(L >= 3 && L <= 500))) return alert("Escribe medidas entre 3 y 500 metros."); onPick(shape, W, L); }}>
        {shape === "free" ? "Empezar a dibujar" : "Crear el lugar"}</Btn>
    </div>
  );
}

function ManyForm({ item, onAdd }: { item: Item; onAdd: (count: number, cols: number, gap: number) => void }) {
  const [count, setCount] = useState("5"); const [cols, setCols] = useState("4"); const [gap, setGap] = useState(isTable(item.kind) ? "1.2" : "0.5");
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Se agregan copias de «{itemName(item)}» en filas, a partir de su posición.{isTable(item.kind) && " Ya se deja el espacio de las sillas."}</p>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs font-semibold text-muted">Cuántas más<input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-base text-ink" /></label>
        <label className="text-xs font-semibold text-muted">Por fila<input inputMode="numeric" value={cols} onChange={(e) => setCols(e.target.value.replace(/\D/g, ""))} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-base text-ink" /></label>
        <label className="text-xs font-semibold text-muted">Pasillo (m)<input inputMode="decimal" value={gap} onChange={(e) => setGap(e.target.value.replace(",", "."))} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-base text-ink" /></label>
      </div>
      <Btn primary onClick={() => { const n = Math.min(200, Number(count)), c = Math.max(1, Math.min(40, Number(cols))), g = Math.max(0, Math.min(10, Number(gap))); if (!(n >= 1)) return; onAdd(n, c, Number.isFinite(g) ? g : 1); }}>Agregar</Btn>
    </div>
  );
}

function NumberField({ label, value, onCommit, step = 1, min, max }: { label: string; value: number; onCommit: (v: number) => void; step?: number; min?: number; max?: number }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commitV = (n: number) => { if (!Number.isFinite(n)) return setV(String(value)); const c = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, n)); setV(String(round2(c))); if (round2(c) !== round2(value)) onCommit(round2(c)); };
  return (
    <label className="block text-xs font-semibold text-muted">{label}
      <div className="mt-1 flex h-11 items-stretch overflow-hidden rounded-xl border border-line bg-card">
        <button type="button" onClick={() => commitV(Number(v) - step)} className="grid w-10 place-items-center text-ink hover:bg-ink/5" aria-label={`Menos ${label}`}><Minus className="size-4" /></button>
        <input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(",", "."))} onBlur={() => commitV(Number(v))} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className="min-w-0 flex-1 bg-transparent text-center text-base font-semibold text-ink outline-none" />
        <button type="button" onClick={() => commitV(Number(v) + step)} className="grid w-10 place-items-center text-ink hover:bg-ink/5" aria-label={`Más ${label}`}><Plus className="size-4" /></button>
      </div>
    </label>
  );
}
function TextField({ label, value, placeholder, onCommit }: { label: string; value: string; placeholder?: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label className="block text-xs font-semibold text-muted">{label}
      <input value={v} placeholder={placeholder} maxLength={40} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onCommit(v.trim()); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-base text-ink" />
    </label>
  );
}
const PanelTitle = ({ children }: { children: ReactNode }) => <h3 className="text-base font-semibold">{children}</h3>;
const Stat = ({ label, value }: { label: string; value: number }) => <div className="rounded-xl bg-paper px-3 py-2"><div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</div><div className="text-lg font-semibold tabular-nums">{value}</div></div>;
const Legend = ({ color, label }: { color: string; label: string }) => <span className="flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5"><span className="size-3 rounded-full border border-black/20" style={{ background: color }} />{label}</span>;
function Btn({ children, onClick, primary, danger, disabled }: { children: ReactNode; onClick: () => void; primary?: boolean; danger?: boolean; disabled?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} className={cx("inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:opacity-40 sm:w-auto",
    primary ? "bg-[#ff6a00] text-white hover:brightness-105" : danger ? "border border-red-200 text-red-700 hover:bg-red-50" : "border border-line hover:bg-ink/5")}>{children}</button>;
}
function BigBtn({ icon, title, sub, onClick }: { icon: ReactNode; title: string; sub: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex items-center gap-3 rounded-2xl border border-line p-3 text-left hover:border-ink/30"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-paper">{icon}</span><span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted">{sub}</span></span></button>;
}
function IconAct({ label, onClick, children, danger }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return <button type="button" onClick={onClick} className={cx("flex flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-semibold", danger ? "border-red-200 text-red-700 hover:bg-red-50" : "border-line hover:bg-ink/5")} aria-label={label}>{children}{label}</button>;
}
