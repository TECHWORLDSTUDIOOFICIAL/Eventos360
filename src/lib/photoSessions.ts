import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { unwrap } from "./queries";

export interface PhotoSession {
  id: string; number: number; customer_id: string; event_id: string | null; gallery_id: string | null; minisession_id: string | null; kind: string; title: string;
  status: "scheduled" | "done" | "canceled" | "no_show"; starts_at: string; ends_at: string; location: string | null; map_url: string | null;
  price: number; currency_code: string; client_notes: string | null; notes: string | null; created_at: string;
}
export interface Shot { id: string; session_id: string; label: string; done: boolean; sort: number }
export interface Gear { id: string; session_id: string; resource_id: string | null; label: string; packed: boolean; returned: boolean; sort: number }
export interface Campaign {
  id: string; title: string; kind: string; description: string | null; includes: string | null; location: string | null; map_url: string | null; cover_path: string | null;
  price: number; currency_code: string; slot_minutes: number; break_minutes: number; is_published: boolean; token: string; created_at: string;
}
export interface CampaignDay { id: string; campaign_id: string; day: string; start_time: string; end_time: string }
export interface Album { id: string; title: string; category: string | null; description: string | null; sort: number; is_public: boolean; created_at: string }
export interface PortfolioPhoto { id: string; album_id: string; path: string; width: number; height: number; sort: number; created_at: string }
export interface PrintProduct { id: string; name: string; price: number; cost: number; currency_code: string; is_active: boolean; sort: number }
export interface PrintOrder {
  id: string; number: number; gallery_id: string | null; gallery_title: string | null; customer_name: string; phone: string | null; notes: string | null;
  status: string; currency_code: string; subtotal: number; cost_total: number; created_at: string;
}
export interface PrintItem { id: string; order_id: string; photo_id: string | null; file_name: string; thumb_path: string | null; product_name: string; unit_price: number; quantity: number; line_total: number }

export const SESSION_KINDS: Record<string, string> = {
  preboda: "Preboda", boda: "Boda", quince: "Quince años", familia: "Familia", maternidad: "Maternidad", recien_nacido: "Recién nacido", infantil: "Infantil",
  graduacion: "Graduación", producto: "Producto", corporativo: "Corporativo", retrato: "Retrato", evento: "Evento", otro: "Otro",
};
export const SESSION_STATUS: Record<PhotoSession["status"], { label: string; tone: "neutral" | "info" | "ok" | "warn" | "danger" }> = {
  scheduled: { label: "Agendada", tone: "info" }, done: { label: "Realizada", tone: "ok" }, canceled: { label: "Cancelada", tone: "neutral" }, no_show: { label: "No llegó", tone: "danger" },
};
export const PRINT_STATUS: Record<string, { label: string; tone: "neutral" | "info" | "ok" | "warn" | "danger" }> = {
  new: { label: "Nuevo", tone: "warn" }, confirmed: { label: "Confirmado", tone: "info" }, paid: { label: "Pagado", tone: "info" },
  printed: { label: "Impreso", tone: "ok" }, delivered: { label: "Entregado", tone: "ok" }, canceled: { label: "Cancelado", tone: "neutral" },
};

