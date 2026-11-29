import { useEffect, useState, type CSSProperties } from "react";

/**
 * Animación de entrada con el logotipo oficial.
 * Usa las piezas reales del logotipo (recortadas del original, sin redibujar):
 * las letras suben, el pin cae con rebote, "360" entra deslizándose, los arcos
 * se trazan, las chispas estallan y aparece el lema. Se muestra una vez por visita.
 */
type Piece = { x: number; y: number; w: number; h: number };
const PIECES: Record<string, Piece> = {
  E: { x: 0.376, y: 30.816, w: 13.226, h: 50.408 }, v: { x: 11.452, y: 44.082, w: 11.774, h: 37.143 }, e: { x: 21.559, y: 44.082, w: 10.215, h: 38.367 },
  n: { x: 31.344, y: 44.082, w: 10.215, h: 37.347 }, t: { x: 40.538, y: 35.714, w: 7.473, h: 46.735 }, pin: { x: 46.72, y: 35.102, w: 10.538, h: 49.184 },
  s: { x: 56.344, y: 43.265, w: 8.925, h: 39.184 }, n360: { x: 65, y: 34.49, w: 28.602, h: 47.959 },
  arc_navy: { x: 60.699, y: 13.265, w: 35.054, h: 28.163 }, arc_orange: { x: 65, y: 22.857, w: 28.71, h: 15.51 },
  spark1: { x: 91.667, y: 1.429, w: 3.548, h: 16.327 }, spark2: { x: 93.226, y: 4.082, w: 5.484, h: 17.551 }, spark3: { x: 94.355, y: 15.51, w: 5.269, h: 10.612 },
  line_l: { x: 2.043, y: 91.02, w: 10.699, h: 5.306 }, tagline: { x: 13.925, y: 84.898, w: 66.129, h: 13.878 }, line_r: { x: 81.344, y: 90.612, w: 10.914, h: 6.531 },
};
// [pieza, animación, retraso ms, duración ms]
const TIMELINE: [string, string, number, number][] = [
  ["E", "e360-rise", 0, 700], ["v", "e360-rise", 80, 700], ["e", "e360-rise", 160, 700], ["n", "e360-rise", 240, 700], ["t", "e360-rise", 320, 700],
  ["pin", "e360-drop", 480, 950], ["s", "e360-rise", 620, 700], ["n360", "e360-slide", 760, 800],
  ["arc_navy", "e360-draw", 1250, 800], ["arc_orange", "e360-draw", 1420, 700],
  ["spark1", "e360-pop", 1900, 520], ["spark2", "e360-pop", 1990, 520], ["spark3", "e360-pop", 2080, 520],
  ["line_l", "e360-line-l", 2150, 650], ["tagline", "e360-reveal", 2200, 750], ["line_r", "e360-line-r", 2150, 650],
];
const TOTAL = 3350;
const KEY = "e360:intro";
const src = (k: string) => `${import.meta.env.BASE_URL}brand/intro/${k}.webp`;

export function shouldShowIntro() {
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    return sessionStorage.getItem(KEY) !== "1";
  } catch { return false; }
}

export default function BrandIntro({ onDone }: { onDone: () => void }) {
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    try { sessionStorage.setItem(KEY, "1"); } catch { /* sin almacenamiento */ }
    document.body.style.overflow = "hidden";
    // Espera a que carguen todas las piezas (máximo 1.5 s) para que nada aparezca a medias.
    let alive = true;
    const loads = Object.keys(PIECES).map((k) => new Promise<void>((res) => { const i = new Image(); i.onload = i.onerror = () => res(); i.src = src(k); }));
    const t = setTimeout(() => alive && setReady(true), 1500);
    void Promise.all(loads).then(() => { if (alive) { clearTimeout(t); setReady(true); } });
    return () => { alive = false; clearTimeout(t); document.body.style.overflow = ""; };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const a = setTimeout(() => setLeaving(true), TOTAL);
    const b = setTimeout(onDone, TOTAL + 650);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [ready, onDone]);
  function skip() { setLeaving(true); setTimeout(onDone, 350); }

  return (
    <div className={`e360-intro ${leaving ? "e360-intro-out" : ""}`} role="presentation" onClick={skip}>
      <div className="e360-glow" aria-hidden />
      <div className="e360-stage" style={{ aspectRatio: "3.79592", ["--e360-logo" as string]: `url(${import.meta.env.BASE_URL}brand/logo.webp)` }} aria-label="Eventos360 · Gestión integral de eventos" role="img">
        {ready && Object.entries(PIECES).map(([k, p]) => {
          const step = TIMELINE.find(([key]) => key === k)!;
          const style: CSSProperties = {
            left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%`,
            animation: `${step[1]} ${step[3]}ms cubic-bezier(.2,.8,.2,1) ${step[2]}ms both`,
          };
          return <img key={k} src={src(k)} alt="" className={`e360-piece e360-${k}`} style={style} draggable={false} />;
        })}
        {ready && <span className="e360-ripple" aria-hidden />}
        {ready && <span className="e360-shine" aria-hidden />}
      </div>
      <button type="button" onClick={(e) => { e.stopPropagation(); skip(); }} className="e360-skip">Saltar</button>
    </div>
  );
}
