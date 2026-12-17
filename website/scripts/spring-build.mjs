import { build } from "vite";
import { resolve } from "node:path";
await build({
  configFile: false,
  root: resolve("spring"),
  publicDir: resolve("public"),
  esbuild: { jsx: "automatic" },
  build: { outDir: resolve("../backend/target/ui"), emptyOutDir: true },
});
