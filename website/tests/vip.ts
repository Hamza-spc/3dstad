import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import {
  accessType,
  bankFor,
  expandLayout,
  gateCode,
  profiles,
  type Bank,
} from "../lib/designs";
import { available } from "../lib/finder";
import { code, cost, matches } from "../lib/model";
import { applyRules } from "../lib/office";
import {
  boxForSeat,
  firstBox,
  galleryCutover,
  galleryOpened,
  openVipSeat,
  vipBoxes,
  vipStep,
} from "../lib/vip";
import {
  boxView,
  doorY,
  gateY,
  passageX,
  roomRotation,
  settle,
  vipEye,
  vipRoute,
  vipView,
  wrapAngle,
  type Shot,
} from "../lib/vip-route";
import { seatEye } from "../lib/walk";
import { insideSuite, leaveChair } from "../lib/suite-walk";
import { skyboxDesign } from "../lib/skybox-design";

const close = (a: number, b: number) =>
  assert(Math.abs(a - b) < 1e-7, a + " != " + b);
function same(a: Shot, b: Shot) {
  close(a.position.distanceTo(b.position), 0);
  close(wrapAngle(a.yaw - b.yaw), 0);
  close(a.tilt, b.tilt);
  close(a.fov, b.fov);
}
const aspects = [390 / 844, 1, 16 / 9, 2.31];
const vertical = new Vector3(0, 0, 1);
const seen = new Set<string>();
let accessible = 0,
  rooms = 0;
for (const [i, venue] of profiles.entries()) {
  const banks: Bank[] = JSON.parse(
    readFileSync("public/venues/" + venue.id + "-layout.json", "utf8"),
  );
  const blocks = expandLayout(venue.design, banks);
  const boxes = vipBoxes(venue.design, blocks);
  assert(boxes.length >= 2);
  assert.equal(boxes.length, new Set(boxes.map((b) => b.key)).size);
  rooms += boxes.length;
  const sold = new Set<string>();
  const chosen = boxes[0];
  const disabled = applyRules(blocks, [
    {
      block: chosen.block,
      venue: venue.design,
      seat: chosen.chairs[0].id,
      available: false,
    },
  ]);
  const adjusted = vipBoxes(venue.design, disabled)[0];
  assert.deepEqual(
    chosen.chairs.map((c) => c.id),
    adjusted.chairs.map((c) => c.id),
  );
  assert(!openVipSeat(adjusted, adjusted.chairs[0], sold));
  assert(openVipSeat(adjusted, adjusted.chairs[1], sold));
  assert.equal(firstBox(boxes, sold, 0, []), 0);
  for (const c of chosen.chairs) sold.add(chosen.block + "-" + c.id);
  assert.notEqual(firstBox(boxes, sold, 0, []), 0);
  sold.clear();
  for (const [index, box] of boxes.entries()) {
    const b = box.block;
    assert.equal(box.gate, gateCode(b));
    assert.equal(
      cost(i, b, matches[i].base),
      matches[i].base + venue.prices[3],
    );
    assert.equal(box.chairs.length, 11);
    assert.equal(
      box.chairs.filter((c) => c.bay).length,
      Number(box.levelAccess),
    );
    assert.equal(box.chairs.filter((c) => c.z === 0).length, 5);
    for (const c of box.chairs) {
      const key = b + "-" + c.id;
      assert(!seen.has(key), "VIP seat mapped twice " + key);
      seen.add(key);
      assert.equal(c.id, code(c.q));
      assert.equal(
        c.q,
        blocks[b].find((q) => code(q) === c.id),
      );
      assert.equal(firstBox(boxes, sold, b, [c.id]), index);
      const restored = boxForSeat(b, c.id, blocks);
      assert.equal(restored?.box.key, box.key);
      assert.deepEqual(restored?.chair, c);
      const choice = { block: b, seats: [c.id], preview: 0 };
      assert(openVipSeat(box, c, sold) && available(choice, blocks, sold));
      sold.add(key);
      assert(!openVipSeat(box, c, sold) && !available(choice, blocks, sold));
      sold.clear();
      const path = vipRoute(c);
      const start = path.at(0, 1);
      const gate = path.at(path.checkTime, 1);
      assert(
        start.position.y < gate.position.y && gate.position.y < gateY - 1.2,
      );
      assert(gateY < doorY && path.at(path.gateTime, 1).position.y > doorY);
      if (c.bay) accessible++;
      for (const aspect of aspects) {
        const final = vipView(c, aspect);
        same(settle(c, aspect, 0), boxView(aspect));
        same(settle(c, aspect, 1), final);
        same(path.at(path.duration, aspect), final);
        const exit = leaveChair(c, final.yaw, final.tilt, true);
        same(exit.at(0, aspect), final);
        for (let t = 0.45; t < exit.duration; t += 1 / 30) {
          const { x, y, z } = exit.at(t, aspect).position;
          assert(insideSuite(x, y, true), "Blocked VIP aisle " + key);
          if (c.z) close(z, 1.59 + vipStep);
        }
        const { position, yaw } = exit.at(exit.duration, aspect);
        assert(position.y < -3.05);
        for (let d = 0; d < 2; d += 0.05)
          assert(insideSuite(position.x + d * Math.sin(yaw), position.y + d * Math.cos(yaw), true));
        const eye = seatEye(c.q);
        close(final.position.distanceTo(vipEye(c)), 0);
        const ray = new Vector3(
          Math.sin(final.yaw),
          Math.cos(final.yaw),
          Math.tan(final.tilt),
        )
          .normalize()
          .applyAxisAngle(vertical, roomRotation(c));
        close(ray.dot(eye.normalize()), -1);
      }
      let last = start;
      for (let t = 0.075; t < path.duration; t += 0.075) {
        const frame = path.at(t, 1);
        assert(
          frame.position.distanceTo(last.position) < 0.3,
          "Abrupt step " + key,
        );
        assert(
          Math.abs(wrapAngle(frame.yaw - last.yaw)) < 0.29,
          "Abrupt turn " + key,
        );
        if (frame.position.y <= doorY)
          assert(Math.abs(frame.position.x - passageX) < 0.04);
        if (accessType(b, c.id) && t < path.chairTime - 0.54) {
          close(frame.position.z, 1.63 + vipStep);
        }
        last = frame;
      }
    }
  }
  console.log(
    venue.id,
    boxes.length,
    "boxes, all seat IDs, prices, gate stops and routes verified",
  );
}
for (const aspect of aspects) {
  const route = vipRoute(undefined);
  same(route.at(route.duration, aspect), boxView(aspect));
}
console.log(
  rooms,
  "VIP boxes,",
  seen.size,
  "distinct reservable places including",
  accessible,
  "wheelchair spaces",
);

