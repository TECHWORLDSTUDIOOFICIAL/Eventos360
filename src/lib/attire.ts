import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { unwrap } from "./queries";

export type Profile = "dama" | "caballero" | "nino";
export interface Measurement { id: string; customer_id: string; person: string; profile: Profile; measures: Record<string, number>; taken_on: string; notes: string | null; updated_at: string }
export interface Fitting {
  id: string; customer_id: string; rental_id: string | null; garment_sale_id: string | null; kind: "first" | "adjust" | "final"; status: "scheduled" | "done" | "canceled" | "no_show";
  starts_at: string; ends_at: string; notes: string | null; created_at: string;
}
export interface Adjustment {
  id: string; customer_id: string; rental_id: string | null; garment_sale_id: string | null; fitting_id: string | null; resource_id: string | null; garment: string; description: string;
  assignee: string | null; due_on: string | null; status: "pending" | "in_progress" | "done"; cost: number; currency_code: string; done_at: string | null; created_at: string;
}

/** Medidas por tipo de ficha, en centímetros (la talla de zapato va en número). */
export const PROFILES: Record<Profile, { label: string; fields: [string, string][] }> = {
  caballero: { label: "Caballero", fields: [["estatura", "Estatura"], ["pecho", "Pecho"], ["cintura", "Cintura"], ["cadera", "Cadera"], ["hombros", "Hombros"], ["manga", "Largo de manga"],
    ["cuello", "Cuello"], ["largo_saco", "Largo de saco"], ["entrepierna", "Entrepierna"], ["largo_pantalon", "Largo de pantalón"], ["zapato", "Talla de zapato"]] },
  dama: { label: "Dama", fields: [["estatura", "Estatura"], ["busto", "Busto"], ["bajo_busto", "Bajo busto"], ["cintura", "Cintura"], ["cadera", "Cadera"], ["hombros", "Hombros"],
    ["talle", "Largo de talle"], ["brazo", "Contorno de brazo"], ["largo_falda", "Cintura al piso (con tacón)"], ["zapato", "Talla de zapato"]] },
  nino: { label: "Niño o niña", fields: [["estatura", "Estatura"], ["pecho", "Pecho"], ["cintura", "Cintura"], ["hombros", "Hombros"], ["manga", "Largo de manga"],
    ["largo_total", "Hombro al piso"], ["zapato", "Talla de zapato"]] },
};
export const FITTING_KIND: Record<Fitting["kind"], string> = { first: "Primera prueba", adjust: "Prueba de ajustes", final: "Prueba final" };
export const FITTING_STATUS: Record<Fitting["status"], { label: string; tone: "neutral" | "info" | "ok" | "warn" | "danger" }> = {
  scheduled: { label: "Agendada", tone: "info" }, done: { label: "Realizada", tone: "ok" }, canceled: { label: "Cancelada", tone: "neutral" }, no_show: { label: "No llegó", tone: "danger" },
};
export const ADJ_STATUS: Record<Adjustment["status"], { label: string; tone: "neutral" | "info" | "ok" | "warn" | "danger" }> = {
  pending: { label: "Pendiente", tone: "warn" }, in_progress: { label: "En sastrería", tone: "info" }, done: { label: "Listo", tone: "ok" },
};
export const ADJ_SUGGESTIONS = ["Subir ruedo", "Bajar ruedo", "Ajustar cintura", "Soltar cintura", "Acortar mangas", "Alargar mangas", "Ajustar costados", "Entallar saco", "Ajustar tirantes", "Cambiar botón"];

const byWs = <T,>(table: string, wsId: string, order: string, asc = true) => async () =>
  unwrap<T[]>(await supabase.from(table).select("*").eq("workspace_id", wsId).order(order, { ascending: asc }));
export const useMeasurements = (wsId: string) => useQuery({ queryKey: ["measurements", wsId], queryFn: byWs<Measurement>("customer_measurements", wsId, "updated_at", false) });
export const useFittings = (wsId: string, enabled = true) => useQuery({ enabled, queryKey: ["fittings", wsId], queryFn: byWs<Fitting>("fittings", wsId, "starts_at") });
export const useAdjustments = (wsId: string, enabled = true) => useQuery({ enabled, queryKey: ["adjustments", wsId], queryFn: byWs<Adjustment>("fitting_adjustments", wsId, "created_at") });

export function useInvalidateAttire() {
  const qc = useQueryClient();
  return () => Promise.all(["measurements", "fittings", "adjustments"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}
