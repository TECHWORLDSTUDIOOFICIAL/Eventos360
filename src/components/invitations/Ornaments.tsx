import { useId } from "react";

/** Adornos originales de las invitaciones (SVG). Toman los colores de la paleta elegida. */

export function Flourish({ color, width = 220 }: { color: string; width?: number }) {
  return (
    <svg viewBox="0 0 240 28" width={width} height={(width * 28) / 240} aria-hidden className="mx-auto block">
      <g fill="none" stroke={color} strokeWidth="1.1" strokeLinecap="round">
        <path d="M6 14 H78" opacity=".55" />
        <path d="M162 14 H234" opacity=".55" />
        <path d="M78 14 C88 3 100 2 106 9 C110 14 104 20 99 16 C96 13 99 9 103 11" />
        <path d="M162 14 C152 3 140 2 134 9 C130 14 136 20 141 16 C144 13 141 9 137 11" />
        <path d="M78 14 C88 25 100 26 106 19" opacity=".6" />
        <path d="M162 14 C152 25 140 26 134 19" opacity=".6" />
      </g>
      <path d="M120 6 L127 14 L120 22 L113 14 Z" fill={color} />
      <circle cx="108" cy="14" r="1.6" fill={color} /><circle cx="132" cy="14" r="1.6" fill={color} />
    </svg>
  );
}

/** Esquina de marco con filigrana (se rota para las cuatro esquinas). */
export function FrameCorner({ color, size = 64, rotate = 0, className }: { color: string; size?: number; rotate?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className={className} style={{ transform: `rotate(${rotate}deg)` }}>
      <g fill="none" stroke={color} strokeWidth="1.2" strokeLinecap="round">
        <path d="M4 60 V26 C4 13 13 4 26 4 H60" />
        <path d="M11 52 V29 C11 19 19 11 29 11 H52" opacity=".55" />
        <path d="M4 26 C12 26 18 20 18 13 C18 8 13 6 10 9 C7 12 10 16 13 14" />
        <path d="M26 4 C26 12 20 18 13 18" opacity=".7" />
      </g>
      <circle cx="4" cy="60" r="2" fill={color} /><circle cx="60" cy="4" r="2" fill={color} />
    </svg>
  );
}

/** Ramo en acuarela: pétalos y hojas con bordes orgánicos (filtro de turbulencia). */
export function WatercolorBouquet({ flower, flower2, leaf, size = 230, flip, className, seed = 3 }: {
  flower: string; flower2: string; leaf: string; size?: number; flip?: boolean; className?: string; seed?: number;
}) {
  const id = useId().replace(/:/g, "");
  const petals = (cx: number, cy: number, r: number, color: string, n = 6, rot = 0) =>
    Array.from({ length: n }, (_, i) => {
      const a = (360 / n) * i + rot;
      return <ellipse key={`${cx}-${i}`} cx={cx} cy={cy - r * 0.55} rx={r * 0.48} ry={r * 0.62} fill={color} opacity=".55" transform={`rotate(${a} ${cx} ${cy})`} />;
    });
  const leafPath = (x: number, y: number, len: number, angle: number, o = .75) =>
    <path key={`l${x}-${y}-${angle}`} d={`M0 0 C${len * .25} ${-len * .22} ${len * .75} ${-len * .22} ${len} 0 C${len * .75} ${len * .22} ${len * .25} ${len * .22} 0 0Z`}
      fill={leaf} opacity={o} transform={`translate(${x} ${y}) rotate(${angle})`} />;
  return (
    <svg viewBox="0 0 240 240" width={size} height={size} aria-hidden className={className} style={flip ? { transform: "rotate(180deg)" } : undefined}>
      <defs>
        <filter id={`wc${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed={seed} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="7" />
          <feGaussianBlur stdDeviation="0.7" />
        </filter>
      </defs>
      <g filter={`url(#wc${id})`}>
        {leafPath(20, 150, 80, -55)}{leafPath(40, 110, 70, -20)}{leafPath(95, 30, 75, 20, .65)}{leafPath(130, 40, 65, 55)}
        {leafPath(10, 95, 60, -80, .6)}{leafPath(150, 95, 55, 10, .55)}{leafPath(70, 170, 60, -110, .5)}
        {petals(70, 70, 46, flower, 6, 10)}<circle cx="70" cy="70" r="12" fill={flower} opacity=".85" />
        {petals(125, 115, 34, flower2, 5, 30)}<circle cx="125" cy="115" r="8" fill={flower} opacity=".7" />
        {petals(40, 140, 26, flower2, 5, 0)}<circle cx="40" cy="140" r="6" fill={flower} opacity=".7" />
        {petals(150, 50, 18, flower, 5, 15)}
        <circle cx="105" cy="165" r="5" fill={flower} opacity=".6" /><circle cx="118" cy="175" r="4" fill={flower2} opacity=".7" /><circle cx="170" cy="80" r="4" fill={flower2} opacity=".7" />
      </g>
    </svg>
  );
}

/** Corona de hojas y flores (rodea la foto o las iniciales). */
export function Wreath({ leaf, flower, flower2, size = 230, children }: { leaf: string; flower: string; flower2: string; size?: number; children?: React.ReactNode }) {
  const id = useId().replace(/:/g, "");
  const n = 30; const R = 92; const c = 120;
  const leaves = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2; const x = c + Math.cos(a) * R; const y = c + Math.sin(a) * R; const deg = (a * 180) / Math.PI + 90 + (i % 2 ? 28 : -28);
    return <path key={i} d="M0 0 C5 -5 15 -5 20 0 C15 5 5 5 0 0Z" fill={leaf} opacity={i % 3 ? .75 : .55} transform={`translate(${x} ${y}) rotate(${deg}) scale(${i % 2 ? 1.05 : .85})`} />;
  });
  const bloom = (deg: number, r: number, color: string) => {
    const a = (deg * Math.PI) / 180; const x = c + Math.cos(a) * R; const y = c + Math.sin(a) * R;
    return <g key={deg}>{Array.from({ length: 6 }, (_, i) => <ellipse key={i} cx={x} cy={y - r * .55} rx={r * .5} ry={r * .62} fill={color} opacity=".6" transform={`rotate(${i * 60} ${x} ${y})`} />)}<circle cx={x} cy={y} r={r * .28} fill={flower} /></g>;
  };
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox="0 0 240 240" width={size} height={size} aria-hidden className="absolute inset-0">
        <defs><filter id={`wr${id}`}><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="5" /><feDisplacementMap in="SourceGraphic" scale="3" /></filter></defs>
        <circle cx={c} cy={c} r={R} fill="none" stroke={leaf} strokeWidth="1" opacity=".5" />
        <g filter={`url(#wr${id})`}>{leaves}{bloom(-62, 20, flower2)}{bloom(-38, 13, flower)}{bloom(128, 22, flower2)}{bloom(152, 13, flower)}{bloom(100, 10, flower)}</g>
      </svg>
      <div className="absolute inset-[22%] grid place-items-center overflow-hidden rounded-full">{children}</div>
    </div>
  );
}

/** Línea fina con un punto al centro (plantillas modernas). */
export function ThinRule({ color, width = 120 }: { color: string; width?: number }) {
  return (
    <div className="mx-auto flex items-center justify-center gap-3" style={{ width }} aria-hidden>
      <span className="h-px flex-1" style={{ background: color }} /><span className="size-1.5 rounded-full" style={{ background: color }} /><span className="h-px flex-1" style={{ background: color }} />
    </div>
  );
}