// Three additional room experiences share live premium inventory, never VIP IDs.
import { skyboxes } from "../lib/vip";
const suites = new Set<string>();
const styles = new Set<string>();
const hostedCutover = galleryCutover("wc2030-morocco.pages.dev");
assert.equal(galleryCutover("localhost"), Date.parse("2026-12-24T16:39:00Z"));
assert.equal(galleryCutover("127.0.0.1"), galleryCutover("localhost"));
assert.equal(galleryCutover("release.wc2030-morocco.pages.dev"), hostedCutover);
assert(hostedCutover > galleryCutover("localhost"));
const legacyPanoramic = [5136, 6127, 7024, 8130, 9027, 10024];
for (const venue of profiles) {
  const blocks = expandLayout(
    venue.design,
    JSON.parse(
      readFileSync("public/venues/" + venue.id + "-layout.json", "utf8"),
    ),
  );
  const rooms = skyboxes(venue.design, blocks);
  assert.equal(rooms.length, 3);
  const ids = rooms.map((room) => room.block).sort((a, b) => a - b);
  assert.deepEqual(ids, [ids[1] - 1, ids[1], ids[1] + 1]);
  assert.equal(new Set(ids.map((id) => bankFor(id)?.level)).size, 1);
  const design = skyboxDesign(ids[0]);
  styles.add(design.style);
  for (const id of ids) assert.equal(skyboxDesign(id), design);
  const old = legacyPanoramic[venue.design - 5];
  const { counts } = bankFor(old)!;
  const row = counts.length - 2;
  const first = row * 1000 + Math.floor((counts[row - 1] - 5) / 2) + 1;
  for (let id = first; id < first + 5; id++) {
    assert.equal(boxForSeat(old, id, blocks), undefined);
    assert.equal(boxForSeat(old, id, blocks, galleryOpened), undefined);
    const pass = boxForSeat(old, id, blocks, galleryOpened - 1);
    assert.equal(pass?.box.suite, 2);
    assert.equal(pass?.chair.id, id);
  }
  for (const box of rooms) {
    assert.equal(box.chairs.length, 5);
    for (const c of box.chairs) {
      const key = box.block + "-" + c.id;
      assert(!seen.has(key) && !suites.has(key));
      suites.add(key);
      assert.equal(code(c.q), c.id);
      assert.equal(boxForSeat(box.block, c.id, blocks)?.box.key, box.key);
      assert.equal(boxForSeat(box.block, c.id, blocks, galleryOpened)?.box.key, box.key);
      assert.equal(boxForSeat(box.block, c.id, blocks, galleryOpened - 1)?.box.key,
        box.suite === 2 ? undefined : box.key);
      assert.equal(openVipSeat(box, c, new Set([key])), false);
      assert.equal(box.gate, gateCode(box.block));
      const route = vipRoute(c);
      same(route.at(route.duration, 1.6), vipView(c, 1.6));
      for (const aspect of aspects) {
        const seat = vipView(c, aspect);
        const exit = leaveChair(c, seat.yaw, seat.tilt);
        same(exit.at(0, aspect), seat);
        for (let t = 0.45; t < exit.duration; t += 1 / 30) {
          const { x, y } = exit.at(t, aspect).position;
          assert(insideSuite(x, y), "Blocked exit from " + key);
        }
        // Verify we can actually walk into the room, not just move the camera.
        const { position, yaw } = exit.at(exit.duration, aspect);
        assert(position.y < -1.45);
        for (let d = 0; d < 2; d += 0.05)
          assert(insideSuite(position.x + d * Math.sin(yaw), position.y + d * Math.cos(yaw)));
      }
    }
  }
}
assert.equal(suites.size, 90);
assert.equal(styles.size, 6);
for (let y = -1.8; y < 2; y += 0.05) assert(insideSuite(-5.18, y));
assert(!insideSuite(0, -1.1));
assert(!insideSuite(-2.2, -3.2));
assert(!insideSuite(1.9, -6.4));
console.log(
  "18 skyboxes, 90 distinct balcony seats, room collisions and route endpoints passed",
);
