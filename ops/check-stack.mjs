import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

const config = readFileSync(process.argv[2], "utf8");
const password = config.match(/^GRAFANA_PASSWORD=(.+)$/m)[1].trim();
const headers = { Authorization: "Basic " + Buffer.from("admin:" + password).toString("base64") };
const grafana = "http://127.0.0.1:13000/api";
const app = "http://127.0.0.1:18081";
const prom = "http://127.0.0.1:19090/api/v1";
async function read(url) {
  const res = await fetch(url, {
    headers: url.startsWith(grafana) ? headers : {},
    signal: AbortSignal.timeout(4000), redirect: "error",
  });
  assert.equal(res.status, 200, "HTTP " + res.status + " for " + url);
  return res.json();
}
async function ready(name, test) {
  const deadline = Date.now() + 120000;
  do {
    try {
      if (await test()) {
        console.log(name + " passed");
        return;
      }
    } catch (e) {
      if (Date.now() >= deadline - 2500) throw e;
    }
    await wait(2000);
  } while (Date.now() < deadline);
  throw Error("Timeout checking " + name + ". Inspect ./ops/stack.sh logs.");
}
await ready("Spring and PostgreSQL", async () =>
  (await read(app + "/actuator/health/readiness")).status === "UP");
assert.equal((await fetch(app + "/actuator/prometheus")).status, 401);
assert.ok((await read(app + "/api/tifo/catalog")).length >= 6);
await ready("Prometheus authenticated scrape", async () => {
  const { data } = await read(prom + "/query?query=tifo_ready");
  return data.result[0]?.value[1] === "1";
});
await ready("Health alerts", async () =>
  (await read(prom + "/rules")).data.groups[0]?.rules.every(r => r.health === "ok"));
await ready("Grafana dashboards", async () =>
  (await read(grafana + "/dashboards/uid/wc2030")).dashboard.panels.length === 9 &&
  (await read(grafana + "/dashboards/uid/wc2030-api")).dashboard.panels.length === 6);
await ready("Loki access logs", async () => {
  await read(app + "/api/tifo/catalog");
  const query = encodeURIComponent('{job="tifo"} |= "/api/tifo/catalog"');
  const {data} = await read(grafana + "/datasources/proxy/uid/logs/loki/api/v1/query_range?query=" + query);
  return data.result.some(stream => stream.values.some(([, text]) => text.includes("status=200")));
});