/** Listas de tomas sugeridas por tipo de sesión (se pueden editar). */
export const SHOT_TEMPLATES: Record<string, string[]> = {
  boda: ["Detalles: anillos, invitación, zapatos, perfume", "Vestido colgado", "Novia arreglándose", "Novio arreglándose", "Primer vistazo", "Llegada de la novia",
    "Entrada al altar", "Votos e intercambio de anillos", "Primer beso", "Salida de los novios", "Retratos de pareja", "Fotos con padres", "Fotos con padrinos",
    "Grupo familiar completo", "Decoración y mesas antes de que entren", "Pastel", "Primer baile", "Brindis", "Lanzamiento del ramo", "Fiesta y baile"],
  quince: ["Detalles: vestido, zapatillas, corona, joyería", "Arreglo y maquillaje", "Retratos con el vestido", "Entrada al salón", "Vals con papá", "Vals con chambelanes",
    "Cambio de zapatilla", "Última muñeca", "Brindis", "Fotos con familia", "Fotos con amigos", "Pastel y apagar velas", "Fiesta"],
  preboda: ["Caminando de la mano", "Retrato cercano", "Risa natural", "Detalle del anillo", "Silueta al atardecer", "Foto con mascota (si llevan)", "Cambio de ropa"],
  familia: ["Grupo completo", "Padres solos", "Cada hijo solo", "Hermanos juntos", "Abrazo grupal", "Juego o caminata (natural)", "Detalle de manos"],
  maternidad: ["Perfil de la pancita", "Manos sobre la pancita", "Con la pareja", "Con hermanos mayores", "Ecografía o zapatitos", "Vestido o tela al viento"],
  recien_nacido: ["Bebé dormido envuelto", "Detalle de pies y manos", "Con mamá", "Con papá", "Con hermanos", "Ambientación (canasta o cama)"],
  producto: ["Fondo blanco: frente", "Fondo blanco: 45°", "Detalle de textura", "En uso (estilo de vida)", "Empaque", "Grupo de productos"],
  graduacion: ["Con toga y birrete", "Con el diploma", "Lanzamiento del birrete", "Con familia", "Con compañeros", "Frente a la institución"],
  corporativo: ["Retrato individual fondo neutro", "Retrato en el puesto de trabajo", "Foto de equipo", "Instalaciones", "Reunión natural"],
};

const list = <T,>(table: string, wsId: string, order: string, asc = true) => async () => unwrap<T[]>(await supabase.from(table).select("*").eq("workspace_id", wsId).order(order, { ascending: asc }));
export const usePhotoSessions = (wsId: string, enabled = true) => useQuery({ enabled, queryKey: ["photo-sessions", wsId], queryFn: list<PhotoSession>("photo_sessions", wsId, "starts_at") });
export const useSessionParts = (sessionId: string) => useQuery({
  queryKey: ["session-parts", sessionId],
  queryFn: async () => {
    const [s, g] = await Promise.all([
      supabase.from("session_shots").select("*").eq("session_id", sessionId).order("sort").order("id"),
      supabase.from("session_gear").select("*").eq("session_id", sessionId).order("sort").order("id"),
    ]);
    return { shots: unwrap<Shot[]>(s), gear: unwrap<Gear[]>(g) };
  },
});
export const useCampaigns = (wsId: string) => useQuery({ queryKey: ["mini-campaigns", wsId], queryFn: list<Campaign>("minisession_campaigns", wsId, "created_at", false) });
export const useCampaignDays = (wsId: string) => useQuery({ queryKey: ["mini-days", wsId], queryFn: list<CampaignDay>("minisession_days", wsId, "day") });
export const useAlbums = (wsId: string) => useQuery({ queryKey: ["portfolio-albums", wsId], queryFn: list<Album>("portfolio_albums", wsId, "sort") });
export const usePortfolioPhotos = (wsId: string) => useQuery({ queryKey: ["portfolio-photos", wsId], queryFn: list<PortfolioPhoto>("portfolio_photos", wsId, "sort") });
export const usePrintProducts = (wsId: string, enabled = true) => useQuery({ enabled, queryKey: ["print-products", wsId], queryFn: list<PrintProduct>("print_products", wsId, "sort") });
export const usePrintOrders = (wsId: string, enabled = true) => useQuery({ enabled, queryKey: ["print-orders", wsId], queryFn: list<PrintOrder>("print_orders", wsId, "created_at", false) });
export const usePrintItems = (wsId: string) => useQuery({ queryKey: ["print-items", wsId], queryFn: list<PrintItem>("print_order_items", wsId, "id") });

export function useInvalidatePhoto() {
  const qc = useQueryClient();
  return () => Promise.all(["photo-sessions", "session-parts", "mini-campaigns", "mini-days", "portfolio-albums", "portfolio-photos", "print-products", "print-orders", "print-items"]
    .map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

const base = () => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}`;
export const minisessionUrl = (token: string) => `${base()}/s/${token}`;
export const portfolioUrl = (token: string) => `${base()}/f/${token}`;
