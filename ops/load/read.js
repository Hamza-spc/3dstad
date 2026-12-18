import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 24, duration: "12s",
  thresholds: {
    http_req_duration: ["p(95)<1500"],
    http_req_failed: ["rate==0"],
    checks: ["rate==1"],
    http_reqs: ["count>240"],
  },
};

export default function () {
  const catalog = __ITER % 3 === 0;
  const route = catalog ? "catalog" : "stock?fixture=" + (5 + (__VU % 6));
  const response = http.get("http://127.0.0.1:18080/api/tifo/" + route, { timeout: "5s" });
  check(response, {
    "HTTP 200": r => r.status === 200,
    "valid inventory": r => r.status === 200 && (catalog ? r.json().length >= 6 : Array.isArray(r.json("sold"))),
  });
  sleep(0.4);
}
