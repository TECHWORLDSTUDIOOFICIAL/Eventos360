// Página de prueba del diseñador de planos (solo en desarrollo: /dev/plano). No guarda nada.
import { useState } from "react";
import { FloorPlanEditor, type PlanGuest } from "@/components/floorplan/FloorPlanEditor";
import { emptyPlan, planFromTables } from "@/lib/floorPlan";

const GUESTS: PlanGuest[] = Array.from({ length: 18 }, (_, i) => ({ id: `g${i}`, name: ["Ana López", "Carlos Ruiz", "María Pérez", "José Mena", "Lucía Castro", "Pedro Díaz"][i % 6]! + ` ${i + 1}`, seats: (i % 3) + 1, table_id: null, group: i % 2 ? "Familia novia" : "Amigos" }));

export default function PlanPlayground() {
  const params = new URLSearchParams(location.search);
  const [guests, setGuests] = useState(GUESTS);
  const [open, setOpen] = useState(true);
  const initial = params.get("vacio") ? emptyPlan() : planFromTables(Array.from({ length: 6 }, (_, i) => ({ id: crypto.randomUUID(), name: `Mesa ${i + 1}`, capacity: 10, shape: "round" })));
  if (!open) return <button onClick={() => setOpen(true)}>Abrir</button>;
  return <FloorPlanEditor initial={initial} title="Plano de prueba" onClose={() => setOpen(false)}
    onSave={async () => { (window as unknown as { __saves: number }).__saves = ((window as unknown as { __saves?: number }).__saves ?? 0) + 1; return null; }}
    guests={params.get("sin-invitados") ? undefined : guests} targetPeople={params.get("sin-invitados") ? 120 : undefined}
    onAssign={async (gid, tid) => { setGuests((g) => g.map((x) => (x.id === gid ? { ...x, table_id: tid } : x))); return null; }} />;
}
