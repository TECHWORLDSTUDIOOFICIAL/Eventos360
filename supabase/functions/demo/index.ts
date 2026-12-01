// Eventos360 · Edge Function `demo`
// Cuentas de demostración para que un visitante pruebe el sistema sin registrarse.
//   POST { action: "login", key }  → abre la sesión de la cuenta demo elegida.
//      La contraseña real nunca está en el navegador: aquí se cambia por una
//      aleatoria y se inicia sesión con ella. Así nadie puede dejar fuera a los demás.
//   POST { action: "reset" }       → la tarea programada de cada noche. Solo restablece
//      las cuentas que aún no se restablecieron hoy, así que llamarla de más no hace daño.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const EMAIL_DOMAIN = "cuentas.eventos360.invalid";
const BUCKETS = ["event-media", "galleries", "workspace-files", "site-media", "invitation-music"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const randomPassword = () => {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return "D" + btoa(String.fromCharCode(...b)).replace(/[^A-Za-z0-9]/g, "").slice(0, 30) + "9";
};

// Lista todos los archivos bajo una carpeta (recorriendo subcarpetas).
// deno-lint-ignore no-explicit-any
async function listAll(admin: any, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  const stack = [prefix];
  while (stack.length) {
    const folder = stack.pop()!;
    for (let offset = 0; ; offset += 1000) {
      const { data } = await admin.storage.from(bucket).list(folder, { limit: 1000, offset });
      if (!data?.length) break;
      for (const f of data) {
        const path = `${folder}/${f.name}`;
        if (f.id) out.push(path); else stack.push(path);
      }
      if (data.length < 1000) break;
    }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Método no permitido" });
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }

  // ------------------------------------------------------------ reset
  if (body.action === "reset") {
    const { data: due, error } = await admin.rpc("svc_demo_due");
    if (error) return json(500, { error: error.message });
    const done: string[] = [], failed: string[] = [];
    for (const d of (due ?? []) as { key: string; workspace_id: string }[]) {
      try {
        for (const bucket of BUCKETS) {
          const paths = await listAll(admin, bucket, d.workspace_id);
          for (let i = 0; i < paths.length; i += 100) {
            const { error: e } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
            if (e) throw e;
          }
        }
        const { error: e2 } = await admin.rpc("svc_demo_reset_done", { p_key: d.key });
        if (e2) throw e2;
        done.push(d.key);
      } catch (e) {
        console.error("reset", d.key, e);
        failed.push(d.key);
      }
    }
    return json(200, { done, failed });
  }

  // ------------------------------------------------------------ login
  if (body.action !== "login" || typeof body.key !== "string") return json(400, { error: "Solicitud no válida" });
  const { data: acc, error: accErr } = await admin.rpc("svc_demo_account", { p_key: body.key.slice(0, 40) });
  if (accErr || !acc) return json(404, { error: "Esa demostración no está disponible." });
  const email = `${acc.username}@${EMAIL_DOMAIN}`;
  const password = randomPassword();
  let userId: string | null = acc.user_id;
  if (userId) {
    const { error } = await admin.auth.admin.updateUserById(userId, { password, ban_duration: "none" });
    if (error) userId = null;   // el usuario ya no existe: se vuelve a crear
  }
  if (!userId) {
    const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !created?.user) {
      console.error("createUser", error);
      return json(500, { error: "No se pudo preparar la demostración. Intenta de nuevo." });
    }
    userId = created.user.id;
  }
  const { error: attachErr } = await admin.rpc("svc_demo_attach", { p_key: acc.key, p_user: userId });
  if (attachErr) {
    console.error("svc_demo_attach", attachErr);
    return json(500, { error: "No se pudo preparar la demostración. Intenta de nuevo." });
  }
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: signed, error: signErr } = await anon.auth.signInWithPassword({ email, password });
  if (signErr || !signed.session) {
    console.error("signIn", signErr);
    return json(500, { error: "No se pudo abrir la demostración. Intenta de nuevo." });
  }
  return json(200, { access_token: signed.session.access_token, refresh_token: signed.session.refresh_token, username: acc.username });
});
