import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // scripts/: los scripts de despliegue (T-08a) se prueban como procesos aparte; la raíz, la
    // configuración de Next.
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts", "*.test.ts"],
    environment: "node",
  },
});
