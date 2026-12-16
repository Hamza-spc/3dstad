import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contains, groupSections, projectBoundary } from "../lib/sections";
import {
  cameraPath,
  initial,
  indexSeats,
  projectChairs,
  sectionPose,
  stadiumCamera,
  pick,
} from "../lib/stadium";
const spots = indexSeats(
  JSON.parse(readFileSync("public/seats.json", "utf8")),
  ["114-12010"],
);
const sections = groupSections(spots);
assert.equal(sections.size, 88);
assert.equal(new Set(spots.map((s) => s.id)).size, 30000);
assert.equal(
  sections.get(114)!.seats.find((p) => p.id === "114-12010")!.open,
  false,
);

for (const [w, h] of [
  [1440, 900],
  [390, 844],
  [844, 390],
  [320, 640],
]) {
  const wide = projectChairs(stadiumCamera(initial(w < h), w, h), spots, w, h);
  const failures: string[] = [];
  let checked = 0;
  for (const section of sections.values()) {
    const inBowl = wide.filter((p) => p.s.b === section.b);
    const target = inBowl[Math.floor(inBowl.length / 2)];
    assert.equal(pick(wide, target.x, target.y)?.s.b, section.b);
    const pose = sectionPose(section, w, h);
    const pathToSection = cameraPath(initial(w < h), pose, section, w, h);
    for (let i = 0; i <= 20; i++) {
      const shot = pathToSection(i / 20);
      const outline = projectBoundary(section, stadiumCamera(shot, w, h), w, h);
      const xs = outline.map((p) => p.x),
        ys = outline.map((p) => p.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
        cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      assert(cx > 0 && cx < w && cy > 0 && cy < h);
      if (i === 20)
        assert(Math.abs(cx - w / 2) < 0.01 && Math.abs(cy - h / 2) < 0.01);
    }
    const camera = stadiumCamera(pose, w, h);
    const path = projectBoundary(section, camera, w, h);
    const seats = projectChairs(camera, section.seats, w, h);
    assert.equal(seats.length, section.seats.length);
    for (const p of seats) {
      if (!contains(path, p.x, p.y)) failures.push(p.s.id);
      assert.equal(pick(seats, p.x, p.y)?.s.id, p.s.id);
      assert(p.x > 8 && p.x < w - 8 && p.y > 60 && p.y < h - 60);
      checked++;
    }
  }
  assert.equal(failures.length, 0, JSON.stringify(failures.slice(0, 12)));
  assert.equal(checked, 30000);
  console.log(
    w + " × " + h + " passed all 88 sections and " + checked + " seat centers",
  );
}
