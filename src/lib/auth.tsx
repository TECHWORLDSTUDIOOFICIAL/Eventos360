import { describeDevice } from "./device";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode, useRef } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { callFunction, supabase } from "./supabase";
import { usernameToEmail } from "./accounts";
import type { PlatformRole, Profile } from "./types";

const SIGNED_OUT_KEY = "e360:signed-out";
/** ¿La sesión terminó porque la persona tocó "Salir"? (en ese caso no se vuelve a la página anterior) */
export function signedOutOnPurpose() {
  try { return sessionStorage.getItem(SIGNED_OUT_KEY) === "1"; } catch { return false; }
}

interface AuthState {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  platformRole: PlatformRole | null;
  signIn: (username: string, password: string) => Promise<void>;
  signInDemo: (key: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const lastUser = useRef<string | null | undefined>(undefined);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [platformRole, setPlatformRole] = useState<PlatformRole | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setPlatformRole(null);
      return;
    }
    const [{ data: p }, { data: pa }] = await Promise.all([
      supabase.from("profiles").select("id, username, full_name, phone, must_change_password, is_disabled, is_demo").eq("id", s.user.id).maybeSingle(),
      supabase.from("platform_admins").select("role").eq("user_id", s.user.id).maybeSingle(),
    ]);
    setProfile((p as Profile | null) ?? null);
    setPlatformRole((pa?.role as PlatformRole | undefined) ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      lastUser.current = data.session?.user.id ?? null;
      setSession(data.session);
      await loadProfile(data.session);
      if (active) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Cambió la persona (otra pestaña abrió otra demo u otra cuenta): limpiar lo que quedó en memoria.
      const uid = s?.user.id ?? null;
      if (lastUser.current !== undefined && lastUser.current !== uid) setTimeout(() => qc.clear(), 0);   // después de que la pantalla cambie
      lastUser.current = uid;
      setSession(s);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        // Evita llamadas a Supabase dentro del callback (recomendación del SDK).
        setTimeout(() => void loadProfile(s), 0);
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile, qc]);

  // Última conexión: se registra al abrir la app y mientras se usa (como máximo cada pocos minutos).
  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) return;
    const touch = () => { if (document.visibilityState === "visible") { const d = describeDevice(); void supabase.rpc("touch_activity", { p_kind: d.kind, p_label: d.label }).then(() => undefined); } };   // la consulta solo se envía al usar then
    touch();
    const t = setInterval(touch, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", touch);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", touch); };
  }, [uid]);

  const signIn = useCallback(async (username: string, password: string) => {
    // Otra persona entra: nada de la sesión anterior (espacios, módulos, datos) debe quedar en memoria.
    qc.clear();
    try { sessionStorage.removeItem(SIGNED_OUT_KEY); } catch { /* sin almacenamiento */ }
    const { data, error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password });
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("invalid login")) throw new Error("Usuario o contraseña incorrectos.");
      if (msg.includes("banned")) throw new Error("Tu cuenta está bloqueada. Contacta a soporte.");
      throw new Error("No se pudo iniciar sesión. Inténtalo de nuevo.");
    }
    setSession(data.session);
    await loadProfile(data.session);
  }, [loadProfile, qc]);

  /** Entra a una cuenta de demostración: el servidor abre la sesión (la contraseña nunca llega al navegador). */
  const signInDemo = useCallback(async (key: string) => {
    const t = await callFunction<{ access_token: string; refresh_token: string }>("demo", { action: "login", key });
    try { sessionStorage.setItem("e360:tour:demo", "1"); } catch { /* sin almacenamiento: no se muestra el recorrido */ }
    try { sessionStorage.removeItem(SIGNED_OUT_KEY); } catch { /* sin almacenamiento */ }
    qc.clear();   // cada demo (y cada noche, al reiniciarse) tiene su propio espacio: no reutilizar lo anterior
    const { data, error } = await supabase.auth.setSession({ access_token: t.access_token, refresh_token: t.refresh_token });
    if (error || !data.session) throw new Error("No se pudo abrir la demostración. Intenta de nuevo.");
    setSession(data.session);
    await loadProfile(data.session);
  }, [loadProfile, qc]);

  const signOut = useCallback(async () => {
    try { sessionStorage.setItem(SIGNED_OUT_KEY, "1"); } catch { /* sin almacenamiento */ }
    // Primero se cierra la pantalla (así nada consulta sin sesión) y después se limpia la memoria.
    setSession(null);
    setProfile(null);
    setPlatformRole(null);
    await supabase.auth.signOut();
    qc.clear();
  }, [qc]);

  const refreshProfile = useCallback(() => loadProfile(session), [loadProfile, session]);

  const value = useMemo(
    () => ({ loading, session, profile, platformRole, signIn, signInDemo, signOut, refreshProfile }),
    [loading, session, profile, platformRole, signIn, signInDemo, signOut, refreshProfile],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}
