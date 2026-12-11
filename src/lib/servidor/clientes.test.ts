// R-15 (probador T-13): alta de cliente con préstamo de un trabajador en la capa de acceso, con
// Supabase y la sesión simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import type { DatosCliente } from "@/lib/cliente";
import { validarPrestamo, type PrestamoNuevo } from "@/lib/nuevo-prestamo";
import { crearCliente, crearClienteConPrestamo, listarClientes } from "./clientes";

type Respuesta = { data: unknown; error: unknown };

/** Cliente de Supabase falso: `rpc` responde lo que se le diga y anota con qué se llamó. */
function clienteFalso(respuesta: Respuesta) {
  const llamadas: { funcion: string; args: Record<string, unknown> }[] = [];
  supabaseConSesion.mockResolvedValue({
    rpc(funcion: string, args: Record<string, unknown>) {
      llamadas.push({ funcion, args });
      return { single: () => Promise.resolve(respuesta) };
    },
  });
  return llamadas;
}

const CLIENTE: DatosCliente = {
  cedula: "88887777",
  nombre: "Cliente de Pedro",
  telefono: "3008887777",
  direccion: "Calle 8",
  barrio: "Centro",
};
const TRABAJADOR = "00000000-0000-4000-b000-000000000001";

function prestamo(trabajador: string, tasaDueno: string): PrestamoNuevo {
  const r = validarPrestamo(
    {
      monto: "100.000",
      meses: "1",
      frecuencia: "mensual",
      tasa: "20",
      desembolso: "2026-12-01",
      trabajador,
      tasaDueno,
    },
    "2026-12-07",
  );
  if (!r.ok) throw new Error("préstamo de prueba inválido");
  return r.valor;
}

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.restoreAllMocks();
});

describe("R-15: crearClienteConPrestamo con trabajador (probador T-13)", () => {
  it("R-15: manda el trabajador y la tasa del dueño a la base con las cuotas al 20 %", async () => {
    const llamadas = clienteFalso({ data: { cliente_id: "c1", prestamo_id: "p1" }, error: null });
    expect(await crearClienteConPrestamo(CLIENTE, prestamo(TRABAJADOR, "10"))).toEqual({
      ok: true,
      id: "c1",
    });
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].funcion).toBe("crear_cliente_con_prestamo");
    expect(llamadas[0].args).toMatchObject({
      p_capital: 100_000,
      p_tasa: 2000,
      p_total: 120_000,
      p_trabajador_id: TRABAJADOR,
      p_tasa_dueno: 1000,
    });
  });

  it("R-15: un préstamo del dueño manda trabajador y tasa del dueño vacíos", async () => {
    const llamadas = clienteFalso({ data: { cliente_id: "c2", prestamo_id: "p2" }, error: null });
    await crearClienteConPrestamo(CLIENTE, prestamo("", ""));
    expect(llamadas[0].args).toMatchObject({ p_trabajador_id: null, p_tasa_dueno: null });
  });

  it("R-15: 23503 (trabajador inexistente o inactivo) → trabajador no disponible", async () => {
    clienteFalso({ data: null, error: { code: "23503" } });
    expect(await crearClienteConPrestamo(CLIENTE, prestamo(TRABAJADOR, "10"))).toEqual({
      ok: false,
      motivo: "trabajador-no-disponible",
    });
  });

  it("R-15: otra falla de la base no se confunde con el trabajador", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({ data: null, error: { code: "23514" } });
    expect(await crearClienteConPrestamo(CLIENTE, prestamo(TRABAJADOR, "10"))).toEqual({
      ok: false,
      motivo: "falla",
    });
  });

  it("R-15: sin administrador no llama a la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    const llamadas = clienteFalso({ data: null, error: null });
    await expect(crearClienteConPrestamo(CLIENTE, prestamo(TRABAJADOR, "10"))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(llamadas).toHaveLength(0);
  });
});

/** Cliente de Supabase falso para `from(...)`: anota lo que se pidió y responde lo que se le diga. */
function tablaFalsa(respuesta: Respuesta) {
  const anotado: { tabla?: string; columnas?: string; insertado?: unknown; orden?: string } = {};
  const consulta = {
    select(columnas: string) {
      anotado.columnas = columnas;
      return consulta;
    },
    insert(fila: unknown) {
      anotado.insertado = fila;
      return consulta;
    },
    order(columna: string) {
      anotado.orden = columna;
      return consulta;
    },
    returns: () => Promise.resolve(respuesta),
    single: () => Promise.resolve(respuesta),
  };
  supabaseConSesion.mockResolvedValue({
    from(tabla: string) {
      anotado.tabla = tabla;
      return consulta;
    },
  });
  return anotado;
}

