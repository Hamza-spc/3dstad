import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

export async function verifyCup(admin, fan, second) {
  assert.match(process.env.PGDATABASE, /^tifo_qa_[0-9]+$/);
  let cup = await fan("tournament");
  assert.equal(cup.games.length, 104);
  assert.equal(Object.values(cup.tables).flat().length, 48);
  assert.equal(
    new Set(
      cup.games.slice(0, 72).map((g) => [g.home, g.away].sort().join("-")),
    ).size,
    72,
  );
  assert.equal(
    new Set(cup.games.map((g) => g.kickoff.slice(0, 10) + g.place)).size,
    104,
  );
  assert.equal(cup.games.filter((g) => g.open).length, 72);
  const score = async (number, hg, ag, hp = null, ap = null, status = 200) => {
    const result = await admin(
      "admin/tournament/score",
      { number, hg, ag, hp, ap, revision: cup.revision },
      status,
    );
    if (status === 200) cup = result;
  };
  await fan(
    "admin/tournament/score",
    { number: 1, hg: 1, ag: 0, revision: 0 },
    403,
  );
  await score(73, 1, 0, null, null, 409);
  for (let i = 0; i < 2; i++) {
    cup = await admin("admin/tournament/swap", {
      first: "BRA",
      second: "DEN",
      revision: cup.revision,
    });
    assert.equal(cup.games[0].away, i ? "Brazil" : "Denmark");
  }
  await admin(
    "admin/tournament/score",
    { number: 1, hg: 1, ag: 2, revision: 0 },
    409,
  );
  const match = cup.games[0],
    fixture = match.fixture;
  const catalog = await fan("catalog");
  const current = catalog.find((m) => m.id === fixture);
  const {
    id,
    home,
    away,
    venue,
    kickoff,
    opens,
    closes,
    base,
    selling,
    cancel_hours,
  } = current;
  const change = {
    id,
    home,
    away,
    venue,
    kickoff,
    opens,
    closes,
    base,
    selling,
    cancelHours: cancel_hours,
  };
  await admin(
    "admin/fixtures",
    { ...change, kickoff: "2030-08-21T10:00:00Z" },
    409,
  );
  await admin("admin/fixtures", { ...change, home: "Other team" }, 409);
  await admin("admin/fixtures", change);
  cup = await fan("tournament");
  const seat = {
    fixture,
    block: match.design * 1000 + 1,
    seats: [1001],
    amount: match.base + 35,
  };
  const room = (c, action) => c("room", { fixture, action });
  await fan("admin/rooms", { fixture, places: 1 }, 403);
  await admin("admin/rooms", { fixture, places: 1 });
  assert((await room(fan, "join")).admitted);
  assert.equal((await room(second, "join")).position, 1);
  assert((await room(second, "watch")).watching);
  await second("holds", seat, 409);
  const hold = await fan("holds", seat);
  await score(1, 2, 0, null, null, 409);
  await fan("release", { booking: hold.booking });
  for (let i = 0; i < 20; i++) {
    if (
      (await second("notifications")).items.some(
        (n) => n.kind === "seatReleased",
      )
    )
      break;
    await wait(500);
  }
  assert(
    (await second("notifications")).items.some(
      (n) => n.kind === "seatReleased",
    ),
  );
  assert((await second("room?fixture=" + fixture)).admitted);
  await admin("admin/rooms", { fixture, places: 0 });
  const override = {
    venue: current.venue,
    block: seat.block,
    seat: seat.seats[0],
  };
  await admin("admin/availability", { ...override, available: false });
  assert((await room(fan, "watch")).watching);
  await admin("admin/availability", { ...override, available: null });
  for (
    let n = 0;
    n < 20 && (await fan("room?fixture=" + fixture)).watching;
    n++
  )
    await wait(500);
  assert.equal((await fan("room?fixture=" + fixture)).watching, false);
  assert(
    (await fan("notifications")).items.some(
      (n) => n.kind === "seatReleased" && n.fixture === fixture,
    ),
  );
  await fan("admin/attendance?fixture=5", undefined, 403);
  assert.equal(
    (await admin("admin/attendance?fixture=5")).sections.length,
    144,
  );
  assert(
    Array.isArray(await admin("admin/sales?from=2026-01-01&to=2030-12-31")),
  );
  assert(Array.isArray(await admin("admin/service")));
  for (let i = 1; i <= 72; i++) await score(i, i % 3, (i + 1) % 2);
  const qualified = Object.values(cup.tables)
    .flat()
    .filter((t) => t.qualified);
  assert.equal(qualified.length, 32);
  assert(qualified.every((t) => t.played === 3));
  const pairings = cup.games.slice(72, 88);
  assert.equal(new Set(pairings.flatMap((g) => [g.home, g.away])).size, 32);
  const pool = (name) => qualified.find((t) => t.team.name === name).team.pool;
  assert(
    pairings.every((g) => g.ready && g.open && pool(g.home) !== pool(g.away)),
  );
  await score(73, 1, 1, null, null, 400);
  await score(73, 1, 1, 4, 5);
  await score(1, null, null, null, null, 409);
  for (let i = 74; i <= 104; i++) await score(i, 2, 0);
  assert.equal(cup.games[88].home, cup.games[72].away);
  assert.equal(cup.games[102].home, cup.games[100].away);
  assert.equal(cup.games[103].away, cup.games[101].home);
  assert.equal(cup.champion, cup.games[103].home);
  assert(!cup.games.some((g) => g.open));
  console.log(
    "Tournament, qualification, protected results, shootouts, queues, release notices and admin reports passed.",
  );
}
