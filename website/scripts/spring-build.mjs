import { build } from "vite";
import { createHash } from "node:crypto";
import { readFile, readdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
// Reuse unchanged resources across releases without caching accounts or stock.
const revisions = {};
for (const folder of ["", "venues/", "boards/"]) {
  for (const file of await readdir(resolve("public", folder))) {
    if (!/\.(bin|json|webp|png|ktx2)$/.test(file)) continue;
    const data = await readFile(resolve("public", folder, file));
    revisions["/" + folder + file] = createHash("sha256")
      .update(data)
      .digest("hex")
      .slice(0, 16);
  }
}
await build({
  define: { __STADIUM_MEDIA__: JSON.stringify(revisions) },
  configFile: false,
  root: resolve("spring"),
  publicDir: resolve("public"),
  esbuild: { jsx: "automatic" },
  build: { outDir: resolve("../backend/target/ui"), emptyOutDir: true },
});
// Maven overlays new files on incremental builds. Do not ship earlier hashed bundles.
await rm(
  fileURLToPath(
    new URL("../../backend/target/classes/static/assets", import.meta.url),
  ),
  {
    recursive: true,
    force: true,
  },
);
