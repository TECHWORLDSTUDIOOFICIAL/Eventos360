import { useEffect, useState } from "react";
import { GuidedTour, type TourStep } from "@/components/GuidedTour";
import { Link, NavLink, Navigate, Outlet, useLocation, useOutletContext, useParams } from "react-router";
import { ChevronDown, ChevronsUpDown, Compass, CreditCard, LogOut, Menu, Settings, ShieldCheck, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { unwrap, useMyWorkspaces, usePlatformSettings, useWorkspaceModules, whatsappLink } from "@/lib/queries";
import { MODALITIES, workspacePath } from "@/lib/modalities";
import { NAV_GROUPS, isModuleReady, moduleMeta } from "@/lib/modules";
import { daysUntil, formatDate } from "@/lib/format";
import type { MyWorkspace, WorkspaceKind, WorkspaceModule } from "@/lib/types";
import { Logo } from "@/components/Logo";
import { Alert, FullPageSpinner, cx } from "@/components/ui";
import NotFound from "@/pages/NotFound";
import { EVENT_SCOPED } from "@/pages/workspace/moduleRegistry";

export interface WorkspaceRegion { timezone: string; locale: string; currency_code: string; tax_rate: number }

export interface WorkspaceContext {
  ws: MyWorkspace;
  region: WorkspaceRegion;
  modules: WorkspaceModule[];
  canManage: boolean;      // propietario o administrador
  readOnly: boolean;       // suscripción suspendida/cancelada o rol de solo lectura
}

export const useWorkspace = () => useOutletContext<WorkspaceContext>();

export default function WorkspaceShell({ kind }: { kind: WorkspaceKind }) {
  const { wsId } = useParams();
  const location = useLocation();
  const { profile, platformRole, signOut } = useAuth();
  const { data: workspaces, isLoading } = useMyWorkspaces();
  const qc = useQueryClient();
  const { data: modules, isLoading: loadingModules, isError: modulesError } = useWorkspaceModules(wsId);
  const { data: settings } = usePlatformSettings();
  const { data: region, isLoading: loadingRegion } = useQuery({
    queryKey: ["ws-region", wsId],
    enabled: !!wsId,
    retry: false,
    queryFn: async () => unwrap<WorkspaceRegion>(await supabase.from("workspaces").select("timezone, locale, currency_code, tax_rate").eq("id", wsId).single()),
  });
  const [drawer, setDrawer] = useState(false);
  const [tourReq, setTourReq] = useState(0);
  const [tourGroup, setTourGroup] = useState<string | null>(null);   // sección que el recorrido está mostrando
  const [openGroups, setOpenGroups] = useState<Record<string, boolean> | null>(() => {
    try { return JSON.parse(localStorage.getItem(`e360:nav:${wsId}`) ?? "null"); } catch { return null; }
  });

  useEffect(() => setDrawer(false), [location.pathname]);
  // Sin acceso a este espacio (lista vieja en memoria, cuenta cambiada o demo reiniciada): refrescar y volver a la lista.
  useEffect(() => { if (modulesError) void qc.invalidateQueries({ queryKey: ["my-workspaces"] }); }, [modulesError, qc]);

  if (isLoading) return <FullPageSpinner />;
  if (modulesError) return <Navigate to="/espacios" replace />;
  const ws = workspaces?.find((w) => w.id === wsId);
  if (!ws || ws.is_disabled) return <NotFound />;
  // Cada modalidad tiene su propio prefijo de rutas: corrige si se accede por otro.
  if (ws.kind !== kind) return <Navigate to={workspacePath(ws.kind, ws.id)} replace />;
  if (loadingModules || loadingRegion) return <FullPageSpinner />;

  const meta = MODALITIES[kind];
  const status = ws.subscription_status;
  // Solo lectura: suscripción suspendida/cancelada, o miembro con rol de consulta.
  const suspended = status === "suspended" || status === "canceled";
  const readOnly = suspended || ws.role === "viewer";
  const canManage = ws.role === "owner" || ws.role === "admin";
  const base = workspacePath(kind, ws.id);
  const left = daysUntil(ws.period_end);
  const renewWa = whatsappLink(settings, `Hola, quiero renovar mi plan de ${meta.product} (${ws.name}).`);
  const homeKey = kind === "personal" ? "home" : "dashboard";
  const hidden = EVENT_SCOPED[kind] ?? [];
  // El menú muestra solo herramientas que ya funcionan; en Profesional y Business, agrupadas por secciones.
  const hasInventory = (modules ?? []).some((m) => m.module_key === "inventory");
  const navModules = (modules ?? []).filter((m) => m.module_key !== homeKey && !hidden.includes(m.module_key) && isModuleReady(m.module_key, kind)
    && (m.module_key !== "maintenance" || hasInventory));   // "Daños y mantenimiento" es del inventario
  const sections = kind === "personal" ? [{ title: "", items: navModules }]
    : [...NAV_GROUPS.map((g) => ({ title: g.title, items: navModules.filter((m) => g.keys.includes(m.module_key)) })),
       { title: "Más", items: navModules.filter((m) => !NAV_GROUPS.some((g) => g.keys.includes(m.module_key))) }].filter((s) => s.items.length);
  const homeLabel = "Inicio";
  // Menú largo: se muestran abiertas las secciones del día a día; las demás se abren con un toque.
  const activeKey = location.pathname.match(/\/m\/([^/?]+)/)?.[1];
  const longMenu = navModules.length > 12;
  const hasActive = (title: string) => sections.find((s) => s.title === title)?.items.some((m) => m.module_key === activeKey) === true;
  const isOpen = (title: string) => !title || title === tourGroup || hasActive(title) || (openGroups?.[title] ?? (!longMenu || title === "Operación" || title === "Ventas"));
  const toggleGroup = (title: string) => {
    const next = { ...(openGroups ?? Object.fromEntries(sections.map((s) => [s.title, isOpen(s.title)]))), [title]: !isOpen(title) };
    setOpenGroups(next);
    try { localStorage.setItem(`e360:nav:${ws.id}`, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  };
  const HomeIcon = moduleMeta(homeKey).icon;

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    cx("flex items-center gap-3 rounded-xl px-3 py-2 text-[14.5px] font-medium transition",
      isActive ? "relative bg-[var(--accent-soft)] font-semibold text-[var(--accent)] before:absolute before:left-0 before:top-1/2 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-orange" : "text-ink-soft hover:bg-ink/5 hover:text-ink");

  const nav = (
    <nav className="flex h-full flex-col">
      <div className="px-4 pb-4 pt-5">
        <Link to={base} aria-label="Eventos360, inicio"><Logo suffix={meta.short} height={30} /></Link>
      </div>
      <Link to="/espacios" data-tour="workspace" className="mx-3 mb-3 flex items-center gap-3 rounded-xl border border-line bg-paper/60 px-3 py-2.5 hover:border-line-strong">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--accent)] font-display font-semibold text-white">{ws.name.charAt(0).toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{ws.name}</span>
          <span className="block truncate text-xs text-muted">{ws.primary_specialty ?? meta.product}</span>
        </span>
        <ChevronsUpDown className="size-4 text-faint" />
      </Link>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        <NavLink to={base} end className={linkCls} data-tour="home"><HomeIcon className="size-[18px]" />{homeLabel}</NavLink>
        {sections.map((s) => (
          <div key={s.title || "main"} className={s.title ? "pt-3" : ""} data-tour={s.title ? `group-${s.title}` : "group-main"}>
            {s.title && (
              <button type="button" onClick={() => toggleGroup(s.title)} aria-expanded={isOpen(s.title)}
                className="flex w-full items-center gap-2 rounded-lg px-3 pb-1 pt-0.5 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-faint hover:text-ink-soft">
                <span className="flex-1">{s.title}</span>
                {!isOpen(s.title) && <span className="rounded-full bg-ink/5 px-1.5 text-[10px] tracking-normal">{s.items.length}</span>}
                <ChevronDown className={cx("size-3.5 transition-transform", !isOpen(s.title) && "-rotate-90")} />
              </button>
            )}
            {isOpen(s.title) && s.items.map((m) => {
              const Icon = moduleMeta(m.module_key).icon;
              return (
                <NavLink key={m.module_key} to={`${base}/m/${m.module_key}`} className={linkCls}>
                  <Icon className="size-[18px]" />
                  <span className="truncate">{m.label}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>
      <div className="space-y-0.5 border-t border-line px-3 py-3">
        <button type="button" data-tour="help" onClick={() => { setDrawer(false); setTourReq((n) => n + 1); }} className={cx(linkCls({ isActive: false }), "w-full")}>
          <Compass className="size-[18px]" />Recorrido guiado
        </button>
        <div data-tour="account">
        <NavLink to={`${base}/suscripcion`} className={linkCls}><CreditCard className="size-[18px]" />Suscripción</NavLink>
        {canManage && <NavLink to={`${base}/configuracion`} className={linkCls}><Settings className="size-[18px]" />Configuración</NavLink>}
        {platformRole && <Link to="/admin" className={linkCls({ isActive: false })}><ShieldCheck className="size-[18px]" />Administración</Link>}
        </div>
        <div className="flex items-center gap-3 px-3 pt-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{profile?.full_name}</div>
            <div className="truncate text-xs text-muted">@{profile?.username}</div>
          </div>
          <button onClick={() => void signOut()} className="rounded-lg p-2 text-muted hover:bg-ink/5 hover:text-ink" aria-label="Cerrar sesión" title="Cerrar sesión">
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </nav>
  );

  return (
    <div data-mode={kind} className="min-h-dvh bg-paper lg:grid lg:grid-cols-[272px_1fr] print:block print:min-h-0 print:bg-white">
      <aside className="sticky top-0 hidden h-dvh border-r border-line bg-card lg:block print:hidden">{nav}</aside>

      {/* Barra superior móvil */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-card/95 px-4 py-3 backdrop-blur lg:hidden print:hidden">
        <Link to={base} className="min-w-0" aria-label="Eventos360, inicio"><Logo suffix={meta.short} height={26} /></Link>
        <button onClick={() => setDrawer(true)} data-tour="menu-button" className="rounded-lg p-2 hover:bg-ink/5" aria-label="Abrir menú"><Menu className="size-5" /></button>
      </div>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setDrawer(false)} />
          <aside className="animate-rise absolute inset-y-0 left-0 w-[86%] max-w-80 bg-card shadow-[var(--shadow-pop)]">
            <button onClick={() => setDrawer(false)} className="absolute right-3 top-4 rounded-lg p-2 hover:bg-ink/5" aria-label="Cerrar menú"><X className="size-5" /></button>
            {nav}
          </aside>
        </div>
      )}

      <div className="min-w-0">
        {profile?.is_demo && (
          <div data-tour="demo-banner" className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-brand px-4 py-2 text-sm text-white sm:px-8 print:hidden">
            <span className="min-w-0 flex-1"><b>Cuenta de demostración.</b> Prueba todo con libertad: cada noche vuelve a sus datos originales.</span>
            {whatsappLink(settings, `Hola, probé la demostración de ${meta.product} (${ws.name}) y quiero mi propia cuenta.`) &&
              <a href={whatsappLink(settings, `Hola, probé la demostración de ${meta.product} (${ws.name}) y quiero mi propia cuenta.`)!} target="_blank" rel="noreferrer"
                className="rounded-lg bg-white px-3 py-1 font-semibold text-brand hover:bg-white/90">Quiero mi cuenta</a>}
            <button type="button" onClick={() => void signOut()} className="text-white/80 underline hover:text-white">Salir</button>
          </div>
        )}
        {!profile?.is_demo && (status === "past_due" || suspended || (left !== null && left <= 7 && left >= 0)) && (
          <div className="px-4 pt-4 sm:px-8 print:hidden">
            <Alert
              tone={suspended ? "danger" : "warn"}
              title={suspended ? "Tu suscripción está suspendida: el espacio está en modo solo lectura." :
                status === "past_due" ? "Tu suscripción venció. Renueva para no perder el acceso de escritura." :
                `Tu suscripción vence el ${formatDate(ws.period_end)}.`}
            >
              <Link to={`${base}/suscripcion`} className="font-semibold underline">Ingresar código de renovación</Link>
              {renewWa && <> · <a href={renewWa} target="_blank" rel="noreferrer" className="font-semibold underline">Solicitar renovación</a></>}
            </Alert>
          </div>
        )}
        <ShellTour kind={kind} product={meta.product} wsName={ws.name} sections={sections.map((s) => ({ title: s.title, labels: s.items.map((m) => m.label) }))}
          isDemo={!!profile?.is_demo} userId={profile?.id ?? ""} request={tourReq}
          onStep={(st) => { setTourGroup(st?.group ?? null); if (!isDesktop()) setDrawer(!!st?.menu); }} />
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 print:max-w-none print:p-0">
          <Outlet context={{ ws, region: region ?? { timezone: "America/Managua", locale: "es-NI", currency_code: "NIO", tax_rate: 15 }, modules: modules ?? [], canManage, readOnly } satisfies WorkspaceContext} />
        </main>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Recorrido guiado
const GROUP_INTRO: Record<string, string> = {
  "Operación": "El día a día de tu trabajo",
  "Espacios": "Tus salones y jardines, con sus tarifas",
  "Ventas": "Clientes y todo lo que vendes",
  "Inventario": "Lo que tienes y su estado",
  "Administración": "Dinero, personal y reportes",
  "Más": "Otras herramientas",
};
const list = (labels: string[]) => labels.length <= 5 ? labels.join(", ") : `${labels.slice(0, 5).join(", ")} y ${labels.length - 5} más`;
const tourDone = (userId: string, kind: string) => `e360:tour:v1:${userId}:${kind}`;
export const DEMO_TOUR_FLAG = "e360:tour:demo";

/** Muestra el recorrido la primera vez que alguien entra a su espacio, y en cada ingreso a una cuenta de demostración. */
const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;   // igual que lg: (menú fijo)

function ShellTour({ kind, product, wsName, sections, isDemo, userId, request, onStep }: {
  kind: WorkspaceKind; product: string; wsName: string; sections: { title: string; labels: string[] }[]; isDemo: boolean; userId: string; request: number;
  onStep: (step: TourStep | null) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let show = false;
    try { show = isDemo ? sessionStorage.getItem(DEMO_TOUR_FLAG) === "1" : localStorage.getItem(tourDone(userId, kind)) !== "done"; } catch { show = false; }
    if (!show) return;
    const t = setTimeout(() => setOpen(true), 700);
    return () => clearTimeout(t);
  }, [userId, kind, isDemo]);
  useEffect(() => { if (request > 0) setOpen(true); }, [request]);
  if (!open) return null;

  const close = () => {
    setOpen(false);
    onStep(null);
    try { if (isDemo) sessionStorage.removeItem(DEMO_TOUR_FLAG); else localStorage.setItem(tourDone(userId, kind), "done"); } catch { /* sin almacenamiento */ }
  };
  const personal = kind === "personal";
  const steps: TourStep[] = [
    { title: isDemo ? `Bienvenido a la demostración de ${product}` : `Bienvenido a ${product}`,
      body: <>Te mostramos en un minuto dónde está cada cosa{isDemo ? <> de <b>{wsName}</b></> : null}. Puedes saltar el recorrido cuando quieras y volver a verlo desde el menú, en <b>Recorrido guiado</b>.</> },
    ...(isDemo ? [{ target: "demo-banner", title: "Esta es una cuenta de prueba",
      body: <>Tiene datos de ejemplo para que veas el sistema funcionando. Crea, cambia y borra lo que quieras: cada noche vuelve a su estado original. Cuando quieras la tuya, toca <b>Quiero mi cuenta</b>.</> }] : []),
    ...(!isDesktop() ? [{ target: "menu-button", title: "Tu menú está aquí",
      body: <>En el celular, todas las secciones están en este botón <b>☰</b>. Tócalo cuando quieras ir a otra parte. Ahora te lo abrimos para mostrarte qué hay.</> }] : []),
    { target: "workspace", menu: true, title: personal ? "Tu evento" : "Tu negocio",
      body: personal ? "Aquí ves el nombre de tu evento. Si tienes más de un espacio en Eventos360, desde aquí cambias de uno a otro."
        : "Aquí ves el nombre de tu negocio. Si manejas más de un espacio (por ejemplo, dos negocios), desde aquí cambias de uno a otro." },
    { target: "home", menu: true, title: "Inicio",
      body: personal ? "Tu resumen: cuánto falta para el evento, invitados confirmados, presupuesto y las próximas tareas."
        : <>Tu resumen del día: lo que viene, lo que hay que cobrar y los pendientes. Si eres nuevo, sigue los <b>Primeros pasos</b> que aparecen ahí.</> },
    ...sections.filter((s) => s.labels.length).map((s): TourStep => personal
      ? { target: "group-main", menu: true, title: "Todo para organizar tu evento", body: <>En el menú tienes: {list(s.labels)}. Cada pantalla explica arriba para qué sirve.</> }
      : { target: `group-${s.title}`, menu: true, group: s.title, title: `${s.title}: ${GROUP_INTRO[s.title] ?? ""}`.replace(/: $/, ""),
          body: <>Aquí están: <b>{list(s.labels)}</b>.{s.title === "Ventas" ? " Cotiza, convierte en contrato y registra los pagos." : s.title === "Administración" ? " Finanzas te dice cuánto te quedó de verdad, sin contar el IVA." : ""} Toca el nombre de una sección para abrirla o cerrarla.</> }),
    { target: "account", menu: true, title: "Tu plan y la configuración",
      body: personal ? "En Suscripción ves tu plan y lo renuevas con un código. En Configuración cambias los datos de tu evento."
        : "En Suscripción ves tu plan, sus límites y lo renuevas con un código. En Configuración pones el logo, la moneda, el IVA y los datos que salen en tus documentos." },
    { target: "help", menu: true, title: "¿Quieres repasarlo?",
      body: isDesktop() ? "Este recorrido queda aquí. Ábrelo cuando quieras, por ejemplo para mostrárselo a alguien de tu equipo."
        : <>Este recorrido queda aquí, dentro del menú <b>☰</b>. Ábrelo cuando quieras, por ejemplo para mostrárselo a alguien de tu equipo.</> },
    { title: "¡Todo listo!",
      body: isDemo ? <>Explora con libertad: entra a cualquier sección y abre los registros de ejemplo. Si te gusta, toca <b>Quiero mi cuenta</b> y te ayudamos a empezar.</>
        : personal ? "Empieza por Mi evento: pon la fecha y el lugar, y luego agrega a tus invitados."
        : <>Te recomendamos empezar por <b>Inicio → Primeros pasos</b>: completa los datos de tu negocio y registra tu primer cliente.</> },
  ];
  return <GuidedTour steps={steps} onClose={close} onStep={onStep} />;
}
