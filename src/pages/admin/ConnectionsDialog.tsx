import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/queries";
import { DEFAULT_LOCALE, DEFAULT_TIMEZONE } from "@/lib/format";
import { Dialog, EmptyState, Spinner } from "@/components/ui";
import { DeviceLine } from "./accountType";

interface Conn { id: number; user_id: string; username: string; full_name: string; label: string; kind: "phone" | "tablet" | "desktop"; started_at: string; last_seen_at: string }

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(DEFAULT_LOCALE, { timeZone: DEFAULT_TIMEZONE, ...o });
const dayKey = fmt({ year: "numeric", month: "2-digit", day: "2-digit" });
const dayLabel = fmt({ weekday: "long", day: "numeric", month: "long" });
const hour = fmt({ hour: "numeric", minute: "2-digit" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function duration(a: string, b: string) {
  const m = Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim();
}

/** Historial de conexiones de los últimos 7 días: de un usuario o de todos los usuarios de una cuenta. */
export function ConnectionsDialog({ title, userId, workspaceId, onClose }: { title: string; userId?: string; workspaceId?: string; onClose: () => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-connections", userId ?? null, workspaceId ?? null],
    queryFn: async () => unwrap<Conn[]>(await supabase.rpc("admin_connections", { p_user: userId ?? null, p_workspace_id: workspaceId ?? null })),
  });
  const rows = data ?? [];
  const days = new Map<string, Conn[]>();
  for (const c of rows) { const k = dayKey.format(new Date(c.started_at)); days.set(k, [...(days.get(k) ?? []), c]); }
  const devices = new Set(rows.map((c) => c.label)).size;
  const people = new Set(rows.map((c) => c.user_id)).size;
  const today = dayKey.format(new Date()); const yesterday = dayKey.format(new Date(Date.now() - 864e5));

  return (
    <Dialog open onClose={onClose} title={title} wide>
      {isLoading ? <Spinner /> : error ? <p className="text-sm text-danger">{(error as Error).message}</p> : !rows.length ? (
        <EmptyState icon={<History className="size-6" />} title="Sin conexiones en los últimos 7 días">El historial se guarda desde que se activó esta función y conserva solo los últimos 7 días.</EmptyState>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-muted">
            <b className="text-ink">{rows.length}</b> {rows.length === 1 ? "conexión" : "conexiones"} desde <b className="text-ink">{devices}</b> {devices === 1 ? "dispositivo" : "dispositivos"}
            {workspaceId && people > 1 ? <> · {people} usuarios</> : null} en los últimos 7 días. Una conexión es un periodo de uso continuo; si pasan más de 30 minutos sin usar el sistema, la siguiente cuenta como nueva.
          </p>
          {[...days.entries()].map(([k, list]) => (
            <section key={k}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
                {k === today ? "Hoy" : k === yesterday ? "Ayer" : cap(dayLabel.format(new Date(list[0]!.started_at)))}
              </h3>
              <ul className="divide-y divide-line rounded-2xl border border-line">
                {list.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
                    <span className="w-36 shrink-0 font-medium tabular-nums">{hour.format(new Date(c.started_at))} – {hour.format(new Date(c.last_seen_at))}</span>
                    <DeviceLine d={c} className="min-w-0 flex-1 text-sm text-ink" />
                    {workspaceId && <span className="text-xs text-muted">@{c.username}</span>}
                    <span className="text-xs text-muted">{duration(c.started_at, c.last_seen_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}
