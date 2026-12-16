// T-08a (R-13): GET /api/salud responde 200 o 503 sin datos ni caché.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { baseResponde, connection } = vi.hoisted(() => ({
  baseResponde: vi.fn(),
  connection: vi.fn(),
}));
vi.mock("@/lib/servidor/salud", () => ({ baseResponde }));
vi.mock("next/server", () => ({ connection }));

import { GET } from "./route";

beforeEach(() => {
  baseResponde.mockReset();
  connection.mockReset().mockResolvedValue(undefined);
});

describe("T-08a: GET /api/salud", () => {
  it("R-13: 200 con estado ok si la base responde", async () => {
    baseResponde.mockResolvedValue(true);
    const r = await GET();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ estado: "ok" });
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("R-13: 503 con estado sin-base si la base no responde", async () => {
    baseResponde.mockResolvedValue(false);
    const r = await GET();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ estado: "sin-base" });
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("R-13: espera la petición (connection) antes de consultar la base, para no prerenderizarse", async () => {
    const orden: string[] = [];
    connection.mockImplementation(async () => orden.push("connection"));
    baseResponde.mockImplementation(async () => (orden.push("base"), true));
    await GET();
    expect(orden).toEqual(["connection", "base"]);
  });
});
