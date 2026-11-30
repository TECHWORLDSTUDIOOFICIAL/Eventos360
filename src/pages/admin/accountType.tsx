import { Monitor, Smartphone, Tablet } from "lucide-react";
import { cx } from "@/components/ui";

export type AccountType = "real" | "demo" | "test";
export const ACCOUNT_TYPES: { key: AccountType; label: string; hint: string }[] = [
  { key: "real", label: "Reales", hint: "Clientes que se registraron con su código." },
  { key: "test", label: "Pruebas", hint: "Cuentas internas de prueba. No cuentan en el resumen." },
  { key: "demo", label: "Demostración", hint: "Cuentas de demostración públicas. Se reinician cada noche y no cuentan en el resumen." },
];

/** Pestañas Reales / Pruebas / Demostración con su cantidad. */
export function AccountTypeTabs({ value, onChange, counts }: { value: AccountType; onChange: (t: AccountType) => void; counts: Record<AccountType, number> }) {
  return (
    <div className="mb-4">
      <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-line bg-card p-1" role="tablist">
        {ACCOUNT_TYPES.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
            className={cx("rounded-xl px-3.5 py-1.5 text-sm font-semibold transition", value === t.key ? "bg-ink text-paper" : "text-muted hover:text-ink")}>
            {t.label} <span className={cx("ml-1 tabular-nums", value === t.key ? "opacity-75" : "opacity-60")}>{counts[t.key]}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">{ACCOUNT_TYPES.find((t) => t.key === value)!.hint}</p>
    </div>
  );
}

/** Color del indicador de última conexión: verde (hoy), ámbar (esta semana), gris (más). */
export function seenTone(iso: string | null) {
  if (!iso) return "bg-line";
  const h = (Date.now() - new Date(iso).getTime()) / 3600e3;
  return h < 24 ? "bg-ok" : h < 24 * 7 ? "bg-warn" : "bg-faint";
}

export interface DeviceInfo { label: string; kind: "phone" | "tablet" | "desktop"; first_seen_at?: string; last_seen_at: string; username?: string }
const DEVICE_ICON = { phone: Smartphone, tablet: Tablet, desktop: Monitor } as const;
/** "Celular · iPhone · Safari" → icono + "iPhone · Safari". */
export function DeviceLine({ d, className }: { d: DeviceInfo; className?: string }) {
  const Icon = DEVICE_ICON[d.kind] ?? Monitor;
  return <span className={cx("inline-flex min-w-0 items-center gap-1 text-xs text-muted", className)} title={d.label}><Icon className="size-3.5 shrink-0" /><span className="truncate">{d.label.split(" · ").slice(1).join(" · ")}</span></span>;
}
