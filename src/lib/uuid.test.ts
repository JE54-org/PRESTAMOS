// R-01, R-04, R-06 (T-07d): la forma de id que comparten la ficha, el abono, la renovación, la
// sesión del cliente y el préstamo nuevo.
import { describe, expect, it } from "vitest";
import { esUuid } from "./uuid";

describe("esUuid", () => {
  it("acepta un UUID en minúsculas", () => {
    expect(esUuid("00000000-0000-4000-8000-000000000d11")).toBe(true);
    expect(esUuid("abcdef01-2345-6789-abcd-ef0123456789")).toBe(true);
  });

  it("rechaza mayúsculas, espacios, otras longitudes y texto suelto (como hasta ahora)", () => {
    expect(esUuid("ABCDEF01-2345-6789-ABCD-EF0123456789")).toBe(false);
    expect(esUuid(" 00000000-0000-4000-8000-000000000d11")).toBe(false);
    expect(esUuid("00000000-0000-4000-8000-000000000d1")).toBe(false);
    expect(esUuid("00000000000040008000000000000d11")).toBe(false);
    expect(esUuid("00000000-0000-4000-8000-000000000g11")).toBe(false);
    expect(esUuid("")).toBe(false);
    expect(esUuid("nada")).toBe(false);
  });
});
