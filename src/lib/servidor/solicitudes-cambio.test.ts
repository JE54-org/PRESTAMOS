// T-32 · R-16: capa de acceso de los cambios que pide el trabajador. Supabase y la sesión simulados.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, requerirTrabajador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  requerirTrabajador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: <T>(f: T) => f,
}));
vi.mock("./sesion", () => ({ requerirAdministrador, requerirTrabajador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import {
  aprobarAnulacion,
  aprobarCorreccion,
  aprobarRenovacionPedida,
  cancelarSolicitud,
  contarCambiosPendientes,
  leerMiCliente,
  leerMiPrestamoParaRenovar,
  listarCambiosPendientes,
  listarMisCambios,
  listarPrestamosConPagos,
  pedirAnulacion,
  pedirCorreccion,
  pedirRenovacion,
  rechazarCambio,
} from "./solicitudes-cambio";
import { validarPedidoRenovacion } from "@/lib/cambio-trabajador";
import { validarRenovacion } from "@/lib/renovacion";

const ID = "00000000-0000-4000-e000-0000000e3200";
const PRESTAMO = "00000000-0000-4000-d000-0000000e0001";
const CLIENTE = "00000000-0000-4000-c000-0000000e0001";
const ABONO = "00000000-0000-4000-a000-0000000e0001";
const TRABAJADOR = "00000000-0000-4000-b000-0000000e0001";
const ANA = {
  cedula: "1053456789",
  nombre: "Ana Prueba",
  telefono: "3001112233",
  direccion: "Calle 1 # 2-3",
  barrio: "Centro",
};

type Respuesta = { data: unknown; error: unknown; count?: number | null };
type Llamada = [metodo: string, ...argumentos: unknown[]];

/** Cliente falso: cada tabla responde lo suyo; insert y rpc devuelven `escritura`. */
function clienteFalso(
  tablas: Record<string, Respuesta> = {},
  escritura: { error: { code: string; message: string } | null } = { error: null },
) {
  const consultas: Record<string, Llamada[]> = {};
  const insertados: unknown[] = [];
  const rpc: { fn: string; args: Record<string, unknown> }[] = [];
  supabaseConSesion.mockResolvedValue({
    from(tabla: string) {
      const r = tablas[tabla] ?? { data: [], error: null };
      const resultado = { count: Array.isArray(r.data) ? r.data.length : null, ...r };
      const hechas = (consultas[tabla] ??= []);
      const consulta: Record<string, unknown> = {};
      for (const m of ["select", "eq", "neq", "in", "order", "range", "limit", "returns"]) {
        consulta[m] = (...a: unknown[]) => {
          hechas.push([m, ...a]);
          return consulta;
        };
      }
      consulta.maybeSingle = () => Promise.resolve(resultado);
      consulta.insert = (fila: unknown) => {
        insertados.push(fila);
        return Promise.resolve(escritura);
      };
      consulta.then = (ok: (x: unknown) => unknown, mal: (e: unknown) => unknown) =>
        Promise.resolve(resultado).then(ok, mal);
      return consulta;
    },
    rpc(fn: string, args: Record<string, unknown>) {
      rpc.push({ fn, args });
      return Promise.resolve(escritura);
    },
  });
  return { consultas, insertados, rpc };
}

// 300.000 al 20 % en 4 semanas: paga 360.000; con un abono de 90.000 debe 270.000.
const PRESTAMO_ACTIVO = {
  id: PRESTAMO,
  ciclo: 1,
  estado: "activo",
  meses: 1,
  frecuencia: "semanal",
  tasa: 2000,
  desembolso: "2026-12-01",
  cliente: { nombre: "Ana Prueba", cedula: "1053456789", barrio: "Centro" },
  cuotas: ["2026-12-08", "2026-12-15", "2026-12-22", "2026-12-29"].map((vence, i) => ({
    ciclo: 1,
    numero: i + 1,
    vence,
    valor: "90000",
  })),
  abonos: [{ id: ABONO, ciclo: 1, valor: "90000", fecha: "2026-12-08" }],
};

const VACIOS = {
  entregado: null,
  meses: null,
  frecuencia: null,
  tasa: null,
  fecha: null,
  cedula: null,
  nombre: null,
  telefono: null,
  direccion: null,
  barrio: null,
  datos_antes: null,
  abono_valor: null,
  abono_fecha: null,
  motivo: null,
  nota: null,
};

function pendiente(tipo: string, campos: Record<string, unknown>) {
  return {
    ...VACIOS,
    id: `${tipo}-1`,
    tipo,
    // Las 22:00 del 23 en Colombia.
    creado_en: "2026-12-24T03:00:00Z",
    trabajador_id: TRABAJADOR,
    trabajador: { nombre: "Pedro" },
    cliente_id: CLIENTE,
    cliente: { ...ANA, trabajador_id: TRABAJADOR },
    prestamo_id: null,
    ciclo: null,
    abono_id: null,
    prestamo: null,
    ...campos,
  };
}

const PRESTAMO_DEL_DUENO = {
  ...PRESTAMO_ACTIVO,
  tasa_dueno: 1000,
  interes: 60000,
  interes_dueno: 30000,
  interes_trabajador_arrastrado: 0,
  trabajador: { id: TRABAJADOR, nombre: "Pedro", activo: true },
  cobros_trabajador: [{ estado: "aprobado" }],
};
const renovacion = (campos: Record<string, unknown> = {}) =>
  pendiente("renovacion", {
    prestamo_id: PRESTAMO,
    ciclo: 1,
    entregado: "100000",
    meses: "1.5",
    frecuencia: "semanal",
    tasa: 2000,
    fecha: "2026-12-20",
    prestamo: PRESTAMO_DEL_DUENO,
    ...campos,
  });
const anulacion = (campos: Record<string, unknown> = {}) =>
  pendiente("anular_abono", {
    prestamo_id: PRESTAMO,
    ciclo: 1,
    abono_id: ABONO,
    abono_valor: "90000",
    abono_fecha: "2026-12-08",
    motivo: "Era de otro cliente",
    prestamo: PRESTAMO_DEL_DUENO,
    ...campos,
  });

beforeEach(() => {
  vi.restoreAllMocks();
  requerirAdministrador.mockReset();
  requerirTrabajador
    .mockReset()
    .mockResolvedValue({ id: "u", nombre: "Pedro", trabajadorId: TRABAJADOR });
  supabaseConSesion.mockReset();
});

describe("T-32 · R-16: lo que lee el trabajador", () => {
  it("su préstamo para renovar llega con el saldo y sin pedir ni devolver nada del dueño", async () => {
    const { consultas } = clienteFalso({ prestamos: { data: PRESTAMO_ACTIVO, error: null } });
    const { prestamo } = await leerMiPrestamoParaRenovar(PRESTAMO);
    expect(prestamo).toMatchObject({
      saldo: 270_000,
      tasaDueno: null,
      trabajador: null,
      interesTrabajadorPendiente: 0,
      limite: { desde: "2026-12-08", motivo: "abono" },
    });
    expect(consultas.prestamos[0][1]).not.toMatch(/dueno|interes/);
    expect(consultas.prestamos).toContainEqual(["eq", "trabajador_id", TRABAJADOR]);
    expect(consultas.prestamos).toContainEqual(["eq", "estado", "activo"]);
  });

  it("un id que no es uuid no llega a la base", async () => {
    expect((await leerMiPrestamoParaRenovar("x")).prestamo).toBeNull();
    expect(await leerMiCliente("x")).toBeNull();
    expect(await listarPrestamosConPagos("x")).toEqual([]);
    expect(supabaseConSesion).not.toHaveBeenCalled();
    expect(requerirTrabajador).toHaveBeenCalledTimes(3);
  });

  it("su cliente se busca por su trabajador", async () => {
    const { consultas } = clienteFalso({
      clientes: { data: { id: CLIENTE, ...ANA }, error: null },
    });
    expect(await leerMiCliente(CLIENTE)).toEqual({ id: CLIENTE, ...ANA });
    expect(consultas.clientes).toContainEqual(["eq", "trabajador_id", TRABAJADOR]);
  });

  it("los pagos para anular son solo los del ciclo vigente, del más reciente al más antiguo", async () => {
    clienteFalso({
      prestamos: {
        data: [
          {
            ...PRESTAMO_ACTIVO,
            ciclo: 2,
            abonos: [
              { id: "viejo", ciclo: 1, valor: "1000", fecha: "2026-12-01" },
              { id: "a", ciclo: 2, valor: "2000", fecha: "2026-12-10" },
              { id: "b", ciclo: 2, valor: "3000", fecha: "2026-12-12" },
            ],
          },
          { ...PRESTAMO_ACTIVO, id: "sin-pagos", abonos: [] },
        ],
        error: null,
      },
    });
    const lista = await listarPrestamosConPagos();
    expect(lista).toHaveLength(1);
    expect(lista[0].pagos).toEqual([
      { id: "b", valor: 3000, fecha: "2026-12-12" },
      { id: "a", valor: 2000, fecha: "2026-12-10" },
    ]);
  });

  it("los pagos para anular son de préstamos suyos, activos o pagados; con id, solo de ese", async () => {
    const { consultas } = clienteFalso({ prestamos: { data: [PRESTAMO_ACTIVO], error: null } });
    await listarPrestamosConPagos(PRESTAMO);
    expect(consultas.prestamos).toContainEqual(["eq", "trabajador_id", TRABAJADOR]);
    expect(consultas.prestamos).toContainEqual(["in", "estado", ["activo", "pagado"]]);
    expect(consultas.prestamos).toContainEqual(["eq", "id", PRESTAMO]);
  });

  it("aunque la base devolviera las tasas del dueño, el préstamo no las lleva a la pantalla", async () => {
    clienteFalso({ prestamos: { data: { ...PRESTAMO_DEL_DUENO, tasa_dueno: 777 }, error: null } });
    const { prestamo } = await leerMiPrestamoParaRenovar(PRESTAMO);
    expect(prestamo).toMatchObject({ tasaDueno: null, trabajador: null });
    expect(JSON.stringify(prestamo)).not.toContain("777");
  });

  it("si ya se aprobó el cambio de nombre, la lista sigue con el que tenía al pedirlo", async () => {
    const fila = pendiente("datos_cliente", { ...ANA, nombre: "Ana P.", datos_antes: ANA });
    clienteFalso({
      solicitudes_cambio: {
        data: [{ ...fila, estado: "pendiente", cliente: { nombre: "Ana P." } }],
        error: null,
      },
    });
    expect((await listarMisCambios())[0].cliente).toBe("Ana Prueba");
  });

  it("sus cambios dicen qué pidió y por qué se rechazó, sin la tasa del dueño", async () => {
    const { consultas } = clienteFalso({
      solicitudes_cambio: {
        data: [
          { ...renovacion(), estado: "pendiente", motivo_rechazo: null, resuelto_en: null },
          {
            ...pendiente("datos_cliente", { ...ANA, nombre: "Ana P.", datos_antes: ANA }),
            estado: "rechazada",
            motivo_rechazo: "No es así",
            resuelto_en: "2026-12-24T10:00:00Z",
          },
        ],
        error: null,
      },
    });
    const [r, d] = await listarMisCambios();
    expect(r.renovacion).toEqual({
      entregado: 100_000,
      meses: 1.5,
      frecuencia: "semanal",
      tasa: 2000,
      fecha: "2026-12-20",
    });
    expect(d).toMatchObject({
      cliente: "Ana Prueba",
      motivoRechazo: "No es así",
      cambios: [{ campo: "nombre", antes: "Ana Prueba", despues: "Ana P." }],
    });
    expect(consultas.solicitudes_cambio[0][1]).not.toContain("dueno");
  });
});

describe("T-32 · R-16: pedir y cancelar", () => {
  it("cada pedido se guarda a nombre del trabajador de la sesión, sin tasa del dueño", async () => {
    const { insertados } = clienteFalso();
    const r = validarPedidoRenovacion(
      {
        prestamo: PRESTAMO,
        entregado: "100.000",
        fecha: "2026-12-20",
        meses: "1",
        frecuencia: "semanal",
        tasa: "20",
        tasaDueno: "5",
      },
      "",
      {
        saldo: 270_000,
        hoy: "2026-12-24",
        limite: { desde: "2026-12-08", motivo: "abono" },
      },
    );
    if (!r.ok) throw new Error("la renovación de prueba no es válida");
    expect(await pedirRenovacion(r.valor.renovacion, "Nota")).toEqual({ ok: true });
    expect(await pedirCorreccion(CLIENTE, ANA, null)).toEqual({ ok: true });
    expect(await pedirAnulacion(ABONO, "Repetido")).toEqual({ ok: true });
    expect(insertados).toEqual([
      {
        tipo: "renovacion",
        trabajador_id: TRABAJADOR,
        prestamo_id: PRESTAMO,
        entregado: 100_000,
        meses: 1,
        frecuencia: "semanal",
        tasa: 2000,
        fecha: "2026-12-20",
        nota: "Nota",
      },
      {
        tipo: "datos_cliente",
        trabajador_id: TRABAJADOR,
        cliente_id: CLIENTE,
        ...ANA,
        nota: null,
      },
      { tipo: "anular_abono", trabajador_id: TRABAJADOR, abono_id: ABONO, motivo: "Repetido" },
    ]);
  });

  it("PR001 llega con su mensaje, 42501 es 'no-disponible' y el resto no muestra el detalle", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({}, { error: { code: "PR001", message: "Ya pediste esto." } });
    expect(await pedirAnulacion(ABONO, "x")).toEqual({
      ok: false,
      motivo: "falla",
      mensaje: "Ya pediste esto.",
    });
    clienteFalso({}, { error: { code: "42501", message: "interno" } });
    expect(await pedirAnulacion(ABONO, "x")).toEqual({ ok: false, motivo: "no-disponible" });
    clienteFalso({}, { error: { code: "XX000", message: "interno" } });
    expect(await pedirAnulacion(ABONO, "x")).toEqual({ ok: false, motivo: "falla" });
  });

  it("cancelar llama a la función de la base y muestra su mensaje", async () => {
    const { rpc } = clienteFalso();
    expect(await cancelarSolicitud("pago", ID)).toEqual({ ok: true });
    expect(rpc).toEqual([
      { fn: "cancelar_solicitud_trabajador", args: { p_origen: "pago", p_id: ID } },
    ]);
    clienteFalso({}, { error: { code: "PR001", message: "Ya la respondieron." } });
    expect(await cancelarSolicitud("pago", ID)).toEqual({
      ok: false,
      mensaje: "Ya la respondieron.",
    });
  });
});

describe("T-32 · R-16: lo que ve el dueño", () => {
  const listar = async (filas: unknown[], clientes: unknown[] = []) => {
    clienteFalso({
      solicitudes_cambio: { data: filas, error: null },
      clientes: { data: clientes, error: null },
    });
    return (await listarCambiosPendientes()).cambios;
  };

  it("la renovación llega con el préstamo de hoy y lo pedido listo para ajustar", async () => {
    const [c] = await listar([renovacion()]);
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(c).toMatchObject({
      tipo: "renovacion",
      trabajador: "Pedro",
      pedido: "2026-12-23",
      aviso: null,
      prestamo: { saldo: 270_000, tasaDueno: 1000 },
      valores: {
        prestamo: PRESTAMO,
        entregado: "100.000",
        fecha: "2026-12-20",
        meses: "1.5",
        frecuencia: "semanal",
        tasa: "20",
        tasaDueno: "10",
      },
    });
  });

  it("la renovación espera si hay un pago por aprobar o una anulación del mismo préstamo", async () => {
    const [conPago] = await listar([
      renovacion({
        prestamo: { ...PRESTAMO_DEL_DUENO, cobros_trabajador: [{ estado: "pendiente" }] },
      }),
    ]);
    expect(conPago.aviso).toMatchObject({ rechazar: false });
    const [conAnulacion, a] = await listar([renovacion(), anulacion()]);
    expect(conAnulacion.aviso).toMatchObject({ rechazar: false });
    expect(a).toMatchObject({ aviso: null, valor: 90_000, saldo: 270_000 });
  });

  it("los datos muestran antes y después, el PIN nuevo y la cédula repetida de otro cliente", async () => {
    const fila = pendiente("datos_cliente", { ...ANA, cedula: "1053456780", datos_antes: ANA });
    const [c] = await listar([fila]);
    expect(c).toMatchObject({
      aviso: null,
      cambios: [{ campo: "cedula", antes: "1.053.456.789", despues: "1.053.456.780" }],
      pinNuevo: "6780",
    });
    const [repetida] = await listar([fila], [{ id: "otro", cedula: "1053456780" }]);
    expect(repetida.aviso).toMatchObject({ rechazar: true });
  });

  it("si el préstamo se renovó o el pago ya no existe, solo se puede rechazar", async () => {
    const [r, a] = await listar([
      renovacion({
        prestamo: {
          ...PRESTAMO_DEL_DUENO,
          ciclo: 2,
          cuotas: PRESTAMO_DEL_DUENO.cuotas.map((c) => ({ ...c, ciclo: 2 })),
        },
      }),
      anulacion({ prestamo: { ...PRESTAMO_DEL_DUENO, abonos: [] } }),
    ]);
    expect(r.aviso?.rechazar).toBe(true);
    expect(a.aviso?.rechazar).toBe(true);
    const [sin] = await listar([renovacion({ prestamo: null })]);
    expect(sin).toMatchObject({ prestamo: null, valores: null, aviso: { rechazar: true } });
  });

  it("solo lee lo que sigue pendiente", async () => {
    const { consultas } = clienteFalso();
    await listarCambiosPendientes();
    expect(consultas.solicitudes_cambio).toContainEqual(["eq", "estado", "pendiente"]);
  });

  it("la anulación de otro préstamo no frena la renovación; un trabajador inactivo, sí", async () => {
    const [libre] = await listar([
      renovacion(),
      anulacion({ prestamo_id: "00000000-0000-4000-d000-0000000e0002" }),
    ]);
    expect(libre.aviso).toBeNull();
    const trabajador = { ...PRESTAMO_DEL_DUENO.trabajador, activo: false };
    const [inactivo] = await listar([
      renovacion({ prestamo: { ...PRESTAMO_DEL_DUENO, trabajador } }),
    ]);
    expect(inactivo.aviso?.texto).toContain("no está activo");
  });

  it("datos: avisa si el cliente cambió de dueño o de datos, y no si la cédula es la suya", async () => {
    const fila = pendiente("datos_cliente", { ...ANA, barrio: "Chipre", datos_antes: ANA });
    const suya = [{ id: CLIENTE, cedula: ANA.cedula }];
    expect((await listar([fila], suya))[0].aviso).toBeNull();
    const [ajeno] = await listar([{ ...fila, cliente: { ...ANA, trabajador_id: null } }], suya);
    expect(ajeno.aviso?.texto).toContain("ya no es de ese trabajador");
    const cliente = { ...ANA, telefono: "3009999999", trabajador_id: TRABAJADOR };
    const [cambiado] = await listar([{ ...fila, cliente }], suya);
    expect(cambiado.aviso?.texto).toContain("cambiaron después");
  });

  it("cuenta los pendientes y falla si la base falla", async () => {
    const { consultas } = clienteFalso({
      solicitudes_cambio: { data: null, error: null, count: 3 },
    });
    expect(await contarCambiosPendientes()).toBe(3);
    expect(consultas.solicitudes_cambio).toContainEqual(["eq", "estado", "pendiente"]);
    clienteFalso({ solicitudes_cambio: { data: null, error: { code: "x" }, count: null } });
    await expect(contarCambiosPendientes()).rejects.toThrow("No se pudieron contar");
  });
});

describe("T-32 · R-16: aprobar y rechazar", () => {
  it("la renovación manda lo que confirmó el dueño, su tasa y lo que vio en pantalla", async () => {
    const { rpc } = clienteFalso();
    const r = validarRenovacion(
      {
        prestamo: PRESTAMO,
        entregado: "50.000",
        fecha: "2026-12-21",
        meses: "2",
        frecuencia: "quincenal",
        tasa: "20",
        tasaDueno: "10",
      },
      {
        saldo: 270_000,
        hoy: "2026-12-24",
        limite: { desde: "2026-12-08", motivo: "abono" },
        trabajadorId: TRABAJADOR,
      },
    );
    if (!r.ok) throw new Error("la renovación de prueba no es válida");
    expect(await aprobarRenovacionPedida(ID, r.valor)).toEqual({ ok: true });
    expect(rpc).toEqual([
      {
        fn: "aprobar_renovacion_pedida",
        args: {
          p_solicitud_id: ID,
          p_entregado: 50_000,
          p_meses: 2,
          p_frecuencia: "quincenal",
          p_tasa: 2000,
          p_tasa_dueno: 1000,
          p_fecha: "2026-12-21",
          p_saldo_visto: 270_000,
          p_total_visto: r.valor.prestamo.calculo.total,
        },
      },
    ]);
  });

  it("los demás llaman a su función, siempre como administrador", async () => {
    const { rpc } = clienteFalso();
    await aprobarCorreccion(ID);
    await aprobarAnulacion(ID);
    await rechazarCambio(ID, "No");
    expect(rpc).toEqual([
      { fn: "aprobar_datos_cliente", args: { p_solicitud_id: ID } },
      { fn: "aprobar_anulacion_pedida", args: { p_solicitud_id: ID } },
      { fn: "rechazar_solicitud_cambio", args: { p_solicitud_id: ID, p_motivo: "No" } },
    ]);
    expect(requerirAdministrador).toHaveBeenCalledTimes(3);
  });

  it("55000 y P0002 son 'ya-resuelta'; PR001 trae su mensaje; lo demás no muestra el detalle", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const code of ["55000", "P0002"]) {
      clienteFalso({}, { error: { code, message: "x" } });
      expect(await aprobarCorreccion(ID)).toEqual({ ok: false, motivo: "ya-resuelta" });
    }
    clienteFalso({}, { error: { code: "PR001", message: "Cambió." } });
    expect(await aprobarCorreccion(ID)).toEqual({ ok: false, motivo: "falla", mensaje: "Cambió." });
    clienteFalso({}, { error: { code: "XX000", message: "interno" } });
    expect(await aprobarCorreccion(ID)).toEqual({ ok: false, motivo: "falla" });
  });

  it("R-12: sin el rol no se toca la base", async () => {
    clienteFalso();
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    requerirTrabajador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(aprobarAnulacion(ID)).rejects.toThrow("NEXT_REDIRECT");
    await expect(listarCambiosPendientes()).rejects.toThrow("NEXT_REDIRECT");
    await expect(contarCambiosPendientes()).rejects.toThrow("NEXT_REDIRECT");
    await expect(listarMisCambios()).rejects.toThrow("NEXT_REDIRECT");
    await expect(pedirAnulacion(ABONO, "x")).rejects.toThrow("NEXT_REDIRECT");
    await expect(cancelarSolicitud("pago", ID)).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });
});
