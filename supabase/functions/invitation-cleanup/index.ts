// Eventos360 · Edge Function `invitation-cleanup`
// Las invitaciones caducan al terminar el día del evento: esta función borra de Storage
// la música de fondo de esas invitaciones y la marca como borrada. La llama cada hora una
// tarea programada (pg_cron + pg_net). No recibe parámetros: solo procesa lo que ya venció,
// así que llamarla de más no hace daño.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Método no permitido" });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: due, error } = await admin.rpc("svc_invitation_music_due");
  if (error) return json(500, { error: error.message });
  const rows = (due ?? []) as { invitation_id: string; music_path: string }[];
  const done: string[] = [];
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { error: e } = await admin.storage.from("invitation-music").remove(chunk.map((r) => r.music_path));
    if (e) { console.error("remove", e); continue; }
    done.push(...chunk.map((r) => r.invitation_id));
  }
  if (done.length) {
    const { error: e2 } = await admin.rpc("svc_invitation_music_cleared", { p_ids: done });
    if (e2) return json(500, { error: e2.message });
  }
  return json(200, { cleared: done.length });
});
