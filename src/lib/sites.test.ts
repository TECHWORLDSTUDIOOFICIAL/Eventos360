import { describe, expect, it } from "vitest";
import { formatPhone, cartTotals, defaultContent, finalPrice, hasDiscount, newItem, normalizeContent, sectionVisible, slugify, whatsappMessage, type SiteBusiness } from "./sites";

const biz: SiteBusiness = { name: "Aurora", phone: "88881234", email: null, address: null, logo_path: null, currency: "NIO", tax_rate: 15, locale: "es-NI" };

describe("precios", () => {
  it("descuento en porcentaje y en monto", () => {
    expect(finalPrice({ price: 4500, discountType: "pct", discount: 15 })).toBe(3825);
    expect(finalPrice({ price: 6800, discountType: "amount", discount: 800 })).toBe(6000);
    expect(finalPrice({ price: 100, discountType: "amount", discount: 500 })).toBe(0);
    expect(finalPrice({ price: null, discountType: "pct", discount: 10 })).toBeNull();
    expect(hasDiscount({ ...newItem(), price: 100, discountType: "pct", discount: 0 })).toBe(false);
  });
  it("totales: IVA solo en los precios + IVA; los de consultar no suman", () => {
    const a = { ...newItem(), name: "A", price: 1000, tax: "plus" as const };
    const b = { ...newItem(), name: "B", price: 1150, tax: "included" as const };
    const c = { ...newItem(), name: "C", price: null };
    const t = cartTotals([{ item: a, qty: 2 }, { item: b, qty: 1 }, { item: c, qty: 3 }], 15);
    expect(t).toEqual({ subtotal: 3150, tax: 300, total: 3450, priced: 2, unpriced: 1 });
  });
});

describe("mensaje de WhatsApp", () => {
  it("lista lo elegido, totales y los datos del evento", () => {
    const item = { ...newItem(), name: "Árbol", price: 4500, discountType: "pct" as const, discount: 15, unit: "por evento" };
    const msg = whatsappMessage(biz, [{ item, qty: 2 }], { name: "María", eventType: "Boda", date: "2026-12-19", guests: "80", place: "", message: "" });
    expect(msg).toContain("2 × Árbol");
    expect(msg).toContain("IVA (15%)");
    expect(msg).toContain("Nombre: María");
    expect(msg).toContain("Invitados: 80");
    expect(msg).toMatch(/sábado, 19 de diciembre de 2026/);
    expect(msg).not.toContain("Lugar:");
  });
});

describe("direcciones y secciones", () => {
  it("convierte el nombre en una dirección válida", () => {
    expect(slugify("Decoraciones Ñandú & Co.")).toBe("decoraciones-nandu-y-co");
    expect(slugify("  --El  Roble-- ")).toBe("el-roble");
  });
  it("las secciones vacías no se muestran y la promoción vence", () => {
    const c = normalizeContent(defaultContent(biz, "navidad_clasica"), biz, "navidad_clasica");
    expect(sectionVisible(c, "items")).toBe(false);
    expect(sectionVisible(c, "contact")).toBe(true);
    c.promo = { enabled: true, title: "Promo", text: "", ends_on: "2026-12-24" };
    expect(sectionVisible(c, "promo", "2026-12-24")).toBe(true);
    expect(sectionVisible(c, "promo", "2026-12-25")).toBe(false);
  });
});

describe("teléfonos", () => {
  it("se muestran legibles", () => {
    expect(formatPhone("50581294177")).toBe("+505 8129 4177");
    expect(formatPhone("88881234")).toBe("8888 1234");
    expect(formatPhone("+506 7000 1111")).toBe("+506 7000 1111");
  });
});