describe("T-18: listarClientes con su dueño (R-01, R-15)", () => {
  it("T-18: trae el trabajador por la llave del cliente y lo entrega como trabajadorId/trabajador", async () => {
    const anotado = tablaFalsa({
      data: [
        {
          id: "1",
          cedula: "1",
          nombre: "Ana",
          telefono: "3",
          barrio: "B",
          trabajador_id: null,
          trabajador: null,
        },
        {
          id: "2",
          cedula: "2",
          nombre: "Bea",
          telefono: "3",
          barrio: "B",
          trabajador_id: TRABAJADOR,
          trabajador: { nombre: "Pedro" },
        },
      ],
      error: null,
    });
    const lista = await listarClientes();
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(anotado.tabla).toBe("clientes");
    // La llave explícita evita la ambigüedad con el camino clientes ← préstamos → trabajadores.
    expect(anotado.columnas).toContain("trabajadores!clientes_trabajador_id_fkey(nombre)");
    expect(lista).toEqual([
      {
        id: "1",
        cedula: "1",
        nombre: "Ana",
        telefono: "3",
        barrio: "B",
        trabajadorId: null,
        trabajador: null,
      },
      {
        id: "2",
        cedula: "2",
        nombre: "Bea",
        telefono: "3",
        barrio: "B",
        trabajadorId: TRABAJADOR,
        trabajador: "Pedro",
      },
    ]);
  });

  it("T-18: si la base falla, lanza un error claro", async () => {
    tablaFalsa({ data: null, error: { code: "XX000" } });
    await expect(listarClientes()).rejects.toThrow("No se pudo leer la lista de clientes");
  });
});

describe("T-18: crearCliente con su dueño (R-01, R-15)", () => {
  it("T-18: sin trabajador guarda trabajador_id vacío (del dueño)", async () => {
    const anotado = tablaFalsa({ data: { id: "c1" }, error: null });
    expect(await crearCliente(CLIENTE)).toEqual({ ok: true, id: "c1" });
    expect(anotado.insertado).toEqual({ ...CLIENTE, trabajador_id: null });
  });

  it("T-18: con trabajador lo guarda en el cliente", async () => {
    const anotado = tablaFalsa({ data: { id: "c2" }, error: null });
    await crearCliente(CLIENTE, TRABAJADOR);
    expect(anotado.insertado).toEqual({ ...CLIENTE, trabajador_id: TRABAJADOR });
  });

  it("T-18: trabajador inactivo o inexistente (23503) → trabajador-no-disponible", async () => {
    tablaFalsa({ data: null, error: { code: "23503" } });
    expect(await crearCliente(CLIENTE, TRABAJADOR)).toEqual({
      ok: false,
      motivo: "trabajador-no-disponible",
    });
  });
});

// Probador T-18: bordes de la capa de acceso.
describe("T-18: listarClientes y crearCliente, bordes (probador)", () => {
  it("T-18: la lista sigue ordenada por nombre", async () => {
    const anotado = tablaFalsa({ data: [], error: null });
    expect(await listarClientes()).toEqual([]);
    expect(anotado.orden).toBe("nombre");
  });

  it("T-18: sin administrador, listarClientes no toca la base", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(listarClientes()).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("T-18: sin administrador, crearCliente con trabajador no toca la base", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(crearCliente(CLIENTE, TRABAJADOR)).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("T-18: con trabajador, la cédula repetida (23505) sigue siendo cedula-repetida y otra falla es falla", async () => {
    tablaFalsa({ data: null, error: { code: "23505" } });
    expect(await crearCliente(CLIENTE, TRABAJADOR)).toEqual({
      ok: false,
      motivo: "cedula-repetida",
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    tablaFalsa({ data: null, error: { code: "42501" } });
    expect(await crearCliente(CLIENTE, TRABAJADOR)).toEqual({ ok: false, motivo: "falla" });
  });

  it("T-18: no cambia los datos del cliente que recibe", async () => {
    const anotado = tablaFalsa({ data: { id: "c3" }, error: null });
    const datos = { ...CLIENTE };
    await crearCliente(datos, TRABAJADOR);
    expect(datos).toEqual(CLIENTE);
    expect(anotado.tabla).toBe("clientes");
  });
});
