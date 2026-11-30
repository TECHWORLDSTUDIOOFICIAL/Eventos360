import { describe, expect, it } from "vitest";
import { describeDevice } from "./device";

describe("describeDevice", () => {
  it("iPhone con Safari", () => expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", 5))
    .toEqual({ kind: "phone", label: "Celular · iPhone · Safari" }));
  it("Android con Chrome", () => expect(describeDevice("Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36", 5).label).toBe("Celular · Android · Chrome"));
  it("tablet Android", () => expect(describeDevice("Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", 5).kind).toBe("tablet"));
  it("iPad moderno (se presenta como Mac)", () => expect(describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15", 5).label).toBe("Tablet · iPad · Safari"));
  it("Windows con Edge", () => expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 Edg/124.0", 0).label).toBe("Computadora · Windows · Edge"));
  it("Mac con Chrome", () => expect(describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", 0).label).toBe("Computadora · Mac · Chrome"));
  it("Samsung Internet", () => expect(describeDevice("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0 Mobile Safari/537.36", 5).label).toBe("Celular · Android · Samsung Internet"));
});
