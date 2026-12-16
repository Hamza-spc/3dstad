import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Blocks } from "../lib/model";
import { createWalk } from "../lib/walk";

const blocks: Blocks = JSON.parse(readFileSync("public/seats.json", "utf8"));
let count = 0,
  shortest = Infinity,
  longest = 0,
  maxTurn = 0;
const gates = new Set<string>();
for (const [key, seats] of Object.entries(blocks)) {
  for (const seat of seats) {
    const [row, num, x, y, z] = seat;
    const route = createWalk(Number(key), seat);
    const { duration, chairTime, rowTime, gateTime, gateName, gate } = route;
    const id = [key, row, num].join("-");
    gates.add(gateName);
    const start = route.at(0),
      entry = route.at(gateTime),
      end = route.at(duration);
    assert.equal(start.phase, "Gate " + gateName);
    assert(
      Math.abs(start.position.clone().sub(gate).dot(route.out) - 12.8) < 1e-6,
    );
    assert(
      Math.hypot(entry.position.x - gate.x, entry.position.y - gate.y) < 0.001,
    );
    assert.equal(entry.phase, "Section " + key);
    const turn = route.at(rowTime);
    assert.equal(
      turn.phase,
      "Turn " + (route.direction > 0 ? "right" : "left") + " · Row " + row,
    );
    const arrival = route.at(chairTime);
    assert(
      Math.abs(
        Math.hypot(arrival.position.x - x, arrival.position.y - y) - 0.33,
      ) < 0.001,
      id,
    );
    assert.equal(end.phase, "Seat " + num);
    assert(
      Math.hypot(
        end.position.x - x,
        end.position.y - y,
        end.position.z - z - 1.19,
      ) < 1e-6,
      id,
    );
    const distance = Math.hypot(x, y);
    assert(Math.abs(x + Math.cos(end.heading) * distance) < 0.0001, id);
    assert(Math.abs(y + Math.sin(end.heading) * distance) < 0.0001, id);
    assert(Math.abs(z + 1.19 + Math.tan(end.pitch) * distance) < 0.0001, id);
    let last = start;
    const frames = Math.ceil(duration * 10);
    for (let i = 1; i <= frames; i++) {
      const next = route.at((i * duration) / frames);
      const angle = Math.acos(
        Math.min(1, Math.cos(next.heading - last.heading)),
      );
      maxTurn = Math.max(maxTurn, angle);
      assert(angle < 0.4, id + " heading " + angle);
      assert(next.position.distanceTo(last.position) < 0.55, id + " location");
      assert(Math.abs(next.pitch - last.pitch) < 0.2, id + " pitch");
      last = next;
    }
    count++;
    shortest = Math.min(shortest, duration);
    longest = Math.max(longest, duration);
  }
}
assert.equal(gates.size, 88);
assert.equal(count, 30000);
console.log(
  gates.size,
  "sections,",
  count,
  "walkthroughs,",
  shortest.toFixed(1),
  "to",
  longest.toFixed(1),
  "seconds. Largest change in heading per 0.1 s",
  maxTurn.toFixed(3),
  "radians.",
);
