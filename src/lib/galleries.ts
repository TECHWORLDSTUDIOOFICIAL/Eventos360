import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { unwrap } from "./queries";
import type { Adjust } from "./photo";

export interface Gallery {
  id: string; workspace_id: string; title: string; customer_id: string | null; event_id: string | null; status: "draft" | "published" | "expired" | "deleting";
  message: string | null; token: string; pin: string | null; allow_download: boolean; allow_prints: boolean; watermark: boolean; selection_limit: number | null; expiry_days: number;
  due_date: string | null; links: GalleryLink[]; cover_photo_id: string | null; published_at: string | null; expires_at: string | null; views: number; downloads: number;
  submitted_at: string | null; submitted_by: string | null; photos_count: number; bytes_total: number; created_at: string;
}
export interface GalleryLink { label: string; url: string; kind: string }
export interface GalleryPhoto {
  id: string; gallery_id: string; section: string | null; file_name: string; width: number; height: number; bytes: number;
  has_original: boolean; edit: Partial<Adjust> | null; version: number; sort: number; created_at: string;
}
export interface Favorite { id: string; gallery_id: string; photo_id: string; visitor: string; created_at: string }
export interface Comment { id: string; gallery_id: string; photo_id: string; visitor: string; body: string; created_at: string }
export interface PhotoStyle { id: string; name: string; params: Partial<Adjust> }

export const GALLERY_STATUS: Record<Gallery["status"], { label: string; tone: "neutral" | "info" | "ok" | "warn" | "danger" }> = {
  draft: { label: "Borrador", tone: "neutral" }, published: { label: "Entregada", tone: "ok" }, expired: { label: "Vencida", tone: "danger" }, deleting: { label: "Eliminando…", tone: "warn" },
};
export const LINK_KINDS: Record<string, { label: string; match: RegExp }> = {
  drive: { label: "Google Drive", match: /drive\.google\.com|docs\.google\.com/i },
  youtube: { label: "YouTube", match: /youtube\.com|youtu\.be/i },
  vimeo: { label: "Vimeo", match: /vimeo\.com/i },
  dropbox: { label: "Dropbox", match: /dropbox\.com/i },
  wetransfer: { label: "WeTransfer", match: /wetransfer\.com|we\.tl/i },
  onedrive: { label: "OneDrive", match: /onedrive|1drv\.ms|sharepoint\.com/i },
  otro: { label: "Enlace", match: /./ },
};
export const linkKind = (url: string) => Object.entries(LINK_KINDS).find(([, v]) => v.match.test(url))?.[0] ?? "otro";

const BUCKET = "galleries";
export const photoPath = (p: Pick<GalleryPhoto, "id" | "gallery_id">, wsId: string, kind: "full" | "thumb" | "orig" = "full") =>
  `${wsId}/${p.gallery_id}/${kind === "thumb" ? "t/" : kind === "orig" ? "o/" : ""}${p.id}.jpg`;
export const galleryUrl = (path: string, v = 1) => `${supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl}?v=${v}`;
export const publicGalleryLink = (token: string) => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/g/${token}`;
export const uploadFile = async (path: string, blob: Blob) => {
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: true, cacheControl: "3600" });
  if (error) throw new Error(error.message.includes("exceeded") || error.message.includes("size") ? "La foto es demasiado grande." : error.message);
};
export const removeFiles = (paths: string[]) => supabase.storage.from(BUCKET).remove(paths);

export const useGalleries = (wsId: string) =>
  useQuery({ queryKey: ["galleries", wsId], queryFn: async () => unwrap<Gallery[]>(await supabase.from("galleries").select("*").eq("workspace_id", wsId).order("created_at", { ascending: false })) });
export const useGalleryPhotos = (galleryId: string) =>
  useQuery({ queryKey: ["gallery-photos", galleryId], queryFn: async () => unwrap<GalleryPhoto[]>(await supabase.from("gallery_photos").select("*").eq("gallery_id", galleryId).order("section", { nullsFirst: true }).order("sort").order("created_at")) });
export const useGalleryFeedback = (galleryId: string) =>
  useQuery({
    queryKey: ["gallery-feedback", galleryId],
    queryFn: async () => {
      const [f, c] = await Promise.all([
        supabase.from("gallery_favorites").select("*").eq("gallery_id", galleryId).order("created_at"),
        supabase.from("gallery_comments").select("*").eq("gallery_id", galleryId).order("created_at"),
      ]);
      return { favorites: unwrap<Favorite[]>(f), comments: unwrap<Comment[]>(c) };
    },
  });
export const useGalleryStorage = (wsId: string) =>
  useQuery({ queryKey: ["gallery-storage", wsId], queryFn: async () => unwrap<{ used_bytes: number; limit_mb: number | null }>(await supabase.rpc("gallery_storage", { p_ws: wsId })) });
export const usePhotoStyles = (wsId: string) =>
  useQuery({ queryKey: ["photo-styles", wsId], queryFn: async () => unwrap<PhotoStyle[]>(await supabase.from("photo_styles").select("id, name, params").eq("workspace_id", wsId).order("name")) });

export function useInvalidateGalleries() {
  const qc = useQueryClient();
  return () => Promise.all(["galleries", "gallery-photos", "gallery-feedback", "gallery-storage", "photo-styles"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

/** Tamaños en unidades decimales (1 GB = 1000 MB), como se anuncian los planes. */
export const bytesText = (b: number) => (b >= 1e9 ? `${(b / 1e9).toLocaleString("es-NI", { maximumFractionDigits: 2 })} GB` : `${Math.max(0.1, b / 1e6).toLocaleString("es-NI", { maximumFractionDigits: 1 })} MB`);
/** Días/horas que faltan para que venza. */
export function remaining(expires: string | null) {
  if (!expires) return null;
  const ms = new Date(expires).getTime() - Date.now();
  if (ms <= 0) return "vencida";
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5);
  return d > 0 ? `${d} ${d === 1 ? "día" : "días"}${h ? ` y ${h} h` : ""}` : `${h} h`;
}
