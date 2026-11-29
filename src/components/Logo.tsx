import { cx } from "./ui";

const asset = (p: string) => `${import.meta.env.BASE_URL}brand/${p}`;

/** Ícono de la marca (el pin del logotipo) para espacios pequeños. */
export function LogoMark({ className }: { className?: string }) {
  return <img src={`${import.meta.env.BASE_URL}favicon-64.png`} alt="" aria-hidden className={cx("size-8 object-contain", className)} />;
}

/**
 * Logotipo oficial de Eventos360.
 * - `light`: versión para fondos oscuros (letras blancas).
 * - `full`: incluye el lema "Gestión integral de eventos".
 * - `suffix`: etiqueta de la modalidad (Personal, Profesional, Business, Admin).
 */
export function Logo({ className, light, suffix, full, height = 30 }: { className?: string; light?: boolean; suffix?: string; full?: boolean; height?: number }) {
  const file = `${full ? "logo" : "logo-name"}${light ? "-light" : ""}.webp`;
  const ratio = full ? 1860 / 490 : 1860 / 410;
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-2", className)}>
      <img src={asset(file)} alt="Eventos360" width={Math.round(height * ratio)} height={height} style={{ height, width: "auto" }} className="block max-w-full shrink-0 select-none" draggable={false} />
      {suffix && (
        <span className={cx("shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider", light ? "bg-white/10 text-white/85" : "bg-[var(--accent-soft)] text-[var(--accent)]")}>
          {suffix}
        </span>
      )}
    </span>
  );
}
