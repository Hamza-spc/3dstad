import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import {evaluate,evaluateSignals} from "./atlas/evaluate.mjs";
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
  call.connect = () =>
    new WebSocket(origin.replace("http:", "ws:") + "/api/tifo/live", {
      headers: { cookie: [...cookies.values()].join("; "), origin },
    });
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
async function verificationCode(email, after = 0) {
  for (let i = 0; i < 80; i++) {
    for (const file of readdirSync(".data/mail")) {
      const id = Number(file.split(".")[0]);
      if (!file.endsWith(".txt") || id <= after) continue;
      const message = readFileSync(".data/mail/" + file, "utf8");
      if (!message.startsWith("To: " + email + "\n")) continue;
      assert(!message.includes("#verify="));
      const code = message.match(/^([0-9]{6})$/m)?.[1];
      if (code) return { id, code };
    }
    await wait(150);
  }
  throw Error("Verification code missing");
}

async function signup(name) {
  const c = await client(),
    email = name + "@example.test";
  await c("auth/signup", { email, password, name });
  assert.equal((await c("auth/login", { email, password })).verified, false);
  let current = await verificationCode(email);
  if (name === "alice") {
    await (await client())("profile/verify", { code: current.code }, 401);
    await c("holds", { fixture: 0, block: 114, seats: [1001], amount: 180 }, 403);
    await c("profile/verify", { code: "12345" }, 400);
    const wrong = String((Number(current.code) + 1) % 1000000).padStart(6, "0");
    for (let attempt = 1; attempt <= 5; attempt++)
      await c("profile/verify", { code: wrong }, attempt === 5 ? 429 : 400);
    await c("profile/verify", { code: current.code }, 429);
    await c("profile/resend", {});
    const next = await verificationCode(email, current.id);
    assert(current.code !== next.code);
    await c("profile/verify", { code: current.code }, 400);
    assert.equal((await c("session")).user.verified, false);
    current = next;
  }
  if (name === "bill") {
    // Advance only this challenge in the disposable verify.sh database.
    assert.equal(process.env.PGHOST, "127.0.0.1");
    assert.match(process.env.PGDATABASE, /^tifo_qa_[0-9]+$/);
    execFileSync("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-c",
      "update tokens set expires=now()-interval '1 second' where purpose='email_code' and owner=(select id from users where email='bill@example.test')"]);
    await c("profile/verify", { code: current.code }, 400);
    await c("profile/resend", {});
    current = await verificationCode(email, current.id);
  }
  await c("profile/verify", { code: current.code });
  await c("profile/verify", { code: current.code }, 409);
  await c("profile/resend", {}, 409);
  assert.equal((await c("session")).user.verified, true);
  return c;
}
const [admin, a, b, agent] = await Promise.all([
  client(),
  signup("alice"),
  signup("bill"),
  signup("agent"),
]);
console.log("Email code checks passed including expiry, retries, lockout, resend, session binding and single use.");
await admin("auth/login", {
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
});
await b("admin/dashboard", undefined, 403);
const id = (await agent("session")).user.id;
await admin("admin/access", { id, role: "SUPPORT", enabled: true });
await agent("auth/login", { email: "agent@example.test", password });
await agent("admin/dashboard", undefined, 403);
if(process.env.TIFO_ATLAS_QA==="1"){
  await evaluate(admin,await client(),a);
  await evaluateSignals(admin,a);
}
const active = await admin("catalog");
const inventory = await admin("admin/dashboard");
assert.deepEqual(active.filter(f=>!f.cup_no).map(f=>f.design), [5,6,7,8,9,10]);
assert.equal(active.filter(f=>f.cup_no).length,104);
assert.deepEqual(inventory.venues.map(v=>v.design), [5,6,7,8,9,10]);
assert.deepEqual(inventory.reports.map(r=>r.id), active.map(f=>f.id));
assert.equal(inventory.sections.reduce((n, x) => n + x.capacity, 0),377957);
await a("stock?fixture=0", undefined, 404);
await a("holds", {fixture:0,block:114,seats:[1001],amount:180},404);
await admin("admin/availability", {venue:1,block:114,seat:1001,available:false},400);
await admin("admin/venues", { name:"Retired", city:"Test", design:2 },400);
const first = active[0];
const closed = {venue:first.venue,block:5005,seat:1001,available:false};
await admin("admin/availability", closed);
await admin("admin/venues", { name: "Test ground", city: "Rabat", design: 6 });
const venue = (await admin("admin/dashboard")).venues.at(-1).id;
await admin("admin/venues", {
  id: venue,
  name: "Updated ground",
  city: "Rabat",
  design: 6,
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
await admin("admin/fixtures", { ...fixture, venue:1 }, 400);
await admin("admin/fixtures", fixture);
const last = (await admin("catalog")).at(-1);
assert.equal(last.place, "Updated ground");
assert.equal(last.design, 6);
const probe = { fixture: last.id, block: 6004, seats: [1001], amount: 140 };
await a("holds", probe, 409);
await admin("admin/fixtures", {
  ...fixture,
  id: last.id,
  selling: true,
  closes: new Date(Date.now() + 2000),
});
const temporary = await a("holds", probe);
await wait(2200);
function payment(booking, amount, method = "VISA", scenario = "APPROVE") {
  return { booking, amount, method, scenario, requestId: crypto.randomUUID() };
}
await a("confirm", payment(temporary.booking, 140), 409);
assert.deepEqual((await a("stock?fixture=" + last.id)).sold, []);
const choice = { fixture:first.id, block:closed.block, seats:[1001,1002], amount:360 };
await a("holds", choice, 409);
await admin("admin/availability", { ...closed, available:null });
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
const pay = payment(booking, 360);
await other("confirm", pay, 404);
const noToken = await fetch(origin + "/api/tifo/confirm", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(pay),
});
assert.equal(noToken.status, 403);
await owner("confirm", { booking }, 400);
await owner("confirm", { ...pay, amount: 1 }, 409);
await owner("confirm", { ...pay, method: "CASH" }, 400);
await owner("confirm", { ...pay, scenario: "BAD" }, 400);
await owner("confirm", { ...pay, card: "forbidden" }, 400);
await (await client())("payments", undefined, 401);
await owner("admin/payments", undefined, 403);
await agent("admin/payments", undefined, 403);
const decline = payment(booking, 360, "MASTERCARD", "DECLINE");
const failed = await owner("confirm", decline);
assert.equal(failed.status, "DECLINED");
assert.deepEqual(await owner("confirm", decline), failed);
await owner("confirm", { ...decline, scenario: "APPROVE" }, 409);
assert.equal((await owner("holds")).booking, booking);
assert.equal((await owner("stock?fixture=5")).tickets.length, 0);
const approvals = await Promise.all([owner("confirm", pay), owner("confirm", pay)]);
assert.equal(approvals[0].status, "SUCCEEDED");
assert.deepEqual(approvals[0], approvals[1]);
await owner("confirm", payment(booking, 360), 409);
await owner("release", { booking }, 409);
const entries = (await owner("payments")).entries;
assert.deepEqual(entries.map(e => e.status), ["SUCCEEDED", "DECLINED"]);
assert.equal(entries[0].email, null);
assert.equal(entries[0].id, approvals[0].id);
assert.equal((await other("payments")).entries.length, 0);
assert.equal((await admin("admin/payments?q=" + booking)).entries.length, 2);
assert.equal((await admin("admin/payments?q=absent")).entries.length, 0);
assert.equal((await other("stock?fixture=5")).tickets.length, 0);
assert.equal((await owner("stock?fixture=5")).tickets[0].amount, 360);
if(process.env.TIFO_ATLAS_QA==="1"){
 const mine=await owner("atlas/mine");
 assert.equal(mine.length,1);assert.equal((await other("atlas/mine")).length,0);
 const forecast=(await admin("admin/forecast")).find(f=>f.id===first.id);
 assert(forecast.sold>=2 && forecast.gateLoad>0 && forecast.peak!==null);
}
const request = {
  subject: "Extra ticket",
  body: "Please remove seat 2",
  booking,
};
await other("cases", request, 404);
const thread = (await owner("cases", request)).id;
assert.equal((await other("cases/" + thread)).length, 0);
assert.equal((await agent("cases"))[0].booking, booking);
if(process.env.TIFO_ATLAS_QA==="1"){
  const brief=await agent("staff/atlas/"+thread);
  assert(brief.summary.length && brief.suggestion);
  const triage=(await agent("cases"))[0];
  assert.equal(triage.category,"refund");assert(triage.auto_answer && triage.priority>=2);
  await other("staff/atlas/"+thread,undefined,403);
}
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
assert.equal((await owner("stock?fixture=5")).tickets[0].amount, 180);
const hold = await other("holds", { ...choice, seats: [1002], amount: 180 });
await other("release", { booking: hold.booking });
assert.equal((await admin("admin/dashboard")).reports[0].sold, 1);
const ws = new WebSocket(origin.replace("http:", "ws:") + "/api/tifo/live");
async function waitForSignal(predicate) {
  for (let i = 0; i < 60 && !predicate(); i++) await wait(50);
}
const events = [];
ws.onmessage = (event) => events.push(event.data);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
  setTimeout(() => reject(Error("WebSocket unavailable")), 4000).unref();
});
await wait(250);
const liveHold = await owner("holds", {
  ...choice,
  seats: [1002],
  amount: 180,
});
await waitForSignal(() => events.includes("stock:5"));
assert.ok(events.includes("stock:5"), JSON.stringify({events, state: ws.readyState}));
assert.ok((await other("stock?fixture=5")).sold.includes("5005-1002"));
await owner("release", { booking: liveHold.booking });
await waitForSignal(() => events.length >= 2);
assert.equal(events.filter((x) => x === "stock:5").length, 2);
assert(!events.includes("inbox"));
ws.close();
const recipientSocket = other.connect(),
  bystander = agent.connect();
