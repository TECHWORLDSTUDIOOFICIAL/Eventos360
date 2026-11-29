import type { ReactNode } from "react";
import { Link } from "react-router";
import { Logo } from "./Logo";

/** Pantallas de acceso: panel de marca a la izquierda (oculto en móvil) y formulario. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="bg-grain relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col">
        <svg viewBox="0 0 600 200" fill="none" className="e360-arc pointer-events-none absolute -right-16 top-24 w-[560px] text-white/15" aria-hidden>
          <path d="M8 196 C 160 70, 400 10, 592 54" stroke="currentColor" strokeWidth="10" strokeLinecap="round" pathLength={1} />
          <path d="M90 196 C 230 110, 420 62, 560 82" stroke="#fe6601" strokeWidth="6" strokeLinecap="round" pathLength={1} />
        </svg>
        <Link to="/" className="relative" aria-label="Eventos360, inicio"><Logo light full height={84} /></Link>
        <div className="relative mt-auto max-w-md">
          <p className="font-display text-[2.4rem] font-extrabold leading-[1.1]">
            Cada celebración, cada cliente, cada reserva. <span className="text-orange">En un solo lugar.</span>
          </p>
          <p className="mt-5 text-white/75">
            Eventos360 se adapta a lo que haces: tu propio evento, tu trabajo como organizador o tu empresa de servicios para eventos.
          </p>
        </div>
        <div className="relative mt-12 flex gap-6 text-sm font-semibold text-white/60">
          <span>Personal</span><span className="text-orange">•</span><span>Profesional</span><span className="text-orange">•</span><span>Business</span>
        </div>
      </aside>
      <main className="flex flex-col bg-paper px-4 py-6 sm:px-10 sm:py-8">
        <Link to="/" className="self-start lg:hidden" aria-label="Eventos360, inicio"><Logo height={30} /></Link>
        <div className="mx-auto my-auto w-full max-w-md py-8 sm:py-10">
          <h1 className="font-display text-[1.9rem] font-extrabold text-navy sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-sm text-muted">{footer}</div>}
        </div>
        <p className="flex justify-center gap-4 text-xs text-muted">
          <Link to="/terminos" className="hover:text-ink hover:underline">Términos de uso</Link>
          <Link to="/privacidad" className="hover:text-ink hover:underline">Privacidad</Link>
        </p>
      </main>
    </div>
  );
}
