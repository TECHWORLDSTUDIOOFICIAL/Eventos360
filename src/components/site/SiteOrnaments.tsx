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

// ------------------------------------------------------------------ otras temporadas y estilos
const rnd = (i: number, n: number) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };

/** Confeti de colores (fiestas y cumpleaños). */
export function Confetti({ colors, count = 46, className }: { colors: string[]; count?: number; className?: string }) {
  return (
    <svg className={`pointer-events-none absolute inset-0 size-full ${className ?? ""}`} aria-hidden preserveAspectRatio="none" viewBox="0 0 1000 600">
      {Array.from({ length: count }, (_, i) => {
        const x = rnd(i, 1) * 1000, y = rnd(i, 2) * 600, c = colors[i % colors.length], r = rnd(i, 3) * 360, k = i % 4;
        return <g key={i} transform={`translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${r.toFixed(0)})`} opacity={0.55 + rnd(i, 4) * 0.4}>
          {k === 0 ? <rect x="-7" y="-3" width="14" height="6" rx="1.5" fill={c} /> : k === 1 ? <circle r="4.5" fill={c} />
            : k === 2 ? <path d="M-10 0 q5 -8 10 0 t10 0" fill="none" stroke={c} strokeWidth="3" strokeLinecap="round" /> : <path d="M0 -6 L6 5 L-6 5 Z" fill={c} />}
        </g>;
      })}
    </svg>
  );
}

/** Fuegos artificiales (Año Nuevo). */
export function Firework({ color, size = 160, className, style }: { color: string; size?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="-100 -100 200 200" width={size} height={size} aria-hidden className={className} style={style}>
      <g stroke={color} strokeLinecap="round">
        {Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * Math.PI * 2; const r1 = 22 + (i % 2) * 8, r2 = 70 + (i % 3) * 12;
          return <line key={i} x1={Math.cos(a) * r1} y1={Math.sin(a) * r1} x2={Math.cos(a) * r2} y2={Math.sin(a) * r2} strokeWidth={i % 2 ? 1.4 : 2.2} opacity={i % 2 ? .6 : .95} />; })}
      </g>
      {Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * Math.PI * 2 + .17; const r = 84 + (i % 3) * 8; return <circle key={i} cx={Math.cos(a) * r} cy={Math.sin(a) * r} r={i % 3 ? 2 : 3} fill={color} />; })}
    </svg>
  );
}

/** Destello de cuatro puntas. */
export function Sparkle({ color, size = 22, className, style }: { color: string; size?: number; className?: string; style?: React.CSSProperties }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className={className} style={style}><path d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0Z" fill={color} /></svg>;
}

/** Corazón (relleno o contorno). */
export function Heart({ color, size = 28, outline, className, style }: { color: string; size?: number; outline?: boolean; className?: string; style?: React.CSSProperties }) {
  const d = "M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.3 1.8-2.1 3.3-3.3 5.4-3.3 3.6 0 5.7 3.8 4.2 7.2C19.5 16.4 12 21 12 21z";
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className={className} style={style}><path d={d} fill={outline ? "none" : color} stroke={color} strokeWidth={outline ? 1.4 : 0} strokeLinejoin="round" /></svg>;
}

/** Birrete de graduación. */
export function GradCap({ color, tassel, size = 64, className, style }: { color: string; tassel: string; size?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 100 80" width={size} height={(size * 80) / 100} aria-hidden className={className} style={style}>
      <path d="M50 8 L96 28 L50 48 L4 28 Z" fill={color} />
      <path d="M24 38 V56 C24 64 76 64 76 56 V38 L50 50 Z" fill={color} opacity=".88" />
      <path d="M50 28 L84 40 V62" fill="none" stroke={tassel} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M80 62 h8 l-2 12 h-4 Z" fill={tassel} />
      <circle cx="50" cy="28" r="3" fill={tassel} />
    </svg>
  );
}

/** Flor pequeña de cinco pétalos (divisores y adornos florales). */
export function Blossom({ color, center, size = 22, className }: { color: string; center: string; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden className={className}>
      {[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cx="20" cy="10" rx="7" ry="10" fill={color} opacity=".85" transform={`rotate(${r} 20 20)`} />)}
      <circle cx="20" cy="20" r="5" fill={center} />
    </svg>
  );
}

/** Franjas para fiestas patrias (sin escudos ni símbolos oficiales). */
export function Stripes({ a, b, className }: { a: string; b: string; className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-x-0 ${className ?? ""}`} aria-hidden>
      <div className="h-3" style={{ background: a }} /><div className="h-3" style={{ background: b }} /><div className="h-3" style={{ background: a }} />
    </div>
  );
}

export const SITE_KEYFRAMES_2 = `
@keyframes e360-float { 0% { transform: translateY(0) rotate(-6deg); opacity: 0; } 15% { opacity: .9; } 100% { transform: translateY(-260px) rotate(8deg); opacity: 0; } }
@keyframes e360-pop { 0%, 100% { transform: scale(.85); opacity: .35; } 50% { transform: scale(1.05); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .e360-float, .e360-pop { animation: none !important; } }
`;
