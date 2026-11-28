import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { unwrap } from "./queries";
import { compressImage } from "./events";

export type InstallStatus = "draft" | "confirmed" | "installing" | "installed" | "dismantled" | "canceled";
export interface Installation {
  id: string; workspace_id: string; number: number; customer_id: string; event_id: string | null; quote_id: string | null; title: string; status: InstallStatus;
  venue_name: string | null; venue_address: string | null; map_url: string | null; venue_contact: string | null; venue_phone: string | null; venue_rules: string | null;
  starts_at: string; access_at: string | null; ready_by: string; event_at: string | null; teardown_at: string; ends_at: string;
  setup_minutes: number | null; power_available_w: number | null; soundcheck_at: string | null; stage_notes: string | null;
  palette: string | null; design_notes: string | null; design_token: string; design_shared: boolean; design_status: "pending" | "approved" | "changes";
  design_response: string | null; design_responder: string | null; design_responded_at: string | null;
  price: number; currency_code: string; consumables_cost: number; damage_total: number;
  started_at: string | null; finished_at: string | null; dismantled_at: string | null; return_notes: string | null; notes: string | null; created_at: string;
}
export interface Zone { id: string; installation_id: string; name: string; notes: string | null; done: boolean; sort: number }
export interface InstallItem {
  id: string; installation_id: string; zone_id: string | null; resource_id: string | null; kind: "item" | "consumable"; label: string; quantity: number;
  unit_cost: number; line_cost: number; loaded: boolean; installed: boolean; returned_ok: number | null; damaged_qty: number; lost_qty: number;
  damage_charge: number; check_notes: string | null; sort: number;
}
export interface InstallPhoto { id: string; installation_id: string; zone_id: string | null; kind: "reference" | "progress" | "final"; path: string; width: number; height: number; caption: string | null; created_at: string }
export interface InstallNote { id: string; installation_id: string; kind: "note" | "incident"; body: string; resolved: boolean; created_at: string }
export interface Vehicle { id: string; name: string; plate: string | null; capacity: string | null; notes: string | null; is_active: boolean }
export interface InstallVehicle { id: string; installation_id: string; vehicle_id: string; driver: string | null; out_at: string; back_at: string }

export const INSTALL_STATUS: Record<InstallStatus, { label: string; tone: "neutral" | "info" | "ok" | "warn" | "danger"; hint: string }> = {
  draft: { label: "Borrador", tone: "neutral", hint: "Aún no aparta inventario ni vehículos." },
  confirmed: { label: "Confirmado", tone: "info", hint: "Los artículos quedan apartados en esas fechas." },
  installing: { label: "Montando", tone: "warn", hint: "La cuadrilla está en el lugar." },
  installed: { label: "Montado", tone: "ok", hint: "Listo para el evento; falta el desmontaje." },
  dismantled: { label: "Desmontado", tone: "ok", hint: "Todo regresó y se revisó." },
  canceled: { label: "Cancelado", tone: "neutral", hint: "No aparta nada." },
};
export const DESIGN_STATUS: Record<Installation["design_status"], { label: string; tone: "neutral" | "info" | "ok" | "warn" | "danger" }> = {
  pending: { label: "Diseño sin aprobar", tone: "neutral" }, approved: { label: "Diseño aprobado", tone: "ok" }, changes: { label: "Pidió cambios", tone: "warn" },
};
export const ZONE_SUGGESTIONS = ["Entrada", "Mesa principal", "Mesa de pastel", "Photobooth", "Centros de mesa", "Altar / ceremonia", "Pista de baile", "Escenario", "Techo y luces", "Baños"];
export const SHIFT_POSITIONS = { setup: "Montaje", teardown: "Desmontaje" } as const;

export const installNumber = (n: number) => `MON-${String(n).padStart(4, "0")}`;
export const designUrl = (token: string) => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/d/${token}`;
/** Aparta inventario en estos estados */
export const holds = (s: InstallStatus) => s === "confirmed" || s === "installing" || s === "installed";

const byWs = <T,>(table: string, wsId: string, order: string, asc = true) => async () =>
  unwrap<T[]>(await supabase.from(table).select("*").eq("workspace_id", wsId).order(order, { ascending: asc }));
export const useInstallations = (wsId: string, enabled = true) => useQuery({ enabled, queryKey: ["installations", wsId], queryFn: byWs<Installation>("installations", wsId, "starts_at") });
export const useVehicles = (wsId: string) => useQuery({ queryKey: ["vehicles", wsId], queryFn: byWs<Vehicle>("vehicles", wsId, "name") });
export const useInstallVehicles = (wsId: string) => useQuery({ queryKey: ["installation-vehicles", wsId], queryFn: byWs<InstallVehicle>("installation_vehicles", wsId, "out_at") });
export const useInstallParts = (id: string) => useQuery({
  queryKey: ["installation-parts", id],
  queryFn: async () => {
    const [z, i, p, n] = await Promise.all([
      supabase.from("installation_zones").select("*").eq("installation_id", id).order("sort").order("name"),
      supabase.from("installation_items").select("*").eq("installation_id", id).order("sort").order("label"),
      supabase.from("installation_photos").select("*").eq("installation_id", id).order("created_at"),
      supabase.from("installation_notes").select("*").eq("installation_id", id).order("created_at", { ascending: false }),
    ]);
    return { zones: unwrap<Zone[]>(z), items: unwrap<InstallItem[]>(i), photos: unwrap<InstallPhoto[]>(p), notes: unwrap<InstallNote[]>(n) };
  },
});

export function useInvalidateInstall() {
  const qc = useQueryClient();
  return () => Promise.all(["installations", "installation-parts", "installation-vehicles", "vehicles", "availability", "resources", "maintenance", "shifts", "shift-assignments"]
    .map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

/** Sube una foto del montaje (2048 px, WebP) y devuelve ruta y medidas. */
export async function uploadInstallPhoto(wsId: string, installationId: string, file: File) {
  const blob = await compressImage(file, 2048, 0.84);
  const bmp = await createImageBitmap(blob);
  const path = `${wsId}/montajes/${installationId}/${crypto.randomUUID()}.webp`;
  const { error } = await supabase.storage.from("event-media").upload(path, blob, { contentType: "image/webp" });
  if (error) throw new Error(error.message.includes("exceeded") ? `${file.name}: la imagen es demasiado pesada.` : `${file.name}: no se pudo subir.`);
  return { path, width: bmp.width, height: bmp.height };
}

/** Avisos del horario: tiempo de montaje insuficiente, desmontaje antes del final, etc. */
export function scheduleWarnings(i: Pick<Installation, "starts_at" | "access_at" | "ready_by" | "event_at" | "setup_minutes">) {
  const w: string[] = [];
  const from = new Date(i.access_at ?? i.starts_at).getTime(), ready = new Date(i.ready_by).getTime();
  const available = Math.round((ready - from) / 60000);
  if (i.setup_minutes && available < i.setup_minutes) {
    w.push(`El tiempo no alcanza: el montaje toma ${minutesText(i.setup_minutes)} y entre la ${i.access_at ? "entrada al local" : "salida"} y la hora de listo hay ${minutesText(Math.max(available, 0))}.`);
  }
  if (i.event_at && new Date(i.event_at).getTime() - ready < 30 * 60000) w.push("Queda menos de media hora entre “listo” y el inicio del evento.");
  return w;
}
export const minutesText = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);
