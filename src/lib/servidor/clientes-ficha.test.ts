// R-01, R-02 (T-07d): ficha del cliente y préstamo para un cliente que ya existe en la capa de
// acceso, con Supabase y la sesión simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));
vi.mock("next/server", () => ({ connection: vi.fn() }));

import { validarPrestamo, type PrestamoNuevo } from "@/lib/nuevo-prestamo";
import {
  aFichaCliente,
  cambiarDuenoCliente,
  crearPrestamoDeCliente,
  editarCliente,
  leerClienteParaPrestamo,
  leerDatosCliente,
  leerFichaCliente,
} from "./clientes";

type Respuesta = { data: unknown; error: unknown };

const CLIENTE = "00000000-0000-4000-8000-000000000d01";
const TRABAJADOR = "00000000-0000-4000-b000-000000000d01";

/** Supabase falso para lecturas: anota tabla, columnas y filtros, y responde lo que se le diga. */
function lecturaFalsa(respuesta: Respuesta) {
  const consulta: { tabla?: string; columnas?: string; filtros: [string, unknown][] } = {
    filtros: [],
  };
  const cadena = {
    select(columnas: string) {
      consulta.columnas = columnas;
      return cadena;
    },
    eq(columna: string, valor: unknown) {
      consulta.filtros.push([columna, valor]);
      return cadena;
    },
    maybeSingle: () => Promise.resolve(respuesta),
  };
  supabaseConSesion.mockResolvedValue({
    from(tabla: string) {
      consulta.tabla = tabla;
      return cadena;
    },
  });
  return consulta;
}

/** Supabase falso para `rpc`. */
function rpcFalso(respuesta: Respuesta) {
  const llamadas: { funcion: string; args: Record<string, unknown> }[] = [];
  supabaseConSesion.mockResolvedValue({
    rpc(funcion: string, args: Record<string, unknown>) {
      llamadas.push({ funcion, args });
      return Promise.resolve(respuesta);
    },
  });
  return llamadas;
}

// 300.000 al 10 % a 1 mes, semanal: 4 cuotas de 82.500. Ciclo 2 (renovado); el ciclo 1 tenía otras
// cuotas y abonos que no deben contar.
const FILA = {
  id: CLIENTE,
  cedula: "1053456789",
  nombre: "Ana Prueba",
  telefono: "3001234567",
  direccion: "Calle 10 # 4-20",
  barrio: "Centro",
  trabajador: null,
  prestamos: [
    {
      id: "p-pagado",
      ciclo: 1,
      estado: "pagado" as const,
      capital: "100000",
      total: "110000",
      meses: 1,
      frecuencia: "mensual" as const,
      tasa: 1000,
      desembolso: "2026-10-01",
      trabajador: null,
      cuotas: [{ ciclo: 1, numero: 1, vence: "2026-11-01", valor: "110000" }],
      abonos: [{ ciclo: 1, valor: "110000", fecha: "2026-10-30" }],
    },
    {
      id: "p-activo",
      ciclo: 2,
      estado: "activo" as const,
      capital: "300000",
      total: "330000",
      meses: 1,
      frecuencia: "semanal" as const,
      tasa: 1000,
      desembolso: "2026-12-01",
      trabajador: { nombre: "Beto", activo: true },
      cuotas: [
        { ciclo: 1, numero: 1, vence: "2026-11-01", valor: "999999" },
        ...[1, 2, 3, 4].map((n) => ({
          ciclo: 2,
          numero: n,
          vence: `2026-12-${String(1 + 7 * n).padStart(2, "0")}`,
          valor: "82500",
        })),
      ],
      abonos: [
        { ciclo: 1, valor: "50000", fecha: "2026-11-01" },
        { ciclo: 2, valor: "82500", fecha: "2026-12-08" },
      ],
    },
  ],
};

function prestamo(trabajador = "", tasa = "10", tasaDueno = ""): PrestamoNuevo {
  const r = validarPrestamo(
    {
      monto: "100.000",
      meses: "1",
      frecuencia: "mensual",
      tasa,
      desembolso: "2026-12-01",
      trabajador,
      tasaDueno,
    },
    "2026-12-15",
  );
  if (!r.ok) throw new Error("préstamo de prueba inválido");
  return r.valor;
}

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.restoreAllMocks();
});

