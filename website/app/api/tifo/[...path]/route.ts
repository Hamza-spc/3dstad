import { demo } from "../../../../lib/office";
import { env } from "cloudflare:workers";
export const dynamic = "force-dynamic";

// The optional Sites gateway forwards only Tifo credentials to the configured backend.
async function forward(req: Request) {
  const url = new URL(req.url);
  const api = env.TIFO_API;
  if (!api && url.pathname === "/api/tifo/catalog" && req.method === "GET")
    return Response.json(demo);
  if (!api)
    return Response.json(
      { spring: false },
      {
        status: url.pathname === "/api/tifo/session" ? 200 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  if (
    !/^\/api\/tifo\/[a-zA-Z0-9/-]+$/.test(url.pathname) ||
    !api.startsWith("https://")
  )
    return new Response(null, { status: 400 });
  const headers = new Headers({ "content-type": "application/json" });
  headers.set(
    "cookie",
    (req.headers.get("cookie") || "")
      .split(";")
      .map((v) => v.trim())
      .filter((v) => /^TIFO(-CSRF)?=/.test(v))
      .join("; "),
  );
  if (req.method === "POST") {
    if (req.headers.get("origin") !== url.origin)
      return new Response(null, { status: 403 });
    headers.set("X-XSRF-TOKEN", req.headers.get("X-XSRF-TOKEN") || "");
  }
  const r = await fetch(new URL(url.pathname + url.search, api), {
    method: req.method,
    headers,
    body: req.body,
    redirect: "manual",
  });
  const out = new Headers({
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  for (const cookie of r.headers.getSetCookie())
    if (/^TIFO(-CSRF)?=/.test(cookie)) out.append("set-cookie", cookie);
  return new Response(r.body, { status: r.status, headers: out });
}
export const GET = forward;
export const POST = forward;
