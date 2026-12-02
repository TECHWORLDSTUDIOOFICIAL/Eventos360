import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { LayoutDashboard, PenTool, Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { workspacePath } from "@/lib/modalities";
import { emptyPlan, normalizePlan, planStats, type FloorPlan } from "@/lib/floorPlan";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { Button, Card, CardHeader, Spinner } from "@/components/ui";
import { FloorPlanEditor } from "./FloorPlanEditor";
import { PlanView } from "./PlanDrawing";
import { useFloorPlan } from "./EventPlan";

/** Plano y montaje de una reserva del salón. */
export function BookingPlan({ booking }: { booking: { id: string; title: string; guests: number | null } }) {
  const { ws, readOnly } = useWorkspace();
  const qc = useQueryClient();
  const saved = useFloorPlan({ booking: booking.id });
  const [open, setOpen] = useState<FloorPlan | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, [saved.isLoading]);
  const plan = useMemo(() => (saved.data ? normalizePlan(saved.data.data) : emptyPlan()), [saved.data]);

  if (saved.isLoading) return <Card><Spinner /></Card>;
  const has = plan.outline.length >= 3 || plan.items.length > 0;
  const st = planStats(plan);
  const people = booking.guests ?? 0;

  async function save(p: FloorPlan) {
    const { error } = await supabase.from("floor_plans").upsert({ workspace_id: ws.id, booking_id: booking.id, data: p }, { onConflict: "booking_id" });
    if (error) return error.message;
    await qc.invalidateQueries({ queryKey: ["floor-plan", null, booking.id] });
    return null;
  }
  const printPath = workspacePath(ws.kind, ws.id, `imprimir/plano?id=${booking.id}`);

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Plano y montaje" description={has ? `${st.tables} mesas · ${st.totalSeats} sillas${people ? ` · ${st.totalSeats >= people ? `alcanza para ${people} invitados` : `faltan ${people - st.totalSeats} sillas para ${people} invitados`}` : ""}` : "Dibuja el espacio a la medida y acomoda mesas, pista, tarima y más."}
        action={<div className="flex gap-2">
          {has && <Link to={printPath}><Button size="sm" variant="secondary" icon={<Printer className="size-4" />}>Imprimir</Button></Link>}
          {!readOnly && <Button size="sm" variant="accent" icon={<PenTool className="size-4" />} onClick={() => setOpen(plan)}>{has ? "Abrir diseñador" : "Diseñar"}</Button>}
        </div>} />
      <div ref={ref} className={has ? "cursor-pointer bg-[#eef0f3]" : ""} onClick={() => has && !readOnly && setOpen(plan)}>
        {has ? <PlanView plan={plan} width={width} height={Math.max(240, Math.min(480, Math.round(width * 0.62)))} />
          : <div className="flex items-center gap-3 px-5 pb-5 text-sm text-muted"><LayoutDashboard className="size-5 shrink-0" />Aún no hay plano para esta reserva.</div>}
      </div>
      {open && <FloorPlanEditor initial={open} title={`Plano · ${booking.title}`} onSave={save} onClose={() => setOpen(null)}
        onPrint={() => window.open(`${import.meta.env.BASE_URL.replace(/\/$/, "")}${printPath}`, "_blank")} targetPeople={people || undefined} targetLabel="invitados" />}
    </Card>
  );
}
