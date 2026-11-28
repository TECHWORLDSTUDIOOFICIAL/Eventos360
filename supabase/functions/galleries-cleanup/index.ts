// Eventos360 · Edge Function `galleries-cleanup`
// Borra de Storage las fotos de galerías vencidas (a más tardar 7 días después de publicarse),
// las marcadas para eliminar y los borradores de más de 30 días; luego actualiza la base.
// La llama cada hora una tarea programada (pg_cron + pg_net) y también la app cuando el
// fotógrafo elimina una galería. No recibe parámetros: solo procesa lo que ya está vencido o
// marcado para borrar, así que llamarla de más no hace daño.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Método no permitido" }), { status: 405, headers: { ...cors, "Content-Type": "application/json" } });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: due, error } = await admin.rpc("svc_galleries_due");
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
  const done: string[] = [];
  const failed: string[] = [];
  for (const g of (due ?? []) as { gallery_id: string; workspace_id: string; action: string; photo_ids: string[] }[]) {
    const base = `${g.workspace_id}/${g.gallery_id}`;
    // Rutas conocidas (foto, miniatura y original guardado) + lo que haya en la carpeta por si quedó algo suelto.
    const paths = new Set<string>();
    for (const id of g.photo_ids) { paths.add(`${base}/${id}.jpg`); paths.add(`${base}/t/${id}.jpg`); paths.add(`${base}/o/${id}.jpg`); }
    for (const folder of [base, `${base}/t`, `${base}/o`]) {
      for (let offset = 0; ; offset += 1000) {
        const { data: list } = await admin.storage.from("galleries").list(folder, { limit: 1000, offset });
        if (!list?.length) break;
        for (const f of list) if (f.id) paths.add(`${folder}/${f.name}`);
        if (list.length < 1000) break;
      }
    }
    const all = [...paths];
    let ok = true;
    for (let i = 0; i < all.length; i += 100) {
      const { error: e } = await admin.storage.from("galleries").remove(all.slice(i, i + 100));
      if (e) { ok = false; break; }
    }
    if (!ok) { failed.push(g.gallery_id); continue; }
    const { error: e2 } = await admin.rpc("svc_gallery_cleanup_done", { p_gallery: g.gallery_id, p_action: g.action });
    if (e2) failed.push(g.gallery_id); else done.push(g.gallery_id);
  }
  return new Response(JSON.stringify({ processed: done.length, failed: failed.length }), { headers: { ...cors, "Content-Type": "application/json" } });
});
