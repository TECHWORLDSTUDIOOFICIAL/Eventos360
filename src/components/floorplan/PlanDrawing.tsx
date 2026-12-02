import type { ReactNode } from "react";
import {
  catalog, chairSpots, dist, isTable, itemName, rotatePt, zoneInfo, type FloorPlan, type Item, type Pt, type Zone,
} from "@/lib/floorPlan";

export interface Occupancy { used: number; cap: number }
export type Selection = { type: "item" | "zone" | "vertex" | "edge"; id: string; index?: number } | null;

/**
 * Dibujo del plano en SVG (unidades = metros). Lo usan el editor, la vista previa y la impresión.
 * `px` = píxeles por metro en pantalla (para que los textos y líneas tengan un tamaño legible).
 */
export function PlanDrawing({ plan, px, mode = "view", selection, occupancy, highlight, warnings, draft }: {
  plan: FloorPlan; px: number; mode?: "view" | "place" | "setup" | "guests";
  selection?: Selection; occupancy?: Map<string, Occupancy>; highlight?: string | null; warnings?: Set<string>; draft?: Pt[];
}) {
  const u = 1 / Math.max(px, 0.5);                     // 1 píxel en metros
  const fs = (n: number) => n * u;                     // tamaño de texto en píxeles → metros
  const has = plan.outline.length >= 3;
  const poly = plan.outline.map((p) => `${p.x},${p.y}`).join(" ");
  const fixed = plan.items.filter((i) => catalog(i.kind).group === "fijo");
  const others = plan.items.filter((i) => catalog(i.kind).group !== "fijo");
  const sel = (t: string, id: string) => selection?.type === t && selection.id === id;

  return (
    <g>
      <defs>
        <pattern id="e360-grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#000" strokeOpacity=".06" strokeWidth={u} />
        </pattern>
        {has && <clipPath id="e360-floor"><polygon points={poly} /></clipPath>}
      </defs>

      {/* piso */}
      {has && <>
        <polygon points={poly} fill="#fbfaf6" />
        {px > 9 && <rect x={-500} y={-500} width={1000} height={1000} fill="url(#e360-grid)" clipPath="url(#e360-floor)" pointerEvents="none" />}
        <polygon points={poly} fill="none" stroke="#33333d" strokeWidth={Math.max(0.12, 3 * u)} strokeLinejoin="round" pointerEvents="none" />
      </>}

      {/* áreas */}
      {plan.zones.map((z) => <ZoneShape key={z.id} z={z} u={u} fs={fs} selected={sel("zone", z.id)} interactive={mode === "place"} />)}

      {/* elementos fijos y montaje */}
      {fixed.map((it) => <ItemShape key={it.id} it={it} u={u} fs={fs} selected={sel("item", it.id)} hit={mode === "place"} handles={mode === "place"} warn={warnings?.has(it.id)} />)}
      {others.map((it) => (
        <ItemShape key={it.id} it={it} u={u} fs={fs} selected={sel("item", it.id)} hit={mode === "setup" || (mode === "guests" && isTable(it.kind))} handles={mode === "setup"}
          warn={warnings?.has(it.id)} occ={mode === "guests" || mode === "view" ? occupancy?.get(it.id) : undefined} highlight={highlight === it.id} dim={mode === "guests" && !isTable(it.kind)} />
      ))}

      {/* medidas y esquinas (paso 1) */}
      {mode === "place" && has && plan.outline.map((p, i) => {
        const q = plan.outline[(i + 1) % plan.outline.length]!;
        const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        const len = dist(p, q);
        const label = `${len.toFixed(len < 10 ? 2 : 1).replace(/\.?0+$/, "")} m`;
        const w = fs(9) * label.length * 0.62 + fs(10);
        const on = sel("edge", String(i));
        return (
          <g key={`e${i}`}>
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="transparent" strokeWidth={fs(22)} data-hit="edge" data-id={i} style={{ cursor: "pointer" }} />
            {on && <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#ff6a00" strokeWidth={fs(4)} pointerEvents="none" />}
            <g data-hit="edge" data-id={i} style={{ cursor: "pointer" }}>
              <rect x={m.x - w / 2} y={m.y - fs(11)} width={w} height={fs(22)} rx={fs(11)} fill={on ? "#ff6a00" : "#ffffff"} stroke={on ? "#ff6a00" : "#33333d"} strokeWidth={fs(1)} />
              <text x={m.x} y={m.y} fontSize={fs(12)} fontWeight={600} textAnchor="middle" dominantBaseline="central" fill={on ? "#fff" : "#1f1f28"} style={{ userSelect: "none" }}>{label}</text>
            </g>
          </g>
        );
      })}
      {mode === "place" && has && plan.outline.map((p, i) => (
        <circle key={`v${i}`} cx={p.x} cy={p.y} r={fs(sel("vertex", String(i)) ? 11 : 9)} fill={sel("vertex", String(i)) ? "#ff6a00" : "#ffffff"} stroke="#ff6a00" strokeWidth={fs(3)}
          data-hit="vertex" data-id={i} style={{ cursor: "grab" }} />
      ))}

      {/* dibujo a mano en curso */}
      {draft && draft.length > 0 && <>
        <polyline points={draft.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#ff6a00" strokeWidth={fs(3)} strokeDasharray={`${fs(8)} ${fs(5)}`} />
        {draft.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={fs(i === 0 ? 11 : 7)} fill={i === 0 ? "#ff6a00" : "#fff"} stroke="#ff6a00" strokeWidth={fs(3)} data-hit={i === 0 ? "close" : undefined} />)}
      </>}
    </g>
  );
}

function ZoneShape({ z, u, fs, selected, interactive }: { z: Zone; u: number; fs: (n: number) => number; selected: boolean; interactive: boolean }) {
  const info = zoneInfo(z.type);
  const label = z.label.trim() || info.label;
  return (
    <g transform={`translate(${z.x} ${z.y}) rotate(${z.rot})`} data-hit={interactive ? "zone" : undefined} data-id={z.id} style={interactive ? { cursor: "move" } : undefined}>
      {z.shape === "ellipse"
        ? <ellipse rx={z.w / 2} ry={z.h / 2} fill={info.fill} stroke={selected ? "#ff6a00" : info.stroke} strokeWidth={selected ? 4 * u : 2 * u} />
        : <rect x={-z.w / 2} y={-z.h / 2} width={z.w} height={z.h} rx={Math.min(z.w, z.h) * 0.06} fill={info.fill} stroke={selected ? "#ff6a00" : info.stroke} strokeWidth={selected ? 4 * u : 2 * u} />}
      {z.type === "pool" && [-0.2, 0.15].map((k) => <path key={k} d={`M ${-z.w * 0.3} ${z.h * k} q ${z.w * 0.075} ${-z.h * 0.06} ${z.w * 0.15} 0 t ${z.w * 0.15} 0 t ${z.w * 0.15} 0 t ${z.w * 0.15} 0`} fill="none" stroke={info.stroke} strokeOpacity=".45" strokeWidth={2 * u} />)}
      <text fontSize={Math.min(fs(12), z.h * 0.3, z.w * 0.16)} textAnchor="middle" dominantBaseline="central" fill={info.stroke} fontWeight={700} transform={`rotate(${-z.rot})`} style={{ userSelect: "none" }} pointerEvents="none">{label}</text>
      {selected && <Handles w={z.w} h={z.h} u={u} fs={fs} />}
    </g>
  );
}

function Handles({ w, h, u, fs, resizable = true }: { w: number; h: number; u: number; fs: (n: number) => number; resizable?: boolean }) {
  return <>
    <rect x={-w / 2 - 4 * u} y={-h / 2 - 4 * u} width={w + 8 * u} height={h + 8 * u} fill="none" stroke="#ff6a00" strokeWidth={2 * u} strokeDasharray={`${6 * u} ${4 * u}`} pointerEvents="none" />
    <line x1={0} y1={-h / 2 - 4 * u} x2={0} y2={-h / 2 - fs(30)} stroke="#ff6a00" strokeWidth={2 * u} pointerEvents="none" />
    <circle cx={0} cy={-h / 2 - fs(30)} r={fs(11)} fill="#ff6a00" data-hit="rotate" style={{ cursor: "grab" }} />
    <path d={`M ${-fs(4)} ${-h / 2 - fs(30)} a ${fs(4)} ${fs(4)} 0 1 1 ${fs(4)} ${fs(4)}`} fill="none" stroke="#fff" strokeWidth={fs(1.6)} pointerEvents="none" />
    {resizable && <rect x={w / 2 - fs(1)} y={h / 2 - fs(1)} width={fs(18)} height={fs(18)} rx={fs(4)} fill="#fff" stroke="#ff6a00" strokeWidth={fs(3)} data-hit="resize" style={{ cursor: "nwse-resize" }} />}
  </>;
}

const OCC_COLOR = (o?: Occupancy) => !o ? undefined : o.used > o.cap ? "#fde2e2" : o.used === 0 ? "#ffffff" : o.used >= o.cap ? "#d9f4e4" : "#fff3d6";

function ItemShape({ it, u, fs, selected, hit, handles, warn, occ, highlight, dim }: {
  it: Item; u: number; fs: (n: number) => number; selected: boolean; hit: boolean; handles?: boolean; warn?: boolean; occ?: Occupancy; highlight?: boolean; dim?: boolean;
}) {
  const c = catalog(it.kind);
  const stroke = warn ? "#d23b3b" : selected ? "#ff6a00" : "#4a4a55";
  const sw = (selected || warn ? 3 : 1.6) * u;
  const fill = OCC_COLOR(occ) ?? c.color;
  let body: ReactNode;
  const name = itemName(it);
  const textIn = (t: string, max: number) => (
    <text fontSize={Math.max(0.12, Math.min(fs(12), max))} textAnchor="middle" dominantBaseline="central" fill="#2a2a33" fontWeight={600} transform={`rotate(${-it.rot})`} style={{ userSelect: "none" }} pointerEvents="none">{t}</text>
  );

  if (isTable(it.kind)) {
    const chairs = chairSpots(it);
    const chair = (p: Pt, i: number) => <circle key={i} cx={p.x} cy={p.y} r={0.21} fill={occ && i < occ.used ? "#6b7cff" : "#ffffff"} stroke="#6a6a75" strokeWidth={1.2 * u} />;
    body = <>
      {chairs.map(chair)}
      {it.kind === "round" ? <circle r={it.w / 2} fill={fill} stroke={stroke} strokeWidth={sw} /> : <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} rx={0.06} fill={fill} stroke={stroke} strokeWidth={sw} />}
      {textIn(it.number != null && !it.label ? String(it.number) : name, Math.min(it.w, it.h) * (it.label ? 0.32 : 0.5))}
      {occ && <text y={Math.min(it.w, it.h) * 0.3 + fs(4)} fontSize={Math.max(0.1, Math.min(fs(10), Math.min(it.w, it.h) * 0.22))} textAnchor="middle" dominantBaseline="central" fill={occ.used > occ.cap ? "#b42318" : "#555"} transform={`rotate(${-it.rot})`} pointerEvents="none">{occ.used}/{occ.cap}</text>}
    </>;
  } else if (it.kind === "chairs") {
    const rows = Math.max(1, it.rows ?? 1), cols = Math.max(1, it.cols ?? 1);
    const cw = it.w / cols, rh = it.h / rows;
    body = <>
      <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} fill="transparent" stroke={selected ? stroke : "none"} strokeWidth={sw} />
      {Array.from({ length: rows * cols }, (_, k) => { const r = Math.floor(k / cols), q = k % cols;
        return <rect key={k} x={-it.w / 2 + q * cw + cw * 0.12} y={-it.h / 2 + r * rh + rh * 0.25} width={cw * 0.76} height={Math.min(0.45, rh * 0.5)} rx={0.06} fill="#fff" stroke="#6a6a75" strokeWidth={1.2 * u} />; })}
    </>;
  } else if (it.kind === "cocktail" || it.kind === "plant" || it.kind === "tree") {
    body = <>
      <circle r={it.w / 2} fill={c.color} stroke={stroke} strokeWidth={sw} />
      {it.kind !== "cocktail" && [0, 72, 144, 216, 288].map((a) => { const p = rotatePt({ x: it.w * 0.22, y: 0 }, a); return <circle key={a} cx={p.x} cy={p.y} r={it.w * 0.16} fill="#7dbb72" opacity=".6" />; })}
    </>;
  } else if (it.kind === "door") {
    body = <>
      <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} fill={c.color} stroke={stroke} strokeWidth={sw} />
      <path d={`M ${-it.w / 2} ${it.h / 2} A ${it.w} ${it.w} 0 0 0 ${it.w / 2} ${it.h / 2 + it.w}`} fill="none" stroke="#b08a5a" strokeWidth={1.4 * u} strokeDasharray={`${4 * u} ${3 * u}`} transform={`translate(0 0)`} />
    </>;
  } else if (it.kind === "stairs") {
    const steps = Math.max(3, Math.round(it.h / 0.3));
    body = <>
      <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} fill={c.color} stroke={stroke} strokeWidth={sw} />
      {Array.from({ length: steps - 1 }, (_, k) => <line key={k} x1={-it.w / 2} x2={it.w / 2} y1={-it.h / 2 + (it.h / steps) * (k + 1)} y2={-it.h / 2 + (it.h / steps) * (k + 1)} stroke="#8a8a96" strokeWidth={1 * u} />)}
    </>;
  } else {
    const dark = it.kind === "wall" || it.kind === "column" || it.kind === "entrance" || it.kind === "exit";
    body = <>
      <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} rx={dark ? 0 : Math.min(it.w, it.h) * 0.08} fill={c.color} stroke={stroke} strokeWidth={sw} />
      {(it.kind === "dance") && <rect x={-it.w / 2 + 0.15} y={-it.h / 2 + 0.15} width={Math.max(0, it.w - 0.3)} height={Math.max(0, it.h - 0.3)} fill="none" stroke="#8b5cf6" strokeOpacity=".35" strokeWidth={1 * u} strokeDasharray={`${0.3} ${0.3}`} />}
      {it.kind !== "wall" && it.kind !== "column" && (
        it.kind === "entrance" || it.kind === "exit"
          ? <text fontSize={Math.max(0.12, Math.min(fs(10), it.w * 0.14))} textAnchor="middle" dominantBaseline="central" fill="#fff" fontWeight={800} transform={`rotate(${-it.rot})`} pointerEvents="none" style={{ userSelect: "none" }}>{it.kind === "entrance" ? "ENTRADA" : "SALIDA"}</text>
          : textIn(name, Math.min(it.h * 0.42, it.w * 0.16)))}
    </>;
  }

  return (
    <g transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`} data-hit={hit ? "item" : undefined} data-id={it.id} style={{ cursor: hit ? "move" : undefined, opacity: dim ? 0.55 : 1 }}>
      {highlight && <circle r={Math.max(it.w, it.h) / 2 + 1} fill="#ff6a00" opacity=".25"><animate attributeName="opacity" values=".1;.35;.1" dur="1.4s" repeatCount="indefinite" /></circle>}
      {body}
      {selected && hit && handles && <Handles w={it.w} h={it.h} u={u} fs={fs} resizable={!isTable(it.kind) && it.kind !== "chair" && it.kind !== "cocktail"} />}
    </g>
  );
}

/** Rectángulo (en metros) que abarca todo el plano. */
export function planBounds(plan: FloorPlan) {
  const pts: Pt[] = [...plan.outline];
  for (const z of plan.zones) pts.push({ x: z.x - z.w / 2, y: z.y - z.h / 2 }, { x: z.x + z.w / 2, y: z.y + z.h / 2 });
  for (const i of plan.items) { const r = Math.max(i.w, i.h) / 2 + (isTable(i.kind) ? 0.6 : 0); pts.push({ x: i.x - r, y: i.y - r }, { x: i.x + r, y: i.y + r }); }
  if (!pts.length) return { x: 0, y: 0, w: 20, h: 15 };
  const minX = Math.min(...pts.map((p) => p.x)), minY = Math.min(...pts.map((p) => p.y));
  const maxX = Math.max(...pts.map((p) => p.x)), maxY = Math.max(...pts.map((p) => p.y));
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
}

/** Vista de solo lectura que se ajusta a su contenedor. */
export function PlanView({ plan, width, height, occupancy, highlight }: { plan: FloorPlan; width: number; height: number; occupancy?: Map<string, Occupancy>; highlight?: string | null }) {
  const b = planBounds(plan); const m = 1.2;
  const vw = b.w + m * 2, vh = b.h + m * 2;
  const px = Math.min(width / vw, height / vh);
  return (
    <svg viewBox={`${b.x - m} ${b.y - m} ${vw} ${vh}`} width={width} height={height} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plano del lugar" style={{ display: "block" }}>
      <PlanDrawing plan={plan} px={px} mode="view" occupancy={occupancy} highlight={highlight} />
    </svg>
  );
}
