import { useId } from "react";

/** Adornos originales de las páginas web (SVG dibujado en código, sin imágenes de terceros). */

/** Rama de pino con agujas. `flip` la refleja horizontalmente. */
export function PineBranch({ color, shade, width = 320, flip, className }: { color: string; shade: string; width?: number; flip?: boolean; className?: string }) {
  // Agujas densas en dos tonos a lo largo del tallo y de tres ramitas
  const stem = (t: number) => ({ x: 8 + t * 292, y: 18 + t * 64 + Math.sin(t * 3) * 8 });
  const dark: string[] = []; const light: string[] = [];
  const brush = (x: number, y: number, ang: number, len: number, k: number) => {
    const a1 = ang - 0.95, a2 = ang + 0.95;
    (k % 2 ? light : dark).push(`M${x.toFixed(1)} ${y.toFixed(1)} l${(Math.cos(a1) * len).toFixed(1)} ${(Math.sin(a1) * len).toFixed(1)}`,
      `M${x.toFixed(1)} ${y.toFixed(1)} l${(Math.cos(a2) * len).toFixed(1)} ${(Math.sin(a2) * len).toFixed(1)}`);
  };
  for (let i = 0; i < 70; i++) { const t = i / 69; const { x, y } = stem(t); brush(x, y, Math.PI + 0.22, 30 - t * 14, i); }
  for (const [t0, dir] of [[0.22, 1], [0.48, -1], [0.72, 1]] as const) {
    const { x: sx, y: sy } = stem(t0);
    for (let j = 0; j < 18; j++) { const u = j / 17; const x = sx + u * 62; const y = sy + dir * (8 + u * 30); brush(x, y, Math.PI + 0.22 - dir * 0.5, 18 - u * 8, j); }
  }
  return (
    <svg viewBox="0 0 320 130" width={width} height={(width * 130) / 320} aria-hidden className={className} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d={dark.join(" ")} fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      <path d={light.join(" ")} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" opacity=".7" style={{ filter: "brightness(1.35)" }} />
      <path d="M4 16 C 90 40, 170 62, 300 84" fill="none" stroke={shade} strokeWidth="3" strokeLinecap="round" opacity=".85" />
    </svg>
  );
}

/** Esfera navideña colgando de un hilo. */
export function Bauble({ color, cap, size = 46, string = 40, className, style }: { color: string; cap: string; size?: number; string?: number; className?: string; style?: React.CSSProperties }) {
  const id = useId().replace(/:/g, "");
  const r = size / 2;
  return (
    <svg width={size + 4} height={string + size + 8} viewBox={`0 0 ${size + 4} ${string + size + 8}`} aria-hidden className={className} style={style}>
      <defs>
        <radialGradient id={`b${id}`} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity=".55" />
          <stop offset="28%" stopColor={color} stopOpacity="1" />
          <stop offset="100%" stopColor={color} stopOpacity=".78" />
        </radialGradient>
      </defs>
      <line x1={r + 2} y1="0" x2={r + 2} y2={string} stroke={cap} strokeWidth="1.2" />
      <rect x={r - 4} y={string - 2} width="12" height="9" rx="2" fill={cap} />
      <circle cx={r + 2} cy={string + r + 5} r={r} fill={`url(#b${id})`} />
      <path d={`M${r * 0.45 + 2} ${string + r + 5} q ${r * 0.78} ${-r * 0.5} ${r * 1.1} 0`} fill="none" stroke="#ffffff" strokeOpacity=".35" strokeWidth="1.4" />
    </svg>
  );
}

/** Estrella de cinco puntas (con brillo). */
export function XStar({ color, size = 40, className }: { color: string; size?: number; className?: string }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2; const r = i % 2 ? 0.42 : 1;
    return `${50 + Math.cos(a) * r * 46},${50 + Math.sin(a) * r * 46}`;
  }).join(" ");
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden className={className}>
      <polygon points={pts} fill={color} />
      <polygon points={pts} fill="#ffffff" opacity=".18" transform="translate(50 50) scale(.55) translate(-50 -50)" />
    </svg>
  );
}

