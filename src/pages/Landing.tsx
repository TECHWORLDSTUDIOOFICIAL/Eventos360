import { useCallback, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Briefcase, Building2, Check, Heart, KeyRound, MessageCircle, PlayCircle, UserPlus, Wallet } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { MODALITIES } from "@/lib/modalities";
import { SPECIALTY_ICONS } from "@/lib/modules";
import { formatMoney } from "@/lib/format";
import { useEntitlements, usePlatformSettings, usePublicPlans, useSpecialties, whatsappLink } from "@/lib/queries";
import type { WorkspaceKind } from "@/lib/types";
import { Logo } from "@/components/Logo";
import BrandIntro, { shouldShowIntro } from "@/components/BrandIntro";
import { cx } from "@/components/ui";

const HIGHLIGHTS: Record<WorkspaceKind, string[]> = {
  personal: ["Invitados y confirmaciones", "Invitaciones digitales con QR", "Presupuesto y proveedores", "Mesas, cronograma y tareas"],
  professional: ["Clientes y seguimiento", "Cotizaciones y contratos", "Calendario sin choques", "Ganancia real por evento"],
  business: ["Módulos según tu especialidad", "Inventario y disponibilidad", "Reservas sin sobreventas", "Equipo con permisos"],
};
const MODE_ICON: Record<WorkspaceKind, typeof Heart> = { personal: Heart, professional: Briefcase, business: Building2 };
const MODE_BAR: Record<WorkspaceKind, string> = { personal: "bg-orange", professional: "bg-sky", business: "bg-navy" };

/** Arco del logotipo, como decoración de fondo. */
function BrandArc({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 600 200" fill="none" className={cx("e360-arc pointer-events-none", className)} aria-hidden>
      <path d="M8 196 C 160 70, 400 10, 592 54" stroke="currentColor" strokeWidth="10" strokeLinecap="round" pathLength={1} />
      <path d="M90 196 C 230 110, 420 62, 560 82" stroke="#fe6601" strokeWidth="6" strokeLinecap="round" pathLength={1} />
    </svg>
  );
}

