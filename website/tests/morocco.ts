import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import {
  expandLayout,
  profiles,
  gateCode,
  scaleFor,
  type Bank,
} from "../lib/designs";
import { matches, cost, tier } from "../lib/model";
import { groupSections, projectBoundary, contains } from "../lib/sections";
import {
  indexSeats,
  initial,
  stadiumCamera,
  sectionCandidates,
  projectChairs,
  sectionPose,
  pick,
  cameraPath,
} from "../lib/stadium";
import { boardGeometry } from "../lib/boards";
import { seatFinish, seatPalette } from "../lib/venues";
import { createWalk, seatEye, waypointSize } from "../lib/walk";

assert.deepEqual(
  matches.map((m) => m.place),
  profiles.map((p) => p.name),
);
assert.deepEqual(
  matches.map((m) => m.id),
  [5, 6, 7, 8, 9, 10],
);
const inventory = JSON.parse(readFileSync("lib/venue-inventory.json", "utf8"));
const assets = new Set<string>(),
  gates = new Set<string>();
let total = 0;
for (const venue of profiles) {
  const { design, id, sections, capacity } = venue;
  const prefix = "public/venues/" + id + "-";
  for (const part of ["bowl", "shell", "roof", "district"]) {
    const triangles = gunzipSync(readFileSync(prefix + part + ".bin"));
    assert(triangles.length > 0 && triangles.length % 27 === 0);
    const signature = createHash("sha256").update(triangles).digest("hex");
    assert(!assets.has(signature), id + " duplicate " + part);
    assets.add(signature);
  }
  const banks: Bank[] = JSON.parse(
    readFileSync(prefix + "layout.json", "utf8"),
  );
  const blocks = expandLayout(design, banks);
  // Check the rendered LED faces, not only the nominal stadium axes.
  const boards = boardGeometry(design);
  const strip = boards.attributes.position;
  for (let i = 0; i < banks.filter(b => b.level === 0).length * 2; i += 2) {
    const x = strip.getX(i), y = strip.getY(i);
    const dx = strip.getX(i + 2) - x, dy = strip.getY(i + 2) - y;
    for (const cx of [-52.5, 52.5]) {
      for (const cy of [-34, 34]) {
        const margin = (dx * (cy - y) - dy * (cx - x)) / Math.hypot(dx, dy);
        assert(margin > 4, id + " pitch corner too close to advertising boards");
      }
    }
  }
  boards.dispose();
  if (id === "tangier") {
    const finishes = new Set<number>();
    for (const bank of banks) {
      assert.deepEqual(bank.finishes?.map(row => row.length), bank.counts);
      for (const seat of blocks[bank.block]) {
        const finish = seatFinish(design, bank.block, seat);
        assert.equal(finish, Number(bank.finishes![seat[0] - 1][seat[1] - 1]));
        finishes.add(finish);
      }
    }
    assert.deepEqual(finishes, new Set(seatPalette(design).map((_, i) => i)));
    // Each letter is built from the seats of one upper bank.
    const letters = new Set<string>();
    for (let block = 8216; block >= 8211; block--) {
      const pattern = blocks[block].map(q => seatFinish(design, block, q));
      assert.deepEqual(new Set(pattern), new Set([0, 1]));
      letters.add(pattern.join(""));
    }
    assert.equal(letters.size, 6);
  }
  const spots = indexSeats(blocks, []);
  assert.equal(spots.length, capacity);
  assert.equal(new Set(spots.map((s) => s.id)).size, capacity);
  const groups = groupSections(spots);
  assert.equal(groups.size, sections);
  const candidates = sectionCandidates(groups);
  const counts = [0, 0, 0, 0];
  for (const bank of banks) {
    const { block, gate, zone, level } = bank;
    assert.deepEqual(inventory[block], { zone, counts: bank.counts });
    assert.equal(tier(block), level);
    assert.equal(cost(design, block, 50), 50 + venue.prices[zone]);
    assert(!gates.has(gate));
    gates.add(gate);
    counts[zone] += blocks[block].length;
    const section = groups.get(block)!;
    const first = createWalk(block, blocks[block][0]);
    for (const seat of blocks[block]) {
      const route = createWalk(block, seat);
      assert.equal(route.gateName, gateCode(block));
      const turn = route.at(route.rowTime).position;
      assert(Math.hypot(turn.x - route.aisle.x, turn.y - route.aisle.y) < 1e-6);
      const entrance = first.gate.clone();
      if (route.accessible) {
        entrance.addScaledVector(first.out, 1.25);
        assert.equal(
          route.at(route.rowTime).position.z,
          route.at(0).position.z,
        );
      }
      assert(route.gate.distanceTo(entrance) < 0.15, "Gate alignment " + gate);
      assert(
        route
          .at(route.gateTime)
          .position.clone()
          .setZ(route.gate.z)
          .distanceTo(route.gate) < 1e-5,
      );
      // The landing stays still while the camera turns and zooms. The
      // resting arrow tip should be just below the centre of the frame.
      const entry = route.at(route.gateTime);
      const mid = (route.gateTime + route.resumeTime) / 2;
      const focus = route.at(mid);
      assert.equal(entry.zoom, 1);
      assert(focus.zoom > 1 && focus.zoom <= 6);
      assert.deepEqual(focus.position, entry.position);
      const delta = route.target.clone().sub(focus.position);
      const distance = Math.hypot(delta.x, delta.y);
      const { tip } = waypointSize(distance, route.accessible === "Wheelchair space");
      assert(Math.abs(distance * Math.cos(focus.heading) - delta.x) < 1e-6);
      assert(Math.abs(distance * Math.sin(focus.heading) - delta.y) < 1e-6);
      assert(Math.abs(distance * Math.tan(focus.pitch) - delta.z - tip) < 0.2);
      assert.deepEqual(route.at(mid + 0.35), focus);
      const resume = route.at(route.resumeTime);
      assert.equal(resume.zoom, 1);
      assert(resume.position.distanceTo(entry.position) < 1e-6);
      assert(Math.abs(resume.heading - entry.heading) < 1e-6);
      assert(Math.abs(resume.pitch - entry.pitch) < 1e-6);
      if (seat[1] === 1 || route.accessible) {
        const direct = createWalk(block, seat, false);
        assert.equal(direct.resumeTime, direct.gateTime);
        const after = route.at(route.resumeTime + 0.3);
        assert(after.position.distanceTo(entry.position) > 0);
        assert(after.position.distanceTo(direct.at(direct.gateTime + 0.3).position) < 1e-6);
      }
      const end = route.at(route.duration);
      assert(end.position.distanceTo(seatEye(seat)) < 1e-6);
      assert(
        Math.abs(
          end.position.z + Math.tan(end.pitch) * Math.hypot(seat[2], seat[3]),
        ) < 1e-5,
      );
      if (seat[1] === 1 || seat[1] === bank.counts[seat[0] - 1]) {
        let last = route.at(0);
        for (let t = 0.1; t < route.duration; t += 0.1) {
          const frame = route.at(t);
          assert(
            frame.position.distanceTo(last.position) < 0.55,
            "Step " + gate,
          );
          assert(
            Math.acos(Math.min(1, Math.cos(frame.heading - last.heading))) <
              0.4,
            "Heading " + gate,
          );
          last = frame;
        }
      }
    }
    for (const [w, h] of [
      [1360, 840],
      [390, 844],
      [844, 390],
    ]) {
      const from = { ...initial(w < h), size: scaleFor(design) };
      const to = sectionPose(section, w, h);
      const transition = cameraPath(from, to, section, w, h);
      for (let t = 0; t <= 1; t += 0.25) {
        const outline = projectBoundary(
          section,
          stadiumCamera(transition(t), w, h),
          w,
          h,
        );
        assert(
          outline.some((p) => p.x > 0 && p.x < w && p.y > 0 && p.y < h),
          "Camera " + block + " " + w + " " + t,
        );
      }
      const camera = stadiumCamera(to, w, h);
      if (bank === banks[0]) {
        const nearby = candidates(camera);
        assert(nearby.length < capacity / 2);
        const projected = (items: typeof nearby) =>
          projectChairs(camera, items, w, h).map(({ s }) => s.id).sort();
        assert.deepEqual(projected(nearby), projected(spots));
        if (w === 1360) console.log(id, nearby.length, "projection candidates");
      }
      const boundary = projectBoundary(section, camera, w, h);
      const chairs = projectChairs(camera, section.seats, w, h);
      assert.equal(chairs.length, section.seats.length);
      for (const p of chairs) {
        assert(
          p.x > 8 && p.x < w - 8 && p.y > 60 && p.y < h - 60,
          "Framing " + p.s.id,
        );
        assert(contains(boundary, p.x, p.y), "Outline " + p.s.id);
        assert.equal(pick(chairs, p.x, p.y)?.s.id, p.s.id);
      }
    }
  }
  assert.deepEqual(counts, venue.zoneCounts);
  total += capacity;
  console.log(
    id,
    capacity,
    "seats,",
    sections,
    "sections and gate routes passed",
  );
}
assert.equal(total, 377957);
assert.equal(gates.size, 608);
assert.equal(assets.size, 24);