describe("T-07d: aFichaCliente", () => {
  it("R-04: cada préstamo cuenta solo las cuotas y abonos de su ciclo vigente, y los activos van primero", () => {
    const ficha = aFichaCliente(FILA, "2026-12-11");
    expect(ficha.prestamos.map((p) => p.id)).toEqual(["p-activo", "p-pagado"]);
    const [activo, pagado] = ficha.prestamos;
    expect(activo).toMatchObject({
      ciclo: 2,
      capital: 300_000,
      total: 330_000,
      saldo: 247_500,
      vencido: 0,
      proxima: { vence: "2026-12-15", falta: 82_500 },
      trabajador: "Beto",
      puedeAbonar: true,
      puedeRenovar: true,
    });
    expect(pagado).toMatchObject({ saldo: 0, capital: 100_000, puedeAbonar: false });
    expect(ficha).toMatchObject({ nombre: "Ana Prueba", direccion: "Calle 10 # 4-20" });
  });
});

describe("T-07d: leerFichaCliente", () => {
  it("R-12: exige un administrador antes de leer", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    lecturaFalsa({ data: FILA, error: null });
    await expect(leerFichaCliente(CLIENTE)).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("R-01: un id que no es uuid da null sin consultar la base", async () => {
    for (const id of ["", "abc", "1", `${CLIENTE}'`]) {
      const r = await leerFichaCliente(id);
      expect(r.ficha).toBeNull();
      expect(r.hoy).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("R-01: lee el cliente por su id con su dueño (relación nombrada) y sus préstamos", async () => {
    const consulta = lecturaFalsa({ data: FILA, error: null });
    const r = await leerFichaCliente(CLIENTE);
    expect(consulta.tabla).toBe("clientes");
    expect(consulta.filtros).toEqual([["id", CLIENTE]]);
    expect(consulta.columnas).toContain(
      "trabajadores!clientes_trabajador_id_fkey(id, nombre, activo)",
    );
    expect(consulta.columnas).toContain("prestamos(");
    expect(r.ficha?.prestamos).toHaveLength(2);
  });

  it("R-01: un cliente que no existe da null", async () => {
    lecturaFalsa({ data: null, error: null });
    expect((await leerFichaCliente(CLIENTE)).ficha).toBeNull();
  });

  it("R-01: un error de la base se lanza con su código, sin el mensaje", async () => {
    lecturaFalsa({ data: null, error: { code: "42501", message: "secreto" } });
    await expect(leerFichaCliente(CLIENTE)).rejects.toThrow(
      "No se pudo leer la ficha del cliente: 42501",
    );
  });
});

describe("T-07d: leerClienteParaPrestamo", () => {
  it("R-01: un id que no es uuid da null sin consultar la base", async () => {
    expect(await leerClienteParaPrestamo("nuevo")).toBeNull();
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("R-15: devuelve el cliente con su trabajador", async () => {
    const dato = {
      id: CLIENTE,
      nombre: "Ana",
      cedula: "1",
      barrio: "Centro",
      trabajador: { id: TRABAJADOR, nombre: "Beto", activo: true },
    };
    const consulta = lecturaFalsa({ data: dato, error: null });
    expect(await leerClienteParaPrestamo(CLIENTE)).toEqual(dato);
    expect(consulta.filtros).toEqual([["id", CLIENTE]]);
  });

  it("R-01: un error de la base se lanza", async () => {
    lecturaFalsa({ data: null, error: { code: "XX000", message: "x" } });
    await expect(leerClienteParaPrestamo(CLIENTE)).rejects.toThrow("XX000");
  });
});

describe("T-07d: crearPrestamoDeCliente", () => {
  it("R-02: llama a crear_prestamo_de_cliente con el cliente, el dueño visto, el cálculo y las cuotas", async () => {
    const llamadas = rpcFalso({ data: "p-nuevo", error: null });
    expect(await crearPrestamoDeCliente(CLIENTE, null, prestamo())).toEqual({
      ok: true,
      id: "p-nuevo",
    });
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].funcion).toBe("crear_prestamo_de_cliente");
    expect(llamadas[0].args).toEqual({
      p_cliente_id: CLIENTE,
      p_dueno_visto: null,
      p_capital: 100_000,
      p_meses: 1,
      p_frecuencia: "mensual",
      p_tasa: 1000,
      p_interes: 10_000,
      p_total: 110_000,
      p_numero_cuotas: 1,
      p_valor_cuota: 110_000,
      p_ultima_cuota: 110_000,
      p_desembolso: "2026-12-01",
      p_cuotas: [{ numero: 1, vence: "2027-01-01", valor: 110_000 }],
      p_tasa_dueno: null,
    });
  });

  it("R-15: con trabajador manda el dueño visto y la tasa del dueño; el trabajador lo pone la base", async () => {
    const llamadas = rpcFalso({ data: "p-nuevo", error: null });
    await crearPrestamoDeCliente(CLIENTE, TRABAJADOR, prestamo(TRABAJADOR, "20", "10"));
    expect(llamadas[0].args).toMatchObject({
      p_dueno_visto: TRABAJADOR,
      p_tasa: 2000,
      p_total: 120_000,
      p_tasa_dueno: 1000,
    });
    expect(llamadas[0].args).not.toHaveProperty("p_trabajador_id");
  });

  it("R-15 (T-25): PR001 (dueño cambiado o cliente que no existe) trae el mensaje de la base", async () => {
    rpcFalso({ data: null, error: { code: "PR001", message: "El dueño de este cliente cambió." } });
    expect(await crearPrestamoDeCliente(CLIENTE, null, prestamo())).toEqual({
      ok: false,
      motivo: "rechazado",
      mensaje: "El dueño de este cliente cambió.",
    });
  });

  it("R-15: 23503 (cliente o trabajador que ya no está) es 'no-disponible'", async () => {
    rpcFalso({ data: null, error: { code: "23503", message: "fk" } });
    expect(await crearPrestamoDeCliente(CLIENTE, null, prestamo())).toEqual({
      ok: false,
      motivo: "no-disponible",
    });
  });

  it("R-02: otro error es 'falla' y se registra solo el código", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    rpcFalso({ data: null, error: { code: "23514", message: "detalle interno" } });
    expect(await crearPrestamoDeCliente(CLIENTE, null, prestamo())).toEqual({
      ok: false,
      motivo: "falla",
    });
    expect(registro).toHaveBeenCalledWith("Préstamo de un cliente: falla al guardar", "23514");
    expect(JSON.stringify(registro.mock.calls)).not.toContain("detalle interno");
  });

  it("R-12: sin administrador no llama a la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    const llamadas = rpcFalso({ data: "x", error: null });
    await expect(crearPrestamoDeCliente(CLIENTE, null, prestamo())).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(llamadas).toHaveLength(0);
  });
});

describe("T-25: cambiarDuenoCliente", () => {
  it("R-15: llama a cambiar_dueno_cliente con el cliente, el dueño nuevo y el dueño visto", async () => {
    const llamadas = rpcFalso({ data: null, error: null });
    expect(await cambiarDuenoCliente(CLIENTE, TRABAJADOR, null)).toEqual({ ok: true });
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(llamadas).toEqual([
      {
        funcion: "cambiar_dueno_cliente",
        args: { p_cliente_id: CLIENTE, p_trabajador_id: TRABAJADOR, p_dueno_visto: null },
      },
    ]);
  });

  it("R-15: PR001 trae el mensaje de la base para el usuario", async () => {
    rpcFalso({ data: null, error: { code: "PR001", message: "El cliente ya es de ese dueño." } });
    expect(await cambiarDuenoCliente(CLIENTE, null, TRABAJADOR)).toEqual({
      ok: false,
      mensaje: "El cliente ya es de ese dueño.",
    });
  });

  it("R-15: otro error no muestra el mensaje interno y registra solo el código", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    rpcFalso({ data: null, error: { code: "42501", message: "detalle interno" } });
    expect(await cambiarDuenoCliente(CLIENTE, null, TRABAJADOR)).toEqual({ ok: false });
    expect(JSON.stringify(registro.mock.calls)).not.toContain("detalle interno");
  });

  it("R-12: sin administrador no llama a la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    const llamadas = rpcFalso({ data: null, error: null });
    await expect(cambiarDuenoCliente(CLIENTE, null, TRABAJADOR)).rejects.toThrow("NEXT_REDIRECT");
    expect(llamadas).toHaveLength(0);
  });
});

