import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/queries";
import { formatDate } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { PrintLayout, Sheet } from "@/components/PrintLayout";
import { Spinner } from "@/components/ui";
import { useFloorPlan } from "@/components/floorplan/EventPlan";
import { PlanView } from "@/components/floorplan/PlanDrawing";
import { catalog, isTable, itemName, normalizePlan, planStats, zoneInfo } from "@/lib/floorPlan";

/** Plano del montaje de una reserva (carta horizontal). */
export default function PrintBookingPlan({ id }: { id: string }) {
  const { ws, region } = useWorkspace();
  const booking = useQuery({
    queryKey: ["booking-print-plan", id],
    queryFn: async () => unwrap<{ title: string; starts_at: string; guests: number | null; venues: { name: string } | null }>(await supabase.from("bookings").select("title, starts_at, guests, venues(name)").eq("id", id).single()),
  });
  const saved = useFloorPlan({ booking: id });
  if (booking.isLoading || saved.isLoading) return <Spinner />;
  const b = booking.data;
  const plan = normalizePlan(saved.data?.data ?? null);
  const st = planStats(plan);
  const tables = plan.items.filter((i) => isTable(i.kind)).sort((a, b2) => (a.number ?? 0) - (b2.number ?? 0));
  const legend = [...new Set([...plan.zones.map((z) => `z:${z.type}`), ...plan.items.filter((i) => !isTable(i.kind)).map((i) => `i:${i.kind}`)])];
  return (
    <PrintLayout title="Imprimir plano" backTo={workspacePath(ws.kind, ws.id, `m/bookings/${id}`)} paper="letter-landscape">
      <Sheet paper="letter-landscape" className="px-8 py-6 print:p-0">
        <header className="mb-3 flex items-end justify-between border-b-2 border-ink pb-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">Plano · {st.tables} mesas · {st.totalSeats} sillas{b?.guests ? ` · ${b.guests} invitados` : ""}</div>
            <h1 className="font-display text-2xl font-semibold">{b?.title}</h1>
          </div>
          <div className="text-right text-xs text-ink-soft">{b ? formatDate(b.starts_at, { timeZone: region.timezone, locale: region.locale }) : ""}{b?.venues?.name ? ` · ${b.venues.name}` : ""}</div>
        </header>
        {plan.outline.length >= 3 || plan.items.length ? (
          <div className="mx-auto overflow-hidden rounded-lg border border-line" style={{ width: "min(100%, 8.6in)" }}><PlanView plan={plan} width={825} height={520} /></div>
        ) : <p className="py-10 text-center text-sm text-muted">Esta reserva aún no tiene plano.</p>}
        {legend.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
            {legend.map((k) => { const [t, v] = k.split(":") as ["z" | "i", string]; const z = t === "z" ? zoneInfo(v as never) : null; const c = t === "i" ? catalog(v as never) : null;
              return <span key={k} className="inline-flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm border" style={{ background: z?.fill ?? c?.color, borderColor: z?.stroke ?? "#555" }} />{z?.label ?? c?.label}</span>; })}
          </div>
        )}
        {tables.length > 0 && <p className="mt-2 text-[11px] text-muted">{tables.map((t) => `${itemName(t)}: ${t.seats}`).join(" · ")}</p>}
      </Sheet>
    </PrintLayout>
  );
}
