import estilos from "./marca.module.css";

/** Monograma JE: la J en lima clara y la E en lima fuerte sobre verde billete. */
export function Monograma({ tamano = 36 }: { tamano?: number }) {
  return (
    <svg
      className={estilos.monograma}
      width={tamano}
      height={tamano}
      viewBox="0 0 32 32"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#00463c" />
      <path fill="#e6f5c8" d="M9 9h6v9.5a4.5 4.5 0 0 1-9 0V17h3v1.5a1.5 1.5 0 0 0 3 0V12H9z" />
      <path fill="#b9e27a" d="M17 9h8v3h-5v2.5h4.5v3H20V20h5v3h-8z" />
    </svg>
  );
}

/** Logotipo completo: monograma y nombre. */
export function Marca() {
  return (
    <span className={estilos.marca}>
      <Monograma />
      <span className={estilos.nombre}>
        Préstamos <b>JE</b>
      </span>
    </span>
  );
}
