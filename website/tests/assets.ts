import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadGrain, skyProbe } from "../lib/surfaces";
import { renderBudget } from "../lib/render-budget";
import { loadLayout } from "../lib/designs";
import { applyRules } from "../lib/office";
import { chairModel, venueMeshes, venueRoof } from "../lib/venues";

async function checkAssets() {
  const requests: string[] = [];
  const fetch = globalThis.fetch;
  let fail = false;
  globalThis.fetch = async (input) => {
    const path = String(input);
    requests.push(path);
    assert.match(path, /^\/venues\/[a-z0-9-]+\.(bin|json|ktx2)$/);
    return fail
      ? new Response(null, { status: 503 })
      : new Response(new Uint8Array(readFileSync("public" + path)));
  };
  try {
    const signal = new AbortController().signal;
    const base = await loadLayout(10, signal);
    const closed = applyRules(base, [
      { venue: 10, block: 10001, seat: 1001, available: false },
    ]);
    assert.equal(closed[10001][0][6], 0);
    assert.equal((await loadLayout(10, signal))[10001][0][6], 1);
    await assert.rejects(loadLayout(10, AbortSignal.abort()), { name: "AbortError" });
    assert.deepEqual(requests, ["/venues/fes-layout.json"]);
    await loadLayout(9, signal);
    await loadLayout(10, signal);
    assert.equal(requests.length, 3, "only one expanded layout should be retained");

    requests.length = 0;
    fail = true;
    await assert.rejects(venueRoof(10), /Geometry/);
    fail = false;
    const roof = await venueRoof(10);
    assert.deepEqual(requests, ["/venues/fes-roof.bin", "/venues/fes-roof.bin"]);
    const meshes = await venueMeshes(10);
    assert.equal(meshes[1], roof);
    assert.deepEqual(requests.slice(2), [
      "/venues/fes-shell.bin",
      "/venues/fes-district.bin",
    ]);
    meshes.forEach((mesh) => mesh.dispose());
    requests.length = 0;
    fail = true;
    await assert.rejects(chairModel(8), /Geometry/);
    fail = false;
    const chair = await chairModel(8);
    for (const design of [5, 6, 7, 8, 9, 10]) assert.equal(chair, await chairModel(design));
    for (const value of chair.attributes.normal.array) assert(Number.isFinite(value));
    assert.deepEqual(requests, ["/venues/tangier-chair.bin", "/venues/tangier-chair.bin"]);
    chair.computeBoundingBox();
    assert(chair.boundingBox!.max.z > 0.9 && chair.boundingBox!.max.z < 1);
    chair.dispose();

    const grain = await loadGrain(signal);
    assert.equal(grain.mipmaps!.length, 9);
    for (const [level, mip] of grain.mipmaps!.entries()) {
      const n = 256 >> level;
      assert.equal(mip.width, n);
      assert.equal(mip.height, n);
      assert.equal(mip.data.byteLength, Math.ceil(n / 4) ** 2 * 8);
    }
    grain.dispose();
    fail = true;
    await assert.rejects(loadGrain(signal), /Surface texture/);
    for (const mode of ["day", "sunset", "night"] as const) {
      const probe = skyProbe(mode);
      const values = new Uint16Array(probe.image.data.buffer);
      assert(values.every(v => v < 0x7c00), "finite positive HDR samples");
      assert(values.some(v => v > 0x3c00), "HDR highlights");
      probe.dispose();
    }
    const caps = [1, 2, 3, 4].map(tier => renderBudget(2560, 1440, 2, 2, false, true, tier));
    assert(caps.every((v,i) => v > (caps[i-1] ?? 0)));
    assert(renderBudget(2560,1440,2,2,true,true) < caps[2]);
    console.log("ETC2 mip chain, HDR lighting and graphics budgets passed");
    console.log("Asset retries, layout eviction, live overrides and mesh reuse passed");
  } finally {
    globalThis.fetch = fetch;
  }
}
checkAssets().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
