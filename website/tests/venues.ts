import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import * as T from "three";
import type { Blocks } from "../lib/model";
import { initial, stadiumCamera } from "../lib/stadium";
import { accent, decodeGeometry } from "../lib/venues";
import themes from "../lib/venues.json";

const blocks: Blocks = JSON.parse(readFileSync("public/seats.json", "utf8"));
// Archived Blender reference assets are still reproducible outside the catalog.
assert.equal(themes.length, 5);
const fingerprints = new Set<string>();
const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
const ray = new T.Raycaster();
const target = new T.Vector3();
function asset(path: string) {
  const bytes = readFileSync("public/venues/" + path);
  const digest = createHash("sha256").update(bytes).digest("hex");
  assert(!fingerprints.has(digest), "Duplicate venue asset " + path);
  fingerprints.add(digest);
  return bytes;
}
for (const [fixture, theme] of themes.entries()) {
  const { id } = theme;
  assert.equal(asset(id + ".webp").toString("ascii", 8, 12), "WEBP");
  const pieces = ["shell", "district", "roof"].map((part) => {
    const raw = gunzipSync(asset(id + "-" + part + ".bin"));
    assert.equal(raw.byteLength % 27, 0);
    const mesh = decodeGeometry(new Uint8Array(raw).buffer, 100);
    assert(mesh.attributes.position.count > 10000);
    mesh.computeBoundingBox();
    assert(mesh.boundingBox!.max.z > 20);
    return new T.Mesh(mesh, material);
  });
  const masks = [0, 0];
  const samples = [];
  for (const [key, seats] of Object.entries(blocks)) {
    for (const q of seats) masks[Number(accent(fixture, +key, q))]++;
    const rear = seats.filter((q) => q[0] === seats.at(-1)![0]);
    samples.push(
      rear[0],
      rear[Math.floor(rear.length / 2)],
      rear[rear.length - 1],
    );
  }
  assert.equal(masks[0] + masks[1], 30000);
  assert(Math.min(...masks) > 3000);
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ]) {
    const cam = stadiumCamera(initial(w < h), w, h);
    const obscured = [];
    for (const q of samples) {
      target.set(q[2], q[3], q[4] + 0.54);
      ray.far = target.distanceTo(cam.position) - 0.01;
      ray.set(cam.position, target.sub(cam.position).normalize());
      if (ray.intersectObject(pieces[0], false).length)
        obscured.push([q[2], q[3]]);
    }
    assert.equal(
      obscured.length,
      0,
      id + " covered rear seats " + JSON.stringify(obscured.slice(0, 4)),
    );
  }
  console.log(
    id,
    masks,
    "seating pattern, unique assets and clear rear sight lines passed",
  );
}