const privateEvents = [],
  otherEvents = [];
recipientSocket.onmessage = (e) => privateEvents.push(e.data);
bystander.onmessage = (e) => otherEvents.push(e.data);
await Promise.all(
  [recipientSocket, bystander].map(
    (socket) =>
      new Promise((resolve, reject) => {
        socket.onopen = resolve;
        socket.onerror = reject;
        setTimeout(() => reject(Error("Socket unavailable")), 4000).unref();
      }),
  ),
);

const passFor = async (c) =>
  JSON.parse(
    (await c("stock?fixture=5")).tickets.find((t) => t.booking === booking)
      .passes,
  )["1001"];
const before = await passFor(owner);
const invitation = {
  booking,
  seat: 1001,
  email: (await other("session")).user.email,
};
const code = before.code;
await other("transfers", invitation, 404);
await owner(
  "transfers",
  { ...invitation, email: (await owner("session")).user.email },
  400,
);
const offer = await owner("transfers", invitation);
await waitForSignal(() => privateEvents.length);
assert.deepEqual(privateEvents, ["inbox"]);
assert.deepEqual(otherEvents, []);
recipientSocket.close();
bystander.close();
await owner("transfers", invitation, 409);
assert.equal((await agent("transfers")).length, 0);
assert.equal((await other("transfers"))[0].id, offer.id);
assert.equal((await passFor(owner)).pending, true);
const scan = { fixture: first.id, code, admit: true };
await other("staff/scan", scan, 403);
await agent("staff/scan", scan, 409);
await owner("transfers/decision", { ...offer, status: "ACCEPTED" }, 403);
await agent("transfers/decision", { ...offer, status: "ACCEPTED" }, 404);
await other("transfers/decision", { ...offer, status: "DECLINED" });
const revoked = await owner("transfers", invitation);
await owner("transfers/decision", { ...revoked, status: "REVOKED" });
await other("transfers/decision", { ...revoked, status: "ACCEPTED" }, 409);
const accepted = await owner("transfers", invitation);
await other("transfers/decision", { ...accepted, status: "ACCEPTED" });
assert.equal((await owner("stock?fixture=5")).tickets.length, 0);
const received = await passFor(other);
assert.notEqual(received.code, code);
await agent("staff/scan", scan, 404);
scan.code = received.code;
await agent("staff/scan", { ...scan, fixture: 6 }, 409);
assert.equal(
  (await agent("staff/scan", { ...scan, admit: false })).admitted,
  false,
);
const race = await Promise.allSettled([
  agent("staff/scan", scan),
  admin("staff/scan", scan),
]);
assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
assert.match(String(race.find((x) => x.status === "rejected").reason), /409/);
await agent("staff/scan", scan, 409);
await agent("staff/cancel", { booking, seat: 1001, reason: "scanned" }, 409);
await other(
  "transfers",
  { ...invitation, email: (await owner("session")).user.email },
  409,
);
assert.equal((await passFor(other)).code, null);
assert.equal((await admin("admin/dashboard")).reports[0].admitted, 1);
const notices = await other("notifications");
assert.equal(notices.items[0].kind, "admitted");
assert(notices.unread > 0);
await other("notifications/read", { id: notices.items[0].id });
assert.equal((await other("notifications")).unread, notices.unread - 1);
await other("notifications/read", { through: notices.items[0].id });
assert.equal((await other("notifications")).unread, 0);
assert((await owner("notifications")).unread > 0);
console.log(
  "WebSocket stock, transfer privacy, decline, revocation, QR rotation, concurrent admission and private notices passed.",
);
const firstReceipt = (await owner("payments")).entries[0];
assert.ok(JSON.parse(firstReceipt.items)[1].refund);
assert.equal(JSON.parse(firstReceipt.items)[1].reason, null);
const refund = (booking, seats) => ({
  booking, seats, reason: "Customer request", requestId: crypto.randomUUID(),
});
await admin("admin/refunds", refund(booking, [1001]), 409); // already admitted
const second = await owner("holds", { ...choice, fixture: 6, block:6004, amount: 290 });
const paypal = payment(second.booking, 290, "PAYPAL");
await owner("confirm", { ...paypal, requestId: pay.requestId }, 409);
const racePayments = await Promise.allSettled([
  owner("confirm", paypal),
  owner("confirm", { ...paypal, requestId: crypto.randomUUID() }),
]);
assert.equal(racePayments.filter(r => r.status === "fulfilled").length, 1);
assert.match(String(racePayments.find(r => r.status === "rejected").reason), /409/);
const partial = refund(second.booking, [1002]);
await owner("admin/refunds", partial, 403);
await agent("admin/refunds", partial, 403);
await admin("admin/refunds", refund(second.booking, [1001,1001]), 400);
await admin("admin/refunds", { ...partial, reason: "  " }, 400);
await admin("admin/refunds", refund(second.booking, [1001,9999]), 404);
assert.equal((await owner("stock?fixture=6")).tickets[0].amount, 290);
const refunds = await Promise.all([admin("admin/refunds", partial), admin("admin/refunds", partial)]);
assert.deepEqual(refunds[0], refunds[1]);
assert.equal(refunds[0].amount, 145);
await admin("admin/refunds", { ...partial, seats: [1001] }, 409);
await admin("admin/refunds", refund(second.booking, [1002]), 409);
assert.equal((await owner("stock?fixture=6")).tickets[0].amount, 145);
const updated = (await admin("admin/payments?q=" + second.booking)).entries[0];
assert.equal(JSON.parse(updated.items)[1].reason, partial.reason);
await admin("admin/refunds", refund(second.booking, [1001]));
assert.equal((await owner("stock?fixture=6")).tickets.length, 0);
const third = await owner("holds", { ...choice, fixture: 6, block:6004, amount: 290 });
await owner("confirm", payment(third.booking, 290, "MASTERCARD"));
const full = refund(third.booking, choice.seats);
assert.equal((await admin("admin/refunds", full)).amount, 290);
assert.equal((await admin("admin/refunds", full)).amount, 290);
assert.deepEqual((await owner("stock?fixture=6")).sold, []);
// The transactional outbox delivers at most five messages per cycle.
for (let tries = 0; tries < 100; tries++) {
  const ready = readdirSync(".data/mail");
  const receipts = ready.filter(f => f.endsWith(".eml") && ready.includes(f.replace(".eml", ".txt")));
  if (receipts.length >= 7) break;
  await wait(150);
}
const files = readdirSync(".data/mail");
const receipts = files.filter(f => f.endsWith(".txt")).map(f => readFileSync(".data/mail/" + f, "utf8"))
  .filter(m => m.includes("Simulated payment confirmed") && m.includes(booking));
