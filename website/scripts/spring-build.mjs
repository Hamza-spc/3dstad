import { build } from "vite";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
await build({
  configFile: false,
  root: resolve("spring"),
  publicDir: resolve("public"),
  esbuild: { jsx: "automatic" },
  build: { outDir: resolve("../backend/target/ui"), emptyOutDir: true },
});
// Maven overlays new files on incremental builds. Do not ship earlier hashed bundles.
await rm(fileURLToPath(new URL("../../backend/target/classes/static/assets", import.meta.url)), {
  recursive: true,
  force: true,
});
