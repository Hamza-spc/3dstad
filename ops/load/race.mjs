// Run only against verify.sh's disposable local PostgreSQL and Spring instance.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const { PGDATABASE, PGHOST, PGPORT, APP_ORIGIN: origin } = process.env;
assert.match(PGDATABASE, /^tifo_qa_[0-9]+$/);
assert.equal(PGHOST, "127.0.0.1");
assert.equal(PGPORT, "55432");
assert.equal(origin, "http://127.0.0.1:18080");
const sql = query => execFileSync("psql", ["-XAtq", "-v", "ON_ERROR_STOP=1"], {
  input: query, encoding: "utf8"
}).trim();
const users = Array.from({length: 40}, () => {
  const token = randomBytes(32).toString("hex");
  return { id: randomUUID(), token, hash: createHash("sha256").update(token).digest("hex") };
});
// Seed only the authentication fixtures. Booking, CSRF and broadcasts use the live API.
sql("begin;\n" + users.map(({id,hash}) => `
insert into users(id,name,email,password,verified) values
  ('${id}','Load test','${id}@example.test','disabled',true);
insert into sessions values ('${hash}','${id}',now()+interval '10 minutes');`).join("\n") + "\ncommit;");
const amount = Number(sql("select premium+(select base from fixtures where id=10) from seats where block=10001 and seat=1001"));
assert.ok(amount > 0);
const api = origin + "/api/tifo/";
const clients = await Promise.all(users.map(async ({ id, token }) => {
  const cookie = "TIFO=" + token;
  const res = await fetch(api + "session", { headers: { cookie } });
  const { user, csrf } = await res.json();
  assert.equal(user.id, id);
  const xsrf = res.headers.getSetCookie().find(s => s.startsWith("TIFO-CSRF=")).split(";")[0];
  return (route, data) => fetch(api + route, {
    method: "POST", body: JSON.stringify(data), signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": csrf, cookie: cookie + "; " + xsrf },
  });
}));
const sockets = Array.from({ length: 64 }, () =>
  new WebSocket(api.replace("http:", "ws:") + "live", { headers: { origin } }));
const notifications = sockets.map(() => 0);
async function waitFor(label, condition) {
  const deadline = Date.now() + 5000;
  while (!condition()) {
    assert(Date.now() < deadline, "Timeout waiting for " + label);
    await sleep(10);
  }
}
try {
  sockets.forEach((s, i) => {
    s.onmessage = e => { if (e.data === "stock:10") notifications[i]++; };
  });
  await waitFor("socket connections", () => sockets.every(s => s.readyState === WebSocket.OPEN));
  const start = performance.now();
  const responses = await Promise.all(clients.map(call => call("holds", {
    fixture: 10, block: 10001, seats: [1001], amount,
  })));
  const winner = responses.findIndex(r => r.status === 200);
  assert.equal(responses.filter(r => r.status === 200).length, 1, responses.map(r => r.status).join(","));
  assert.equal(responses.filter(r => r.status === 409).length, clients.length - 1);
  const claims = "select count(*) from tickets where fixture=10 and block=10001 and seat=1001 and active";
  assert.equal(sql(claims), "1");
  await waitFor("hold events", () => notifications.every(n => n === 1));
  const elapsed = Math.round(performance.now() - start);
  const { booking } = await responses[winner].json();
  assert.equal((await clients[winner]("release", { booking })).status, 200);
  await waitFor("release events", () => notifications.every(n => n === 2));
  assert.equal(sql(claims), "0");
  console.log(`40 buyers, 1 winner, 39 conflicts and 64 listeners in ${elapsed}ms. All received both events.`);
} finally {
  sockets.forEach(s => s.close());
}
