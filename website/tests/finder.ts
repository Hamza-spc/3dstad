import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accessType, expandLayout, profiles, type Bank } from "../lib/designs";
import { available, defaults, distance, recommend } from "../lib/finder";
import { code, cost, matches } from "../lib/model";
import { applyRules } from "../lib/office";
import { createWalk } from "../lib/walk";

let bays = 0;
for (const [i, venue] of profiles.entries()) {
  const banks: Bank[] = JSON.parse(
    readFileSync("public/venues/" + venue.id + "-layout.json", "utf8"),
  );
  const blocks = expandLayout(venue.design, banks);
  const { base } = matches[i];
  const sold = new Set<string>();
  for (const b of banks.filter((b) => b.level === 0)) {
    assert.equal(b.counts.length, venue.accessRow);
    const places = blocks[b.block].filter((q) => accessType(b.block, code(q)));
    assert.equal(places.length, 7);
    assert.equal(accessType(b.block, code(places[0])), "Wheelchair space");
    bays++;
    for (const q of places) {
      const walk = createWalk(b.block, q);
      assert.equal(walk.accessible, accessType(b.block, code(q)));
      for (let t = 0; t < walk.chairTime - 0.4; t += 0.2)
        assert.equal(walk.at(t).position.z, walk.at(0).position.z);
    }
  }
  for (const access of ["standard", "level", "bay"] as const) {
    for (let count = 1; count <= 6; count++) {
      const choices = recommend(blocks, sold, base, {
        ...defaults,
        access,
        count,
      });
      assert.equal(choices.length, 6);
      assert.equal(new Set(choices.map((c) => c.block)).size, 6);
      for (const [j, c] of choices.entries()) {
        assert(available(c, blocks, sold));
        assert(!j || c.score <= choices[j - 1].score);
        assert.equal(c.seats.length, count);
        assert.equal(c.price, cost(i, c.block, base));
        for (const [k, id] of c.seats.entries()) {
          assert.equal(id, c.seats[0] + k);
          assert.equal(Math.floor(id / 1000), Math.floor(c.seats[0] / 1000));
          const kind = accessType(c.block, id);
          if (access !== "standard") assert(kind);
          assert.equal(
            kind === "Wheelchair space",
            access === "bay" && k === 0,
          );
        }
      }
    }
  }
  const first = recommend(blocks, sold, base, { ...defaults, count: 3 })[0];
  sold.add(first.block + "-" + first.seats[1]);
  assert(!available(first, blocks, sold));
  const changed = applyRules(blocks, [
    { venue: 1, block: first.block, seat: 0, available: false },
  ]);
  assert(
    recommend(changed, sold, base, { ...defaults, count: 3 }).every(
      (c) => c.block !== first.block && available(c, changed, sold),
    ),
  );
  const section = blocks[first.block].filter((q) =>
    first.seats.includes(code(q)),
  );
  assert.equal(
    recommend({ [first.block]: section }, sold, base, { ...defaults, count: 2 })
      .length,
    0,
  );
  const low = recommend(blocks, sold, base, {
    ...defaults,
    sort: "price",
    budget: String(base),
  });
  assert(low.length > 0 && low.every((c) => c.price === base));
  assert.equal(
    recommend(blocks, sold, base, { ...defaults, budget: String(base - 1) })
      .length,
    0,
  );
  const near = recommend(blocks, sold, base, {
    ...defaults,
    sort: "near",
    count: 4,
    distance: "30",
  });
  assert(near.length > 0);
  for (const [j, c] of near.entries()) {
    assert(!j || c.metres >= near[j - 1].metres);
    for (const id of c.seats)
      assert(distance(blocks[c.block].find((q) => code(q) === id)!) <= 30);
  }
  console.log(
    venue.id,
    "adjacency, accessibility, availability, price and distance passed",
  );
}
assert.equal(bays, 196);
