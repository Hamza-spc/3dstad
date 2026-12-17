import { env } from "cloudflare:workers";
import { matches, type Order } from "../../../lib/model";
import { venueFor } from "../../../lib/designs";
import raw from "../../../lib/venue-inventory.json";
const inventory: Record<string, { zone: number; counts: number[] }> = raw;
export const dynamic = "force-dynamic";
function visitor(req: Request) {
  const uid = req.headers.get("oai-authenticated-user-id");
  const key = req.headers.get("x-guest-key");
  if (uid) return "user:" + uid;
  if (key && /^[a-f0-9-]{36}$/.test(key)) return "guest:" + key;
  return null;
}
function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
export async function GET(req: Request) {
  if (env.TIFO_API)
    return reply({ error: "Use the account ticket office." }, 410);
  const owner = visitor(req);
  if (!owner) return reply({ error: "Reload to reconnect." }, 401);
  const match = Number(new URL(req.url).searchParams.get("fixture"));
  if (!matches.some((m) => m.id === match))
    return reply({ error: "Unknown fixture." }, 404);
  const db = env.DB;
  const [sold, mine] = await db.batch([
    db
      .prepare("SELECT block,seat FROM reservations WHERE fixture=?")
      .bind(match),
    db
      .prepare(
        "SELECT booking,fixture,block,seat,amount,created FROM reservations WHERE owner=? AND fixture BETWEEN 5 AND 10 ORDER BY created DESC",
      )
      .bind(owner),
  ]);
  const tickets = new Map<string, Order>();
  for (const r of mine.results as unknown as (Order & { seat: number })[]) {
    if (!tickets.has(r.booking))
      tickets.set(r.booking, {
        booking: r.booking,
        fixture: r.fixture,
        block: r.block,
        seats: [],
        amount: 0,
        created: r.created,
      });
    const t = tickets.get(r.booking)!;
    t.seats.push(r.seat);
    t.amount += r.amount;
  }
  return reply({
    sold: (sold.results as { block: number; seat: number }[]).map(
      (r) => r.block + "-" + r.seat,
    ),
    tickets: [...tickets.values()],
  });
}
export async function POST(req: Request) {
  if (env.TIFO_API)
    return reply({ error: "Use the account ticket office." }, 410);
  const owner = visitor(req);
  if (
    !owner ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "Please reconnect." }, 403);
  const { fixture, block, seats } = ((await req.json().catch(() => null)) ??
    {}) as { fixture: number; block: number; seats: number[] };
  const game = matches.find((m) => m.id === fixture);
  const venue = game && venueFor(game.design);
  const section = inventory[block];
  if (
    !game ||
    !venue ||
    !Number.isInteger(block) ||
    Math.floor(block / 1000) !== game.design ||
    !section ||
    !Array.isArray(seats) ||
    seats.length < 1 ||
    seats.length > 6 ||
    new Set(seats).size !== seats.length ||
    !seats.every(
      (code) =>
        Number.isInteger(code) &&
        code % 1000 > 0 &&
        code % 1000 <= section.counts[Math.floor(code / 1000) - 1],
    )
  )
    return reply({ error: "Check the seats and try again." }, 400);
  const booking = crypto.randomUUID(),
    created = Date.now(),
    amount = game.base + venue.prices[section.zone];
  // One INSERT with a composite primary key claims the whole group atomically.
  try {
    await env.DB.prepare(
      "INSERT INTO reservations (fixture,block,seat,owner,booking,amount,created) VALUES " +
        seats.map(() => "(?,?,?,?,?,?,?)").join(","),
    )
      .bind(
        ...seats.flatMap((i) => [
          fixture,
          block,
          i,
          owner,
          booking,
          amount,
          created,
        ]),
      )
      .run();
  } catch (error) {
    if (String(error).includes("UNIQUE"))
      return reply(
        { error: "Another visitor booked one of these seats. Select another." },
        409,
      );
    throw error;
  }
  return reply(
    { booking, fixture, block, seats, amount: amount * seats.length, created },
    201,
  );
}