export default function Landing() {
  const { session } = useAuth();
  const { data: plans } = usePublicPlans();
  const { data: ents } = useEntitlements();
  const users = (planId: string) => ents?.find((e) => e.plan_id === planId && e.feature_key === "members.max")?.limit_value;
  const { data: specialties } = useSpecialties();
  const { data: settings } = usePlatformSettings();
  const [intro, setIntro] = useState(shouldShowIntro);
  const done = useCallback(() => setIntro(false), []);
  const wa = whatsappLink(settings, "Hola, quiero información sobre los planes de Eventos360.");

  return (
    <div className="overflow-x-hidden bg-paper">
      {intro && <BrandIntro onDone={done} />}

      {/* Portada */}
      <section className="bg-grain relative overflow-hidden text-white">
        <BrandArc className="absolute -right-24 top-10 hidden w-[620px] text-white/15 md:block lg:-right-10 lg:w-[720px]" />
        <header className="relative mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
          <Link to="/" aria-label="Eventos360, inicio" className="min-w-0"><Logo light height={32} /></Link>
          <nav className="flex shrink-0 items-center gap-1 text-sm sm:gap-2">
            <a href="#planes" className="hidden rounded-lg px-3 py-2 font-medium text-white/80 hover:text-white md:inline">Planes</a>
            {session ? (
              <Link to="/espacios" className="rounded-xl bg-white px-3.5 py-2 font-semibold text-navy hover:bg-white/90">Ir a mi cuenta</Link>
            ) : (
              <>
                <Link to="/acceso" className="rounded-lg px-3 py-2 font-semibold text-white/90 hover:text-white">Entrar</Link>
                <Link to="/registro" className="hidden rounded-xl border border-white/25 px-3.5 py-2 font-semibold text-white hover:bg-white/10 sm:inline-block">Tengo un código</Link>
              </>
            )}
          </nav>
        </header>

        <div className="relative mx-auto max-w-6xl px-4 pb-28 pt-10 sm:px-6 sm:pb-32 sm:pt-16 lg:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-white/90 backdrop-blur sm:text-xs">
            <span className="size-1.5 rounded-full bg-orange" />Gestión integral de eventos
          </p>
          <h1 className="mt-5 max-w-3xl font-display text-[2.15rem] font-extrabold leading-[1.08] min-[380px]:text-[2.5rem] sm:text-6xl sm:leading-[1.04]">
            Del primer invitado a la <span className="text-orange">última silla devuelta.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base text-white/80 sm:mt-6 sm:text-lg">
            Organiza tu celebración, tu trabajo como planificador o tu empresa de servicios para eventos.
            Clientes, cotizaciones, reservas, inventario, personal y finanzas en un solo lugar.
          </p>
          <div className="mt-8 flex flex-col gap-3 min-[460px]:flex-row min-[460px]:flex-wrap sm:mt-9">
            <Link to="/acceso?demo=1" className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange px-5 py-3.5 font-bold text-navy shadow-[0_10px_30px_-10px_rgb(254_102_1/0.7)] transition hover:brightness-105">
              <PlayCircle className="size-5" /> Probar una demostración
            </Link>
            <Link to="/registro" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 px-5 py-3.5 font-semibold text-white transition hover:bg-white/10">
              <KeyRound className="size-4" /> Crear cuenta con mi código
            </Link>
          </div>
          {wa && <a href={wa} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-white/80 hover:text-white"><MessageCircle className="size-4 text-sky" /> ¿Dudas? Escríbenos por WhatsApp</a>}
        </div>
      </section>

      {/* Modalidades */}
      <section className="relative z-10 mx-auto -mt-16 max-w-6xl px-4 sm:px-6">
        <div className="grid gap-4 md:grid-cols-3">
          {(Object.keys(MODALITIES) as WorkspaceKind[]).map((k) => {
            const m = MODALITIES[k];
            const Icon = MODE_ICON[k];
            return (
              <article key={k} data-mode={k} className="relative overflow-hidden rounded-2xl border border-line bg-card p-6 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-pop)]">
                <span className={cx("absolute inset-x-0 top-0 h-1", MODE_BAR[k])} />
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]"><Icon className="size-5" /></span>
                  <div className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)]">{m.short}</div>
                </div>
                <h2 className="mt-4 font-display text-2xl font-bold">{m.product}</h2>
                <p className="mt-2 text-[15px] text-ink-soft">{m.tagline}</p>
                <p className="mt-1 text-sm text-muted">{m.audience}</p>
                <ul className="mt-5 space-y-2">
                  {HIGHLIGHTS[k].map((h) => (
                    <li key={h} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-orange-ink" /> {h}</li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      {/* Especialidades */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-ink sm:text-sm">Eventos360 Business</p>
          <h2 className="mt-2 font-display text-[1.75rem] font-bold leading-tight sm:text-4xl">No todos los negocios de eventos hacen lo mismo.</h2>
          <p className="mt-3 text-muted">
            Al registrarte eliges tu especialidad y el sistema se configura para ella: un alquiler de sillas no ve menús de catering
            y un salón no ve paquetes de fotografía.
          </p>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:mt-10 sm:grid-cols-3 lg:grid-cols-5">
          {(specialties ?? []).map((s) => {
            const Icon = SPECIALTY_ICONS[s.key];
            return (
              <div key={s.key} className="group rounded-xl border border-line bg-card p-4 transition hover:border-orange/50 hover:shadow-[var(--shadow-card)]">
                {Icon && <span className="grid size-9 place-items-center rounded-lg bg-brand-soft text-navy transition group-hover:bg-orange group-hover:text-white"><Icon className="size-5" /></span>}
                <div className="mt-3 text-sm font-semibold leading-snug">{s.name}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Cómo funciona */}
      <section className="border-y border-line bg-card">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 sm:py-16 md:grid-cols-3">
          {[
            { icon: Wallet, t: "1. Elige y paga tu plan", d: "Contáctanos y realiza el pago por transferencia o el medio acordado." },
            { icon: KeyRound, t: "2. Recibe tu código", d: "Te enviamos un código de acceso único para la modalidad que contrataste." },
            { icon: UserPlus, t: "3. Crea tu cuenta", d: "Ingresa el código, elige tu usuario y contraseña, y empieza a trabajar." },
          ].map(({ icon: Icon, t, d }) => (
            <div key={t} className="flex gap-4 md:block">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-navy text-white"><Icon className="size-5" /></span>
              <div><h3 className="font-display font-bold md:mt-4">{t}</h3><p className="mt-1 text-sm text-muted">{d}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* Planes */}
      <section id="planes" className="mx-auto max-w-6xl scroll-mt-6 px-4 py-16 sm:px-6 sm:py-20">
        <h2 className="font-display text-[1.75rem] font-bold sm:text-4xl">Planes</h2>
        <p className="mt-2 text-muted">Cada modalidad tiene sus propios planes.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div data-mode="professional" className="rounded-2xl border border-line bg-card p-5">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Profesional · para organizadores de eventos</div>
            <p className="mt-2 text-sm text-ink-soft">Ofreces servicios de planificación, coordinación u organización de eventos a tus clientes: wedding planners, organizadores de bodas y quinceaños, coordinadores de eventos sociales y corporativos. Gestionas clientes, cotizaciones, contratos, calendario, personal y la coordinación de cada evento.</p>
          </div>
          <div data-mode="business" className="rounded-2xl border border-line bg-card p-5">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Business · para empresas especializadas</div>
            <p className="mt-2 text-sm text-ink-soft">Tu empresa ofrece un servicio específico: alquila sillas y mesas, renta un salón, da catering, decora, fotografía, alquila vestidos o pone sonido e iluminación. Recibes herramientas para controlar la operación real de tu rubro. No es para organizadores independientes: para eso está Profesional.</p>
          </div>
        </div>
        <div className="mt-8 space-y-10 sm:mt-10">
          {(Object.keys(MODALITIES) as WorkspaceKind[]).map((k) => {
            const list = (plans ?? []).filter((p) => p.kind === k);
            if (!list.length) return null;
            return (
              <div key={k} data-mode={k}>
                <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)] sm:text-sm">{MODALITIES[k].product}</h3>
                <div className={cx("mt-4 grid gap-4", list.length > 2 ? "md:grid-cols-3" : "md:grid-cols-2 lg:max-w-3xl")}>
                  {list.map((p) => (
                    <div key={p.id} className="rounded-2xl border border-line bg-card p-6 transition hover:border-navy/30">
                      <div className="font-semibold">{p.name}</div>
                      <div className="mt-3 flex flex-wrap items-baseline gap-x-1">
                        <span className="font-display text-[2rem] font-extrabold tabular-nums text-navy sm:text-4xl">{formatMoney(p.price, p.currency_code)}</span>
                        <span className="text-sm text-muted">/ {p.duration_days >= 360 ? "año" : p.duration_days === 30 ? "mes" : `${p.duration_days} días`}</span>
                      </div>
                      {p.description && <p className="mt-2 text-sm text-muted">{p.description}</p>}
                      {users(p.id) != null && <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-ink"><UserPlus className="size-4 text-orange-ink" />{users(p.id)} {users(p.id) === 1 ? "usuario" : "usuarios incluidos"}</p>}
                      {p.extra_member_price != null && <p className="mt-1 text-xs text-muted">Usuario adicional: {formatMoney(Number(p.extra_member_price), p.currency_code)} / {p.duration_days >= 360 ? "año" : "mes"} cada uno.</p>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="bg-grain relative mt-12 overflow-hidden rounded-2xl p-6 text-white sm:p-8">
          <BrandArc className="absolute -bottom-10 -right-10 w-80 text-white/15" />
          <div className="relative flex flex-wrap items-center gap-4">
            <div className="min-w-0 flex-1 basis-64">
              <div className="font-display text-2xl font-bold">¿Listo para empezar?</div>
              <p className="mt-1 text-white/75">{String(settings?.["support.message"] ?? "") || "Prueba la demostración o pide tu plan."}</p>
            </div>
            <div className="flex w-full flex-col gap-2 min-[460px]:w-auto min-[460px]:flex-row">
              <Link to="/acceso?demo=1" className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange px-5 py-3 font-bold text-navy hover:brightness-105"><PlayCircle className="size-4" /> Probar demostración</Link>
              {wa ? <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 px-5 py-3 font-semibold text-white hover:bg-white/10"><MessageCircle className="size-4" /> Escríbenos <ArrowRight className="size-4" /></a>
                : <Link to="/registro" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 px-5 py-3 font-semibold text-white hover:bg-white/10">Tengo un código <ArrowRight className="size-4" /></Link>}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-line bg-card">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-muted sm:flex-row sm:px-6">
          <Logo full height={44} />
          <div className="flex flex-col items-center gap-1 sm:items-end">
            <span>© {new Date().getFullYear()} Eventos360 · Gestión integral de eventos</span>
            <span className="flex gap-4"><Link to="/terminos" className="hover:text-ink hover:underline">Términos de uso</Link><Link to="/privacidad" className="hover:text-ink hover:underline">Privacidad</Link></span>
          </div>
        </div>
      </footer>
    </div>
  );
}
