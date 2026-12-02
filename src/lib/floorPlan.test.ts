import { describe, expect, it } from "vitest";
import { chairSpots, convexOverlap, freeSpot, itemPolygon, newItem, normalizePlan, planFromTables, planStats, planWarnings, pointInPolygon, polygonArea, renumber, startOutline, tableSize, type FloorPlan } from "./floorPlan";

const room = (): FloorPlan => ({ v: 1, outline: startOutline("rect", 20, 15), zones: [], items: [] });

describe("lugar", () => {
  it("formas de partida y área", () => {
    expect(polygonArea(startOutline("rect", 20, 15))).toBe(300);
    const l = startOutline("l", 20, 20);
    expect(polygonArea(l)).toBeLessThan(400);
    expect(pointInPolygon({ x: 18, y: 18 }, l)).toBe(false);   // el hueco de la L
    expect(pointInPolygon({ x: 2, y: 18 }, l)).toBe(true);
  });
});

describe("mesas", () => {
  it("las sillas corresponden a la capacidad", () => {
    for (const n of [4, 8, 10, 12]) expect(chairSpots({ ...newItem("round", { x: 0, y: 0 }), seats: n }).length).toBe(n);
    expect(chairSpots({ ...newItem("rect", { x: 0, y: 0 }), seats: 7 }).length).toBe(7);
    expect(chairSpots({ ...newItem("imperial", { x: 0, y: 0 }), seats: 20 }).length).toBe(20);
    expect(chairSpots({ ...newItem("head", { x: 0, y: 0 }), seats: 6 }).every((p) => p.y < 0)).toBe(true);   // un solo lado
    expect(tableSize("round", 10).w).toBe(1.8);
  });
  it("avisa mesas encimadas, fuera del lugar y sobre la piscina", () => {
    const p = room();
    const a = { ...newItem("round", { x: 5, y: 5 }), number: 1 };
    const b = { ...newItem("round", { x: 6, y: 5 }), number: 2 };
    const c = { ...newItem("round", { x: 25, y: 5 }), number: 3 };
    const d = { ...newItem("round", { x: 15, y: 10 }), number: 4 };
    p.items = [a, b, c, d];
    p.zones = [{ id: "z", type: "pool", label: "", shape: "rect", x: 15, y: 10, w: 4, h: 3, rot: 0 }];
    const w = planWarnings(p).map((x) => x.text).join(" | ");
    expect(w).toContain("Mesa 1 y Mesa 2 están encimadas");
    expect(w).toContain("Mesa 3 queda fuera del lugar");
    expect(w).toContain("Mesa 4 está sobre la piscina");
  });
  it("mesas bien separadas no dan avisos", () => {
    const p = room();
    p.items = [{ ...newItem("round", { x: 4, y: 4 }), number: 1 }, { ...newItem("round", { x: 8, y: 4 }), number: 2 }];
    expect(planWarnings(p)).toEqual([]);
  });
  it("encuentra un lugar libre y renumera en orden de lectura", () => {
    const p = room();
    p.items = [{ ...newItem("round", { x: 10, y: 10 }), number: 1 }];
    const probe = newItem("round", { x: 0, y: 0 });
    const at = freeSpot(p, probe);
    expect(convexOverlap(itemPolygon({ ...probe, ...at }, true), itemPolygon(p.items[0]!, true))).toBe(false);
    p.items.push({ ...newItem("round", { x: 3, y: 3 }), number: 9 });
    const r = renumber(p);
    expect(r.items.find((i) => i.x === 3)!.number).toBe(1);
  });
});

describe("compatibilidad", () => {
  it("convierte mesas existentes en un plano y cuenta sillas", () => {
    const p = planFromTables([{ id: "a", name: "Mesa 1", capacity: 10, shape: "round" }, { id: "b", name: "Familia", capacity: 8, shape: "rect" }]);
    expect(p.outline.length).toBe(4);
    expect(p.items.map((i) => i.number)).toEqual([1, 2]);
    expect(p.items[1]!.label).toBe("Familia");
    expect(planStats(p).totalSeats).toBe(18);
  });
  it("normaliza datos dañados sin romperse", () => {
    const p = normalizePlan({ outline: [{ x: "a" }], items: [{ id: "1", kind: "nave" }, { id: "2", kind: "round", x: 1, y: 2, w: 1.8, h: 1.8, seats: 10 }] });
    expect(p.items.length).toBe(1);
    expect(p.outline[0]).toEqual({ x: 0, y: 0 });
    expect(normalizePlan(null).items).toEqual([]);
  });
});