describe("T-07d (probador): aFichaCliente, bordes", () => {
  it("R-04: los montos que llegan como texto (bigint) quedan como números", () => {
    const ficha = aFichaCliente(FILA, "2026-12-11");
    for (const p of ficha.prestamos) {
      for (const v of [p.capital, p.total, p.saldo, p.vencido]) expect(typeof v).toBe("number");
    }
    expect(ficha.prestamos[0].proxima?.falta).toBe(82_500);
  });

  it("R-01: un cliente sin préstamos tiene la lista vacía y conserva su dueño", () => {
    const dueno = { id: TRABAJADOR, nombre: "Beto", activo: false };
    const ficha = aFichaCliente({ ...FILA, trabajador: dueno, prestamos: [] }, "2026-12-11");
    expect(ficha.prestamos).toEqual([]);
    expect(ficha.trabajador).toEqual(dueno);
    expect(ficha).toMatchObject({ cedula: "1053456789", telefono: "3001234567", barrio: "Centro" });
  });

  it("R-04: un abono del ciclo anterior no baja el saldo del vigente", () => {
    const [activo] = aFichaCliente(FILA, "2026-12-11").prestamos;
    // Solo el abono de 82.500 del ciclo 2; el de 50.000 del ciclo 1 no cuenta.
    expect(activo.saldo).toBe(330_000 - 82_500);
  });
});

