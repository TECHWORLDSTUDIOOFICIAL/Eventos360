import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutDashboard, PenTool, Printer } from "lucide-react";
import { Link } from "react-router";
import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/queries";
import { workspacePath } from "@/lib/modalities";
import { guestName, guestSeats, useEventTables, useGuestGroups, useGuests, type EventRow, type EventTable } from "@/lib/events";
import { emptyPlan, freeSpot, isTable, normalizePlan, planFromTables, planStats, round2, tableSize, type FloorPlan, type Item, type TableKind } from "@/lib/floorPlan";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { Button, Card, EmptyState, Spinner } from "@/components/ui";
import { FloorPlanEditor, type PlanGuest } from "./FloorPlanEditor";
import { PlanView, type Occupancy } from "./PlanDrawing";

export const useFloorPlan = (key: { event?: string; booking?: string }) =>
  useQuery({
    queryKey: ["floor-plan", key.event ?? null, key.booking ?? null],
    enabled: !!(key.event || key.booking),
    queryFn: async () => {
      const q = supabase.from("floor_plans").select("data, updated_at");
      const r = key.event ? await q.eq("event_id", key.event).maybeSingle() : await q.eq("booking_id", key.booking!).maybeSingle();
      return unwrap<{ data: unknown; updated_at: string } | null>(r);
    },
  });

/**
 * Une el plano guardado con las mesas del evento (la lista es la verdad para nombre y sillas):
 * quita del plano las mesas borradas, actualiza sillas y ubica las mesas nuevas en un lugar libre.
 */
export function mergePlan(saved: unknown | null, tables: EventTable[]): FloorPlan {
  if (!saved) return tables.length ? planFromTables(tables) : emptyPlan();
  let plan = normalizePlan(saved);
  const byId = new Map(tables.map((t) => [t.id, t]));
  const items: Item[] = [];
  for (const it of plan.items) {
    if (!isTable(it.kind)) { items.push(it); continue; }
    const t = byId.get(it.id);
    if (!t) continue;
    const num = t.name.trim().match(/^mesa\s*(\d+)$/i);
    const label = num ? undefined : t.name;
    const kind: TableKind = t.shape === "round" ? "round" : it.kind === "round" ? "rect" : (it.kind as TableKind);
    const seats = t.capacity;
    items.push({ ...it, kind, seats, label, number: num ? Number(num[1]) : it.number, ...(seats !== it.seats || kind !== it.kind ? tableSize(kind, seats) : {}) });
  }
  plan = { ...plan, items };
  const known = new Set(items.map((i) => i.id));
  for (const t of tables) {
    if (known.has(t.id)) continue;
    const kind: TableKind = t.shape === "round" ? "round" : "rect";
    const num = t.name.match(/^mesa\s*(\d+)$/i);
    const probe: Item = { id: t.id, kind, x: 0, y: 0, rot: 0, seats: t.capacity, number: num ? Number(num[1]) : undefined, label: num ? undefined : t.name, ...tableSize(kind, t.capacity) };
    const at = freeSpot(plan, probe);
    plan = { ...plan, items: [...plan.items, { ...probe, x: round2(at.x), y: round2(at.y) }] };
  }
  return plan;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, w] as const;
}