assert.equal(receipts.length, 1);
const messages = files.filter(f => f.endsWith(".eml"));
assert.equal(messages.length, 7); // three approvals, one staff and three admin refunds
for (const file of messages) {
  const mail = readFileSync(".data/mail/" + file, "utf8");
  assert.match(mail, /From: receipts@wc2030.example/i);
  assert.match(mail, /Content-Type: text\/plain/i);
}
assert.ok(receipts[0].includes(approvals[0].id) && receipts[0].includes("EUR 360"));
console.log("Payments passed. Declines, retries, concurrent replay, expiration, access, receipts, partial and full refunds, rollback and rebooking.");
// Check the exact layouts used by the renderer against the live inventory.
const websiteFile = name => JSON.parse(readFileSync(new URL("../website/" + name, import.meta.url), "utf8"));
const models = websiteFile("lib/morocco.json");
const schedule = await owner("catalog");
const dashboard = await admin("admin/dashboard");
assert.equal(models.length, 6);
for (const model of models) {
  const match = schedule.find(f => f.design === model.design);
  const beforeSale = (await owner("stock?fixture=" + match.id)).sold;
  const sections = websiteFile("public/venues/" + model.id + "-layout.json");
  const inventory = dashboard.sections.filter(s => s.layout === model.design);
  assert.equal(inventory.length, model.sections);
  assert.equal(dashboard.reports.find(r => r.id === match.id).capacity, model.capacity);
  for (const section of sections) {
    assert.equal(inventory.find(s => s.block === section.block).capacity,
      section.counts.reduce((n, qty) => n + qty, 0));
  }
  const foreign = models.find(m => m.design !== model.design).design * 1000 + 1;
  const override = { venue: match.venue, block: foreign, seat: 1001, available: false };
  await admin("admin/availability", override, 400);
  await owner("holds", { fixture:match.id, block:foreign, seats:[1001], amount:50 }, 404);
  for (const [zone, premium] of model.prices.entries()) {
    const section = sections.find(s => s.zone === zone);
    const code = section.counts.length * 1000 + section.counts.at(-1);
    const request = { fixture: match.id, block: section.block, seats:[code], amount:match.base + premium };
    await owner("holds", { ...request, amount:1 }, 409);
    const ban = { ...override, block:section.block, seat:code };
    await admin("admin/availability", ban);
    await owner("holds", request, 409);
    await admin("admin/availability", { ...ban, available:null });
    const reservation = await owner("holds", request);
    if (zone === 3) {
      await owner("confirm", payment(reservation.booking, request.amount));
      const stock = await owner("stock?fixture=" + match.id);
      assert.deepEqual(stock.sold.sort(), [...beforeSale, section.block + "-" + code].sort());
      const result = await admin("admin/refunds", refund(reservation.booking, [code]));
      assert.equal(result.amount, request.amount);
    } else {
      await owner("release", { booking: reservation.booking });
    }
    assert.deepEqual((await owner("stock?fixture=" + match.id)).sold, beforeSale);
  }
}
console.log("All six venue inventories, 24 zone prices, seat restrictions, holds, simulated purchases and refunds passed.");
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
if(process.env.TIFO_CUP_QA==="1"){
  const {verifyCup}=await import("./verify-cup.mjs");
  await verifyCup(admin,await signup("cupone"),await signup("cuptwo"));
}