describe("T-27: leerDatosCliente", () => {
  it("R-01: un id que no es uuid da null sin consultar la base", async () => {
    expect(await leerDatosCliente("nuevo")).toBeNull();
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("R-01: lee solo los cinco datos que se corrigen", async () => {
    const dato = {
      id: CLIENTE,
      cedula: "1",
      nombre: "Ana",
      telefono: "3",
      direccion: "C",
      barrio: "B",
    };
    const consulta = lecturaFalsa({ data: dato, error: null });
    expect(await leerDatosCliente(CLIENTE)).toEqual(dato);
    expect(consulta.tabla).toBe("clientes");
    expect(consulta.columnas).toBe("id, cedula, nombre, telefono, direccion, barrio");
    expect(consulta.filtros).toEqual([["id", CLIENTE]]);
  });
});

describe("T-27: editarCliente", () => {
  const DATOS = {
    cedula: "1053451234",
    nombre: "Ana María",
    telefono: "3001234567",
    direccion: "Calle 10",
    barrio: "Centro",
  };

  /** Supabase falso para el update: anota los cambios y el filtro, y responde lo que se le diga. */
  function updateFalso(respuesta: Respuesta) {
    const consulta: { tabla?: string; cambios?: unknown; filtros: [string, unknown][] } = {
      filtros: [],
    };
    const cadena = {
      update(cambios: unknown) {
        consulta.cambios = cambios;
        return cadena;
      },
      eq(columna: string, valor: unknown) {
        consulta.filtros.push([columna, valor]);
        return cadena;
      },
      select: () => cadena,
      maybeSingle: () => Promise.resolve(respuesta),
    };
    supabaseConSesion.mockResolvedValue({
      from(tabla: string) {
        consulta.tabla = tabla;
        return cadena;
      },
    });
    return consulta;
  }

  it("R-01: guarda solo nombre, cédula, teléfono, dirección y barrio del cliente", async () => {
    const consulta = updateFalso({ data: { id: CLIENTE }, error: null });
    // Aunque lleguen otros campos (p. ej. el dueño), no se mandan.
    const conDueno = { ...DATOS, trabajador_id: TRABAJADOR } as typeof DATOS;
    expect(await editarCliente(CLIENTE, conDueno)).toEqual({ ok: true });
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(consulta.tabla).toBe("clientes");
    expect(consulta.cambios).toEqual(DATOS);
    expect(consulta.filtros).toEqual([["id", CLIENTE]]);
  });

  it("R-01: cédula repetida (23505), cliente que no existe y otra falla", async () => {
    updateFalso({ data: null, error: { code: "23505", message: "x" } });
    expect(await editarCliente(CLIENTE, DATOS)).toEqual({ ok: false, motivo: "cedula-repetida" });
    updateFalso({ data: null, error: null });
    expect(await editarCliente(CLIENTE, DATOS)).toEqual({ ok: false, motivo: "no-existe" });
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    updateFalso({ data: null, error: { code: "XX000", message: "detalle interno" } });
    expect(await editarCliente(CLIENTE, DATOS)).toEqual({ ok: false, motivo: "falla" });
    expect(registro).toHaveBeenCalledWith("Editar cliente: falla al guardar", "XX000");
  });
});
