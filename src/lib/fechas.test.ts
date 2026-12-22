// R-03 (T-27): restar meses a una fecha como PostgreSQL (`fecha - interval 'n months'`), base del
// límite de 12 meses hacia atrás del desembolso.
import { describe, expect, it } from "vitest";
import { restarMesesIso } from "./fechas";

describe("restarMesesIso", () => {
  it("R-03: resta meses y años, cambiando de año si hace falta", () => {
    expect(restarMesesIso("2026-12-21", 12)).toBe("2025-12-21");
    expect(restarMesesIso("2026-03-15", 5)).toBe("2025-10-15");
    expect(restarMesesIso("2026-01-10", 1)).toBe("2025-12-10");
    expect(restarMesesIso("2026-05-10", 0)).toBe("2026-05-10");
  });

  it("R-03: si el día no existe en el mes de llegada queda el último día", () => {
    expect(restarMesesIso("2028-02-29", 12)).toBe("2027-02-28");
    expect(restarMesesIso("2026-03-31", 1)).toBe("2026-02-28");
    expect(restarMesesIso("2028-03-31", 1)).toBe("2028-02-29");
    expect(restarMesesIso("2026-07-31", 1)).toBe("2026-06-30");
  });

  it("R-03: una fecha que no es válida da null", () => {
    expect(restarMesesIso("2026-02-30", 12)).toBeNull();
    expect(restarMesesIso("", 12)).toBeNull();
  });
});

describe("restarMesesIso, bordes (probador T-27)", () => {
  it("R-03: varios años atrás desde un 29 de febrero cae en el 28 o en el 29 según el año", () => {
    expect(restarMesesIso("2028-02-29", 24)).toBe("2026-02-28");
    expect(restarMesesIso("2028-02-29", 48)).toBe("2024-02-29");
  });

  it("R-03: más de 12 meses cruzando años, y el último día del mes que llega", () => {
    expect(restarMesesIso("2026-01-31", 13)).toBe("2024-12-31");
    expect(restarMesesIso("2026-12-31", 10)).toBe("2026-02-28");
    expect(restarMesesIso("2027-01-15", 25)).toBe("2024-12-15");
  });

  it("R-03: un texto que no es fecha da null", () => {
    expect(restarMesesIso("21/12/2026", 12)).toBeNull();
    expect(restarMesesIso("2026-13-01", 12)).toBeNull();
  });
});
