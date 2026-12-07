// Estado de cuenta del cliente (R-07): lo que devuelve la función `cuenta_cliente` de la base,
// leído con cuidado, y el resumen de cada préstamo (saldo, cuotas cubiertas y la próxima).
// Lógica pura para poder probarla sin base. Los abonos cubren primero la cuota más antigua.
import { FRECUENCIAS, type Frecuencia } from "./prestamo";

export interface CuotaCuenta {
  numero: number;
  vence: string;
  valor: number;
}

export interface AbonoCuenta {
  valor: number;
  fecha: string;
}

export interface PrestamoCuenta {
  id: string;
  ciclo: number;
  capital: number;
  total: number;
  frecuencia: Frecuencia;
  numeroCuotas: number;
  valorCuota: number;
  desembolso: string;
  estado: "activo" | "pagado";
  abonado: number;
  cuotas: CuotaCuenta[];
  abonos: AbonoCuenta[];
}

export interface CuentaCliente {
  nombre: string;
  prestamos: PrestamoCuenta[];
}

export interface ResumenPrestamo {
  saldo: number;
  cuotasCubiertas: number;
  /** La primera cuota que no está cubierta del todo, con lo que le falta. */
  proxima: { numero: number; vence: string; falta: number } | null;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function entero(v: unknown): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new Error("Cuenta mal formada");
  return v;
}

function texto(v: unknown): string {
  if (typeof v !== "string") throw new Error("Cuenta mal formada");
  return v;
}

function fecha(v: unknown): string {
  const t = texto(v);
  if (!FECHA.test(t)) throw new Error("Cuenta mal formada");
  return t;
}

function lista(v: unknown): Record<string, unknown>[] {
  if (!Array.isArray(v)) throw new Error("Cuenta mal formada");
  return v as Record<string, unknown>[];
}

/** Lee la respuesta de `cuenta_cliente`; si no tiene la forma esperada, lanza un error. */
export function leerCuenta(datos: unknown): CuentaCliente {
  if (typeof datos !== "object" || datos === null) throw new Error("Cuenta mal formada");
  const d = datos as Record<string, unknown>;
  return {
    nombre: texto(d.nombre),
    prestamos: lista(d.prestamos).map((p) => {
      const frecuencia = texto(p.frecuencia);
      const estado = texto(p.estado);
      if (!FRECUENCIAS.includes(frecuencia as Frecuencia)) throw new Error("Cuenta mal formada");
      if (estado !== "activo" && estado !== "pagado") throw new Error("Cuenta mal formada");
      return {
        id: texto(p.id),
        ciclo: entero(p.ciclo),
        capital: entero(p.capital),
        total: entero(p.total),
        frecuencia: frecuencia as Frecuencia,
        numeroCuotas: entero(p.numero_cuotas),
        valorCuota: entero(p.valor_cuota),
        desembolso: fecha(p.desembolso),
        estado,
        abonado: entero(p.abonado),
        cuotas: lista(p.cuotas).map((q) => ({
          numero: entero(q.numero),
          vence: fecha(q.vence),
          valor: entero(q.valor),
        })),
        abonos: lista(p.abonos).map((a) => ({ valor: entero(a.valor), fecha: fecha(a.fecha) })),
      };
    }),
  };
}

/** Saldo, cuotas cubiertas y próxima cuota, aplicando lo abonado a la cuota más antigua. */
export function resumirPrestamo(
  p: Pick<PrestamoCuenta, "total" | "abonado" | "cuotas">,
): ResumenPrestamo {
  const saldo = Math.max(0, p.total - p.abonado);
  let restante = p.abonado;
  let cuotasCubiertas = 0;
  let proxima: ResumenPrestamo["proxima"] = null;
  const ordenadas = [...p.cuotas].sort((a, b) => a.numero - b.numero);
  for (const q of ordenadas) {
    if (restante >= q.valor) {
      restante -= q.valor;
      cuotasCubiertas += 1;
      continue;
    }
    proxima = { numero: q.numero, vence: q.vence, falta: q.valor - restante };
    break;
  }
  return { saldo, cuotasCubiertas, proxima };
}
