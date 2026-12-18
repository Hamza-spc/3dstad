import assert from "node:assert/strict";
import { personalize, parse, empty, rankMatches } from "../lib/atlas";
import { demo } from "../lib/office";
const pair = parse("Two seats in Tunisia under €95", demo, empty);
assert.equal(pair.fixture, 10);
assert.equal(pair.prefs.count, 2);
assert.equal(pair.prefs.budget, "95");
const context = {
  fixture: pair.fixture,
  prefs: pair.prefs,
  favorites: { 10: 2 },
};
const follow = parse("closer to the pitch", demo, context);
assert.equal(follow.fixture, 10);
assert.equal(follow.prefs.sort, "near");
assert.equal(follow.prefs.count, 2);
assert.equal(rankMatches(demo, context)[0].id, 10);
for (const [text, fixture, count, price] of [
  ["Deux places pour le Sénégal à moins de 90 €", 6, 2, "90"],
  ["جوج بلايص فاس ب 80 اورو", 10, 2, "80"],
  ["أريد ٣ تذاكر لمباراة مصر بأقل من ٧٠ يورو", 7, 3, "70"],
  ["4 seats for Germany below 130", 8, 4, "130"],
] as const) {
  const r = parse(text, demo, empty);
  assert.deepEqual(
    [r.action, r.fixture, r.prefs.count, r.prefs.budget],
    ["seats", fixture, count, price],
  );
}
assert.equal(
  parse("wheelchair space with one companion", demo, empty).prefs.access,
  "bay",
);
assert.equal(parse("My tickets", demo, empty).action, "wallet");
assert.equal(
  parse("How can I get a refund for an extra ticket?", demo, empty).action,
  undefined,
);
assert.equal(parse("Suggest a match in Rabat", demo, empty).fixture, 6);
const preferred = {
  price: 45,
  metres: 18,
  score: 79,
  block: 5001,
  seats: [1001],
  preview: 0,
};
const alternative = { ...preferred, price: 125, score: 80 };
assert.equal(
  personalize(
    [alternative, preferred],
    { ...context, views: [preferred] },
    context.prefs,
  )[0],
  preferred,
);
assert.equal(
  parse("wheelchair space and one companion", demo, empty).prefs.count,
  2,
);
assert.equal(parse("tickets for France", demo, empty).action, "unlisted");
console.log(
  "Atlas languages, price, contextual search, personal ranking and help routing passed.",
);
const distance = parse("2 seats under 25 metres", demo, empty);
assert.equal(distance.prefs.distance, "25");
assert.equal(distance.prefs.budget, "");
assert.equal(
  parse("What is the weather in Rabat?", demo, empty).action,
  undefined,
);
const tournament = [
  ...demo,
  { ...demo[0], id: 77, home: "Egypt", away: "Tunisia", cup_no: 25 },
];
assert.equal(parse("Egypt vs Tunisia", tournament, empty).fixture, 77);
assert.equal(parse("Seats for Tunisia", tournament, empty).fixture, 10);
