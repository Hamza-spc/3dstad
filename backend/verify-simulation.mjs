// Exercises the separate loopback sandbox. Adds fictional data to it.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const origin = "http://127.0.0.1:8090";
const endpoint = "admin/simulation";

async function client(role) {
  const jar = new Map();
  let csrf = "";
  async function call(path, body, status = 200) {
    const result = await fetch(origin + "/api/tifo/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "X-XSRF-TOKEN": csrf,
        cookie: [...jar.values()].join("; "),
      },
      body: JSON.stringify(body),
    });
    for (const cookie of result.headers.getSetCookie())
      jar.set(cookie.split("=")[0], cookie.split(";")[0]);
    const data = await result.text();
    assert.equal(
      result.status,
      status,
      path +
        " returned " +
        result.status +
        (result.ok ? "" : " " + data.slice(0, 110)),
    );
    if (path === "session") {
      assert.equal(
        JSON.parse(data).simulation,
        true,
        "Requires ./run.sh --simulate",
      );
      assert(jar.has("TIFO-SIM-CSRF") && !jar.has("TIFO-CSRF"));
      csrf = JSON.parse(data).csrf;
    }
    if (path === "auth/login" && result.ok) {
      assert(jar.has("TIFO-SIM") && !jar.has("TIFO"));
      await call("session");
    }
    return data && JSON.parse(data);
  }
  await call("session");
  if (role)
    await call("auth/login", {
      email: role + "@example.test",
      password: "StadiumRehearsal2030",
    });
  return call;
}

const fan = await client("fan"),
  agent = await client("support"),
  admin = await client("admin");
const guest = await client();
await guest(endpoint, undefined, 401);
for (const other of [fan, agent]) {
  await other(endpoint, undefined, 403);
  await other(endpoint, { action: "sale", fixture: 8 }, 403);
}
assert.equal(
  (await admin(endpoint)).remaining,
  0,
  "Stop the automatic run first",
);
assert(
  (await fan("cases")).some(
    (c) => c.subject === "One extra ticket for Tangier",
  ),
);
console.log("Passed sandbox roles, separate cookies and admin-only controls.");

async function totals(id) {
  const { sections } = await admin("admin/attendance?fixture=" + id);
  const sum = (k) => sections.reduce((n, row) => n + row[k], 0);
  assert(
    sections.every(
      (s) => s.admitted <= s.sold && s.sold + s.held <= s.capacity,
    ),
  );
  return { sold: sum("sold"), admitted: sum("admitted"), held: sum("held") };
}
const before = await totals(8);
assert(before.sold > 19000 && before.admitted > 13000);
const send = async (action) => {
  const status = await admin(endpoint, { action, fixture: 8 });
  assert.equal(status.problem, "");
  assert.equal(status.events[0].fixture, 8);
  return status.events[0];
};
await send("sale");
const sold = await totals(8);
assert(sold.sold > before.sold && sold.sold <= before.sold + 4);
await send("scan");
assert.equal((await totals(8)).admitted, before.admitted + 16);
await send("hold");
assert.equal((await totals(8)).held, before.held + 2);
await send("release");
await send("expiry");
assert.equal((await totals(8)).held, before.held);
for (const action of [
  "retry",
  "risk",
  "support",
  "reply",
  "transfer",
  "refund",
  "full",
  "queue",
])
  await send(action);
const room = (await admin("admin/rooms")).find((r) => r.id === 8);
assert.equal(room.room_limit + room.inside + room.waiting, 0);
assert.equal((await totals(8)).sold, sold.sold + 12);
assert((await admin("admin/service")).length);
console.log(
  "Passed all 13 controls, occupancy changes, support activity and queue cleanup.",
);

const email = crypto.randomUUID() + "@example.test";
const password = crypto.randomUUID();
await guest("auth/signup", { name: "Rehearsal fan", email, password });
assert.equal((await guest("auth/login", { email, password })).verified, false);
const mailbox = new URL("./.data/simulation/.data/mail/", import.meta.url);
let code;
for (let i = 0; i < 150 && !code; i++) {
  await wait(200);
  for (const f of readdirSync(mailbox)
    .filter((f) => f.endsWith(".txt"))
    .sort((a, b) => parseInt(b) - parseInt(a))) {
    const message = readFileSync(new URL(f, mailbox), "utf8");
    if (message.startsWith("To: " + email + "\n"))
      code = message.match(/^(\d{6})$/m)?.[1];
    if (code) break;
  }
}
assert(code, "No local verification message");
await guest("profile/verify", { code });

const fixture = 10;
const file = (path) =>
  JSON.parse(
    readFileSync(new URL("../website/" + path, import.meta.url), "utf8"),
  );
const match = (await guest("catalog")).find((f) => f.id === fixture);
const model = file("lib/morocco.json").find((v) => v.design === match.design);
const taken = new Set((await guest("stock?fixture=" + fixture)).sold);
const bank = file("public/venues/" + model.id + "-layout.json").find(
  (b) => !taken.has(b.block + "-1001"),
);
assert(bank);
const amount = model.prices[bank.zone] + match.base;
const { booking } = await guest("holds", {
  fixture,
  block: bank.block,
  seats: [1001],
  amount,
});
const pay = (scenario) =>
  guest("confirm", {
    booking,
    amount,
    requestId: crypto.randomUUID(),
    method: "VISA",
    scenario,
  });
assert.equal((await pay("DECLINE")).status, "DECLINED");
assert.equal((await pay("APPROVE")).status, "SUCCEEDED");
assert.deepEqual(
  (await guest("payments")).entries.map((p) => p.status),
  ["SUCCEEDED", "DECLINED"],
);
const { id } = await guest("cases", {
  booking,
  subject: "Finding my seat",
  body: "Where can I find my ticket?",
});
assert(
  (await agent("cases")).some((c) => c.id === id && c.booking === booking),
);
await agent("cases/" + id, {
  body: "Open My tickets and choose this match.",
  status: "IN_PROGRESS",
});
assert.equal((await guest("cases/" + id)).length, 2);
assert.equal((await fan("cases/" + id)).length, 0);
const ticket = (await guest("stock?fixture=" + fixture)).tickets.find(
  (t) => t.booking === booking,
);
const scan = {
  fixture,
  code: JSON.parse(ticket.passes)["1001"].code,
  admit: true,
};
const previous = await totals(fixture);
await agent("staff/scan", scan);
await agent("staff/scan", scan, 409);
assert.equal((await totals(fixture)).admitted, previous.admitted + 1);
console.log(
  "Passed signup, local verification, decline/retry, receipt history, private support replies, QR admission and duplicate rejection.",
);
