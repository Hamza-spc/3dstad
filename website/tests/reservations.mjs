import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const bank = JSON.parse(readFileSync("./lib/venue-inventory.json"))["5005"];
const seats = bank.counts.flatMap((n, r) =>
  Array.from({ length: n }, (_, i) => (r + 1) * 1000 + i + 1),
);
const fixture = 5;
const url = "http://127.0.0.1:5189/api/reservations?fixture=" + fixture;
const owners = [crypto.randomUUID(), crypto.randomUUID()];
function query(i, ids) {
  return fetch(url, {
    method: ids ? "POST" : "GET",
    headers: { "x-guest-key": owners[i], "Content-Type": "application/json" },
    body: ids
      ? JSON.stringify({ fixture, block: 5005, seats: ids, amount: 1 })
      : undefined,
  });
}
const state = await (await query(0)).json();
const [a, b, c] = seats.filter((k) => !state.sold.includes("5005-" + k));
assert.equal((await query(0, [a, a])).status, 400);
assert.equal((await query(0, [1234567])).status, 400);
assert.equal((await query(0, [])).status, 400);
let attempts = await Promise.all([query(0, [a, b]), query(1, [b, c])]);
console.log(
  "Concurrent responses:",
  attempts.map((r) => r.status),
);
assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
const winner = attempts.findIndex((r) => r.status === 201);
const [one, two] = await Promise.all([
  query(winner).then((r) => r.json()),
  query(1 - winner).then((r) => r.json()),
]);
assert.equal(one.tickets.length, 1);
assert.equal(one.tickets[0].amount, 360);
assert.equal(two.tickets.length, 0);
assert.equal(one.sold.length, state.sold.length + 2);
assert.ok(two.sold.includes("5005-" + b));
assert.equal((await query(winner, [b])).status, 409);
console.log(
  "Validation, price, persistence, privacy, atomicity and availability passed.",
);
