import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const origin = process.env.APP_ORIGIN;
assert.equal(origin, "http://127.0.0.1:18080");
const password = crypto.randomUUID();
async function client() {
  const cookies = new Map();
  let csrf;
  async function call(path, body, code = 200) {
    const headers = {
      cookie: [...cookies.values()].join("; "),
      "content-type": "application/json",
      "X-XSRF-TOKEN": csrf || "",
    };
    const r = await fetch(origin + "/api/tifo/" + path, {
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
      headers,
    });
    for (const c of r.headers.getSetCookie())
      cookies.set(c.split("=")[0], c.split(";")[0]);
    const result = await r.text();
    assert.equal(
      r.status,
      code,
      path + " " + r.status + " " + (r.ok ? "" : result.slice(0, 100)),
    );
    if (path === "auth/login" && r.ok) csrf = (await call("session")).csrf;
    return result ? JSON.parse(result) : null;
  }
  csrf = (await call("session")).csrf;
  return call;
}
async function token(email, action) {
  for (let i = 0; i < 60; i++) {
    for (const file of readdirSync(".data/mail")) {
      const message = readFileSync(".data/mail/" + file, "utf8");
      if (
        message.includes("To: " + email) &&
        message.includes("#" + action + "=")
      )
        return message.split("#" + action + "=")[1].split("\n")[0];
    }
    await wait(150);
  }
  throw Error("Email missing");
}
async function signup(name) {
  const c = await client(),
    email = name + "@example.test";
  await c("auth/signup", { email, password, name });
  await c("auth/login", { email, password });
  const link = await token(email, "verify");
  await c("auth/verify", { token: link });
  await c("auth/verify", { token: link }, 400);
  assert.equal((await c("session")).user.verified, true);
  return c;
}
const [admin, a, b, agent] = await Promise.all([
  client(),
  signup("alice"),
  signup("bill"),
  signup("agent"),
]);
await admin("auth/login", {
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
});
await b("admin/dashboard", undefined, 403);
const id = (await agent("session")).user.id;
await admin("admin/access", { id, role: "SUPPORT", enabled: true });
await agent("auth/login", { email: "agent@example.test", password });
await agent("admin/dashboard", undefined, 403);
assert.equal(
  (await admin("admin/dashboard")).sections.reduce((n, x) => n + x.capacity, 0),
  30000,
);
await admin("admin/availability", {
  venue: 1,
  block: 114,
  seat: 1001,
  available: false,
});
await admin("admin/venues", { name: "Test ground", city: "Rabat", design: 2 });
const venue = (await admin("admin/dashboard")).venues.at(-1).id;
await admin("admin/venues", {
  id: venue,
  name: "Updated ground",
  city: "Rabat",
  design: 3,
});
const fixture = {
  home: "Morocco",
  away: "Ghana",
  venue,
  base: 50,
  cancelHours: 4,
  selling: false,
  kickoff: new Date(Date.now() + 3000000),
  opens: new Date(Date.now() - 60000),
  closes: new Date(Date.now() + 2000000),
};
await admin("admin/fixtures", fixture);
const last = (await admin("catalog")).at(-1);
assert.equal(last.place, "Updated ground");
assert.equal(last.design, 3);
const probe = { fixture: last.id, block: 114, seats: [1001], amount: 165 };
await a("holds", probe, 409);
await admin("admin/fixtures", {
  ...fixture,
  id: last.id,
  selling: true,
  closes: new Date(Date.now() + 2000),
});
const temporary = await a("holds", probe);
await wait(2200);
await a("confirm", { booking: temporary.booking }, 409);
assert.deepEqual((await a("stock?fixture=" + last.id)).sold, []);
const choice = { fixture: 0, block: 114, seats: [1001, 1002], amount: 360 };
await a("holds", choice, 409);
await admin("admin/availability", {
  venue: 1,
  block: 114,
  seat: 1001,
  available: null,
});
await a("holds", { ...choice, amount: 1 }, 409);
const both = await Promise.allSettled([a("holds", choice), b("holds", choice)]);
assert.equal(
  both.filter((x) => x.status === "fulfilled").length,
  1,
  JSON.stringify(both),
);
assert.match(String(both.find((x) => x.status === "rejected").reason), /409/);
const [owner, other] = both[0].status === "fulfilled" ? [a, b] : [b, a];
const { booking } = await owner("holds");
await other("confirm", { booking }, 404);
await owner("confirm", { booking });
await owner("confirm", { booking });
assert.equal((await other("stock?fixture=0")).tickets.length, 0);
assert.equal((await owner("stock?fixture=0")).tickets[0].amount, 360);
const request = {
  subject: "Extra ticket",
  body: "Please remove seat 2",
  booking,
};
await other("cases", request, 404);
const thread = (await owner("cases", request)).id;
assert.equal((await other("cases/" + thread)).length, 0);
assert.equal((await agent("cases"))[0].booking, booking);
await agent("cases/" + thread, {
  body: "Removing the second seat.",
  status: "IN_PROGRESS",
});
assert.equal((await owner("cases/" + thread)).length, 2);
await agent("staff/cancel", {
  booking,
  seat: 1002,
  reason: "Customer request",
});
await agent("staff/cancel", { booking, seat: 1002, reason: "Repeat" }, 409);
await agent("cases/" + thread, { body: "Done", status: "RESOLVED" });
assert.equal((await owner("stock?fixture=0")).tickets[0].amount, 180);
const hold = await other("holds", { ...choice, seats: [1002], amount: 180 });
await other("release", { booking: hold.booking });
assert.equal((await admin("admin/dashboard")).reports[0].sold, 1);
await a("auth/forgot", { email: "alice@example.test" });
await a("auth/reset", {
  token: await token("alice@example.test", "reset"),
  password: password + "2",
});
assert.equal((await a("session")).user, null);
await a("auth/login", { email: "alice@example.test", password }, 401);
await a("auth/login", {
  email: "alice@example.test",
  password: password + "2",
});
await a("profile", { name: "New name" });
assert.equal((await a("session")).user.name, "New name");
await admin("admin/access", { id, role: "SUPPORT", enabled: false });
await agent("staff/bookings", undefined, 401);
await a("auth/logout", {});
assert.equal((await a("session")).user, null);
console.log(
  "Accounts, verification, password reset, permissions, inventory, concurrent holds, wallet privacy, support, partial cancellation, rebooking, reports and logout passed.",
);
