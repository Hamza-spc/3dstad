import { env } from "cloudflare:workers";
import { matches, cost, Order } from "../../../lib/model";
import raw from "../../../lib/inventory.json";
const inventory: Record<string, number[]> = raw;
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
  const db = env.DB;
  const [sold, mine] = await db.batch([
    db
      .prepare("SELECT block,seat FROM reservations WHERE fixture=?")
      .bind(match),
    db
      .prepare(
        "SELECT booking,fixture,block,seat,amount,created FROM reservations WHERE owner=? ORDER BY created DESC",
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
  if (
    !Number.isInteger(fixture) ||
    !matches[fixture] ||
    !Number.isInteger(block) ||
    !inventory[block] ||
    !Array.isArray(seats) ||
    seats.length < 1 ||
    seats.length > 6 ||
    new Set(seats).size !== seats.length ||
    !seats.every((i) => inventory[block].includes(i))
  )
    return reply({ error: "Check the seats and try again." }, 400);
  const booking = crypto.randomUUID(),
    created = Date.now(),
    amount = cost(fixture, block);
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