/** Copo de nieve de seis brazos. */
export function Snowflake({ color, size = 60, strokeWidth = 2, className, style }: { color: string; size?: number; strokeWidth?: number; className?: string; style?: React.CSSProperties }) {
  const arm = "M50 50 V8 M50 22 l-9 -9 M50 22 l9 -9 M50 36 l-7 -7 M50 36 l7 -7";
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden className={className} style={style}>
      <g fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        {[0, 60, 120, 180, 240, 300].map((r) => <path key={r} d={arm} transform={`rotate(${r} 50 50)`} />)}
        <circle cx="50" cy="50" r="4" />
      </g>
    </svg>
  );
}

/** Nieve que cae suavemente (se desactiva si el usuario pidió menos movimiento). */
export function Snowfall({ color = "#ffffff", count = 36, className }: { color?: string; count?: number; className?: string }) {
  const flakes = Array.from({ length: count }, (_, i) => {
    const r = (n: number) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
    return { left: r(1) * 100, size: 2 + r(2) * 4, dur: 9 + r(3) * 10, delay: -r(4) * 18, drift: (r(5) - 0.5) * 60, op: 0.35 + r(6) * 0.5 };
  });
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className ?? ""}`} aria-hidden>
      {flakes.map((f, i) => (
        <span key={i} className="e360-flake absolute -top-3 block rounded-full"
          style={{ left: `${f.left}%`, width: f.size, height: f.size, background: color, opacity: f.op,
            animation: `e360-snow ${f.dur}s linear ${f.delay}s infinite`, ["--drift" as string]: `${f.drift}px` }} />
      ))}
    </div>
  );
}

/** Divisor con un adorno al centro según la plantilla. */
export function SiteDivider({ layout, color, light }: { layout: "pine" | "frost" | "frame" | "bold"; color: string; light?: string }) {
  if (layout === "bold") return <span className="mx-auto block h-1.5 w-14 rounded-full" style={{ background: color }} aria-hidden />;
  const center = layout === "pine" ? <XStar color={color} size={18} /> : layout === "frost" ? <Snowflake color={color} size={22} strokeWidth={3} />
    : <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden><path d="M10 1 L19 10 L10 19 L1 10 Z" fill={color} /></svg>;
  return (
    <div className="mx-auto flex w-44 items-center gap-3" aria-hidden>
      <span className="h-px flex-1" style={{ background: light ?? color, opacity: 0.6 }} />{center}<span className="h-px flex-1" style={{ background: light ?? color, opacity: 0.6 }} />
    </div>
  );
}

/** Esquina con filigrana (plantilla Elegante). */
export function CornerFlourish({ color, size = 70, rotate = 0, className }: { color: string; size?: number; rotate?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className={className} style={{ transform: `rotate(${rotate}deg)` }}>
      <g fill="none" stroke={color} strokeWidth="1.2" strokeLinecap="round">
        <path d="M4 60 V26 C4 13 13 4 26 4 H60" />
        <path d="M11 52 V29 C11 19 19 11 29 11 H52" opacity=".55" />
        <path d="M4 26 C12 26 18 20 18 13 C18 8 13 6 10 9 C7 12 10 16 13 14" />
      </g>
      <circle cx="4" cy="60" r="2" fill={color} /><circle cx="60" cy="4" r="2" fill={color} />
    </svg>
  );
}

/** Íconos simples de redes (genéricos, sin logotipos de marca). */
export function SocialGlyph({ kind, className }: { kind: "instagram" | "facebook" | "tiktok"; className?: string }) {
  if (kind === "instagram") return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" /></svg>;
  if (kind === "facebook") return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V21M6 10.5h7.5" /></svg>;
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" /><path d="M14 3c.5 2.6 2.4 4.4 5 4.6" /></svg>;
}

export const SITE_KEYFRAMES = `
@keyframes e360-snow { 0% { transform: translate3d(0,-10px,0); } 100% { transform: translate3d(var(--drift, 0px), 105vh, 0); } }
@keyframes e360-sway { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
@keyframes e360-twinkle { 0%, 100% { opacity: .55; transform: scale(.92); } 50% { opacity: 1; transform: scale(1.06); } }
@keyframes e360-sheet { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .e360-flake, .e360-sway, .e360-twinkle { animation: none !important; } .e360-flake { display: none; } }
`;
