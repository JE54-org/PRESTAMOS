import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Desactiva las reglas de estilo que choquen con Prettier (Prettier manda en el formato).
  prettier,
  // eslint-config-next ya ignora .next, out, build y next-env.d.ts.
  globalIgnores(["coverage/**"]),
]);

export default eslintConfig;
