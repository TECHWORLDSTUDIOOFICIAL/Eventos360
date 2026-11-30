import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { Building2, Camera, ChefHat, Eye, EyeOff, Heart, Hammer, PlayCircle, Shirt, Sofa, Users, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePlatformSettings, whatsappLink } from "@/lib/queries";
import { useAuth } from "@/lib/auth";
import { AuthLayout } from "@/components/AuthLayout";
import { Alert, Button, Field, Input } from "@/components/ui";

export default function Login() {
  const { session, profile, signIn, signInDemo, signOut, loading } = useAuth();
  const [params] = useSearchParams();
  const [picking, setPicking] = useState(params.get("demo") === "1");
  const [demo, setDemo] = useState<string | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as { from?: string; noProfile?: boolean };
  const [username, setUsername] = useState("");
  const { data: settings } = usePlatformSettings();
  const forgotWa = whatsappLink(settings, `Hola, olvidé mi contraseña de Eventos360.${username.trim() && !username.startsWith("demo.") ? ` Mi usuario es: ${username.trim()}` : " Mi usuario es: "}`);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Una demo siempre entra a su propio espacio (nunca a una página que quedó de otra cuenta).
  // Quien ya está en una demo y pide otra (por ejemplo desde la portada) puede elegirla aquí mismo.
  const switchingDemo = !!profile?.is_demo && params.get("demo") === "1" && !demo;
  if (!loading && session && profile && !switchingDemo) return <Navigate to={demo || profile.is_demo ? "/espacios" : state.from ?? "/espacios"} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signIn(username, password);
      navigate(state.from ?? "/espacios", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Demostración: se ve cómo se llenan usuario y contraseña y entra. La sesión la abre el servidor.
  async function startDemo(d: DemoAccount) {
    setPicking(false); setError(null); setDemo(d.label); setUsername(""); setPassword(""); setShow(false);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const login = signInDemo(d.key);
    for (let i = 1; i <= d.username.length; i++) { setUsername(d.username.slice(0, i)); await wait(55); }
    for (let i = 1; i <= 12; i++) { setPassword("x".repeat(i)); await wait(45); }
    setBusy(true);
    try {
      await login;
      navigate("/espacios", { replace: true });
    } catch (err) {
      setError((err as Error).message); setDemo(null); setUsername(""); setPassword("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Inicia sesión"
      subtitle="Ingresa con tu nombre de usuario y contraseña."
      footer={
        <>
          ¿Tienes un código de acceso?{" "}
          <Link to="/registro" className="font-semibold text-brand underline-offset-4 hover:underline">Crea tu cuenta</Link>
          <p className="mt-3">¿Olvidaste tu contraseña?{" "}
            {forgotWa ? <a href={forgotWa} target="_blank" rel="noreferrer" className="font-semibold text-brand underline-offset-4 hover:underline">Pide ayuda a soporte por WhatsApp</a>
              : "Contacta a soporte de Eventos360 para restablecerla."}</p>
        </>
      }
    >
      {state.noProfile && session && (
        <div className="mb-5">
          <Alert tone="warn" title="Cuenta sin perfil">
            Esta sesión no corresponde a una cuenta de Eventos360.{" "}
            <button className="font-semibold underline" onClick={() => void signOut()}>Cerrar sesión</button>
          </Alert>
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <Field label="Usuario">
          {(id) => (
            <Input id={id} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username}
              onChange={(e) => setUsername(e.target.value)} placeholder="tu_usuario" required />
          )}
        </Field>
        <Field label="Contraseña">
          {(id) => (
            <div className="relative">
              <Input id={id} type={show ? "text" : "password"} autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} className="pr-11" required />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-ink"
                aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}>
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          )}
        </Field>
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!username || !password || !!demo}>
          {demo ? "Entrando…" : "Entrar"}
        </Button>
      </form>
      <div className="mt-6 border-t border-line pt-6">
        {demo ? <p className="text-center text-sm text-muted">Abriendo la demostración de <span className="font-semibold text-ink">{demo}</span>…</p> : (
          <Button type="button" variant="secondary" size="lg" className="w-full border-orange/60 text-navy hover:border-orange hover:bg-orange/5" icon={<PlayCircle className="size-5 text-orange" />} onClick={() => setPicking(true)}>
            Probar una cuenta de demostración
          </Button>)}
      </div>
      {picking && <DemoPicker onPick={(d) => void startDemo(d)} onClose={() => setPicking(false)} />}
    </AuthLayout>
  );
}

interface DemoAccount { key: string; label: string; description: string; kind: "personal" | "professional" | "business"; username: string }
const DEMO_ICONS: Record<string, typeof Heart> = { personal: Heart, profesional: Users, salon: Building2, catering: ChefHat, decoracion: Hammer, alquiler: Sofa, foto: Camera, vestuario: Shirt };
const DEMO_GROUPS: [DemoAccount["kind"], string, string][] = [
  ["personal", "Personal", "Para quien organiza su propio evento."],
  ["professional", "Profesional", "Para planificadores y organizadores independientes."],
  ["business", "Business", "Para empresas de eventos: elige el tipo de negocio."],
];

/** Selector de la cuenta de demostración por plan y tipo de negocio. */
function DemoPicker({ onPick, onClose }: { onPick: (d: DemoAccount) => void; onClose: () => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["demo-accounts"],
    queryFn: async () => { const { data: d, error: e } = await supabase.rpc("public_demo_accounts"); if (e) throw new Error(e.message); return d as DemoAccount[]; },
  });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-label="Elige qué quieres probar" onClick={onClose}>
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-2xl font-semibold">¿Qué quieres probar?</h2>
            <p className="mt-1 text-sm text-muted">Entras a una cuenta con datos de ejemplo. Puedes tocar todo: cada noche vuelve a su estado original.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:text-ink" aria-label="Cerrar"><X className="size-5" /></button>
        </div>
        {isLoading ? <p className="py-8 text-center text-sm text-muted">Cargando…</p> : error ? <Alert tone="danger">No se pudieron cargar las demostraciones.</Alert> : (
          <div className="space-y-5">{DEMO_GROUPS.map(([kind, title, hint]) => {
            const list = (data ?? []).filter((d) => d.kind === kind);
            if (!list.length) return null;
            return (
              <section key={kind}>
                <div className="mb-2"><span className="text-sm font-semibold">Plan {title}</span> <span className="text-xs text-muted">· {hint}</span></div>
                <div className={kind === "business" ? "grid gap-2 sm:grid-cols-2" : "grid gap-2"}>{list.map((d) => {
                  const Icon = DEMO_ICONS[d.key] ?? PlayCircle;
                  return (
                    <button key={d.key} type="button" onClick={() => onPick(d)} className="flex items-start gap-3 rounded-xl border border-line p-3 text-left transition hover:border-orange hover:bg-orange/5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-navy text-white"><Icon className="size-5" /></span>
                      <span className="min-w-0"><span className="block font-semibold">{d.label}</span><span className="block text-xs text-muted">{d.description}</span></span>
                    </button>);
                })}</div>
              </section>);
          })}</div>
        )}
      </div>
    </div>
  );
}
