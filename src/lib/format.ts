// Formatos regionales. Por defecto Nicaragua (es-NI, America/Managua); cada workspace puede cambiarlo.
export const DEFAULT_LOCALE = "es-NI";
export const DEFAULT_TIMEZONE = "America/Managua";

export function formatMoney(amount: number | string | null | undefined, currency = "NIO", locale = DEFAULT_LOCALE): string {
  const n = typeof amount === "string" ? Number(amount) : amount ?? 0;
  try {
    const out = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).format(n);
    // En Nicaragua "$" a secas es ambiguo junto a "C$": los dólares se muestran como "US$".
    return currency === "USD" ? out.replace(/(^|[^A-Z])\$/, "$1US$") : out;
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

export function formatDate(
  value: string | Date | null | undefined,
  opts: { locale?: string; timeZone?: string; withTime?: boolean } = {},
): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(opts.locale ?? DEFAULT_LOCALE, {
    timeZone: opts.timeZone ?? DEFAULT_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(opts.withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(d);
}

/** Días enteros desde ahora hasta la fecha (negativo si ya pasó). */
export function daysUntil(value: string | Date | null | undefined, now: Date = new Date()): number | null {
  if (!value) return null;
  const d = typeof value === "string" ? new Date(value) : value;
  return Math.ceil((d.getTime() - now.getTime()) / 86_400_000);
}

/** Singular o plural según la cantidad: plural(1, "tarea", "tareas") → "1 tarea". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "hace 5 min", "hace 3 h", "ayer", "hace 12 días"… (para la última conexión). */
export function timeAgo(value: string | Date | null | undefined, now: Date = new Date()): string {
  if (!value) return "Nunca";
  const d = typeof value === "string" ? new Date(value) : value;
  const s = Math.max(0, Math.round((now.getTime() - d.getTime()) / 1000));
  if (s < 90) return "Ahora";
  const m = Math.round(s / 60); if (m < 60) return `Hace ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `Hace ${h} h`;
  const days = Math.round(h / 24); if (days === 1) return "Ayer";
  if (days < 30) return `Hace ${days} días`;
  const mo = Math.round(days / 30); if (mo < 12) return `Hace ${mo} ${mo === 1 ? "mes" : "meses"}`;
  const y = Math.round(days / 365); return `Hace ${y} ${y === 1 ? "año" : "años"}`;
}