/** Plano del evento: vista previa + diseñador. */
export function EventPlan({ event }: { event: EventRow }) {
  const { ws, readOnly } = useWorkspace();
  const qc = useQueryClient();
  const { data: tables, isLoading: lt } = useEventTables(event.id);
  const { data: guests } = useGuests(event.id);
  const { data: groups } = useGuestGroups(event.id);
  const saved = useFloorPlan({ event: event.id });
  const [open, setOpen] = useState<FloorPlan | null>(null);
  const [ref, width] = useWidth();

  const plan = useMemo(() => (saved.isLoading || lt ? null : mergePlan(saved.data?.data ?? null, tables ?? [])), [saved.data, saved.isLoading, tables, lt]);
  const active = (guests ?? []).filter((g) => g.status !== "declined");
  const planGuests: PlanGuest[] = active.map((g) => ({ id: g.id, name: guestName(g), seats: guestSeats(g), table_id: g.table_id, group: groups?.find((x) => x.id === g.group_id)?.name ?? null }));
  const occupancy = useMemo(() => {
    const m = new Map<string, Occupancy>();
    for (const t of tables ?? []) m.set(t.id, { used: 0, cap: t.capacity });
    for (const g of active) if (g.table_id && m.has(g.table_id)) m.get(g.table_id)!.used += guestSeats(g);
    return m;
  }, [tables, active]);

  if (!plan) return <Spinner />;
  const has = plan.outline.length >= 3 || plan.items.length > 0;
  const st = planStats(plan);
  const people = planGuests.reduce((s, g) => s + g.seats, 0);
  const h = Math.max(260, Math.min(560, Math.round(width * 0.68)));

  async function save(p: FloorPlan) {
    const { error } = await supabase.rpc("save_event_plan", { p_event: event.id, p_data: p });
    if (error) return error.message;
    await Promise.all([qc.invalidateQueries({ queryKey: ["event-tables", event.id] }), qc.invalidateQueries({ queryKey: ["floor-plan", event.id, null] })]);
    return null;
  }
  async function assign(guestId: string, tableId: string | null) {
    const { error } = await supabase.from("guests").update({ table_id: tableId }).eq("id", guestId);
    if (error) return error.message;
    await qc.invalidateQueries({ queryKey: ["guests", event.id] });
    return null;
  }

  return (
    <>
      <Card className="overflow-hidden">
        {has ? <>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
            <div className="min-w-0 flex-1 text-sm"><b>{st.tables} mesas · {st.totalSeats} sillas</b>{st.area > 0 && <span className="text-muted"> · {Math.round(st.area)} m²</span>}
              {people > 0 && <span className={st.totalSeats >= people ? "text-ok" : "text-warn"}> · {st.totalSeats >= people ? `alcanza para ${people} personas` : `faltan ${people - st.totalSeats} sillas`}</span>}</div>
            <Link to={workspacePath(ws.kind, ws.id, `imprimir/mesas?evento=${event.id}`)}><Button size="sm" variant="secondary" icon={<Printer className="size-4" />}>Imprimir</Button></Link>
            {!readOnly && <Button size="sm" variant="accent" icon={<PenTool className="size-4" />} onClick={() => setOpen(plan)}>Abrir diseñador</Button>}
          </div>
          <div ref={ref} className="cursor-pointer bg-[#eef0f3]" onClick={() => !readOnly && setOpen(plan)} title={readOnly ? undefined : "Abrir diseñador"}>
            <PlanView plan={plan} width={width} height={h} occupancy={occupancy} />
          </div>
        </> : (
          <div ref={ref}>
            <EmptyState icon={<LayoutDashboard className="size-6" />} title="Diseña el lugar de tu evento"
              action={!readOnly && <Button variant="accent" icon={<PenTool className="size-4" />} onClick={() => setOpen(plan)}>Empezar</Button>}>
              En 3 pasos: dibuja la forma del lugar (aunque sea irregular, con piscina o jardín), acomoda las mesas y sienta a tus invitados. Funciona también en el celular.
            </EmptyState>
          </div>
        )}
      </Card>
      {open && (
        <FloorPlanEditor initial={open} title={`Plano · ${event.name}`} onSave={save} onClose={() => setOpen(null)}
          onPrint={() => window.open(`${import.meta.env.BASE_URL.replace(/\/$/, "")}${workspacePath(ws.kind, ws.id, `imprimir/mesas?evento=${event.id}`)}`, "_blank")}
          guests={planGuests} onAssign={assign} targetLabel="personas invitadas" />
      )}
    </>
  );
}
