import type { MemberRole, SubscriptionStatus, WorkspaceKind } from "./types";

export interface ModalityMeta {
  kind: WorkspaceKind;
  product: string;
  short: string;
  prefix: string;           // prefijo de ruta
  tagline: string;
  audience: string;
}

export const MODALITIES: Record<WorkspaceKind, ModalityMeta> = {
  personal: {
    kind: "personal",
    product: "Eventos360 Personal",
    short: "Personal",
    prefix: "/p",
    tagline: "Organiza tu propio evento. Administra invitados, invitaciones, presupuesto, mesas y cada detalle de tu celebración.",
    audience: "Bodas, quinceaños, cumpleaños, graduaciones y celebraciones familiares.",
  },
  professional: {
    kind: "professional",
    product: "Eventos360 Profesional",
    short: "Profesional",
    prefix: "/pro",
    tagline: "Para organizadores independientes que gestionan clientes, cotizaciones, contratos y múltiples eventos.",
    audience: "Wedding planners, organizadores de bodas y quinceaños, coordinadores de eventos sociales y planificadores corporativos.",
  },
  business: {
    kind: "business",
    product: "Eventos360 Business",
    short: "Business",
    prefix: "/b",
    tagline: "Para empresas especializadas en servicios para eventos. Administra inventario, reservaciones, operaciones, personal y finanzas con herramientas diseñadas para tu rubro.",
    audience: "Salones, catering, decoración, alquiler de mobiliario, fotografía, vestuario, sonido, floristería y más.",
  },
};

export const workspacePath = (kind: WorkspaceKind, id: string, sub = "") =>
  `${MODALITIES[kind].prefix}/${id}${sub ? `/${sub}` : ""}`;

export const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trialing: "Prueba",
  active: "Activa",
  past_due: "Vencida (en gracia)",
  suspended: "Suspendida",
  canceled: "Cancelada",
};

export const STATUS_TONE: Record<SubscriptionStatus, "ok" | "warn" | "danger" | "neutral"> = {
  trialing: "ok",
  active: "ok",
  past_due: "warn",
  suspended: "danger",
  canceled: "neutral",
};

export const ROLE_LABEL: Record<MemberRole, string> = {
  owner: "Propietario",
  admin: "Administrador",
  manager: "Coordinador",
  staff: "Personal",
  viewer: "Solo lectura",
  collaborator: "Colaborador",
};
