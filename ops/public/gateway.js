// Only public schedules from a fresh Spring database are bundled for offline browsing.
import catalog from "./preview/catalog.json";
import tournament from "./preview/tournament.json";

const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const offline = (url,method) => {
  const fallback = method === "GET" && ({
    "/api/tifo/session": { spring: true, previewOnly: true, user: null },
    "/api/tifo/catalog": catalog,
    "/api/tifo/tournament": tournament,
  })[url.pathname];
  if (fallback) return Response.json(fallback, { headers: { ...noStore, "X-WC-Preview": "1" } });
  return Response.json({ error: "Ticket office unavailable. Try again shortly." }, {status: 503, headers: noStore});
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const {pathname: path, origin} = url;
    const {method} = request;
    if (url.protocol !== "https:") return Response.redirect("https://" + url.host + path + url.search, 308);
    if (origin !== "https://wc2030-morocco.pages.dev") return new Response(null, {status: 404});
    if (!path.startsWith("/api/") && !path.startsWith("/actuator/"))
      return env.ASSETS.fetch(request);
    if (!/^\/api\/tifo\/[a-zA-Z0-9/_-]+$/.test(path) && path !== "/actuator/health/readiness")
      return new Response(null, {status:404});
    if (method !== "GET" && method !== "POST") return new Response(null, {status:405});
    const live = path === "/api/tifo/live";
    if ((live || method === "POST") && request.headers.get("Origin") !== origin)
      return new Response(null, {status:403});
    if (live && request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, {status:426});
    if (Number(request.headers.get("content-length")) > 12000000)
      return new Response(null, {status:413});
    const h = new Headers();
    for (const name of ["content-type","x-xsrf-token","origin","accept"]) {
      const value = request.headers.get(name);
      if (value) h.set(name, value);
    }
    if (live) {
      h.set("Upgrade","websocket");
      for (const name of ["Sec-WebSocket-Key","Sec-WebSocket-Version"]) {
        const v = request.headers.get(name);
        if (v) h.set(name,v);
      }
    }
    const cookies = (request.headers.get("cookie") || "").split(";").map(v=>v.trim())
      .filter(v=>/^TIFO(-CSRF)?=/.test(v));
    if (cookies.length) h.set("Cookie",cookies.join("; "));
    if (!env.API_ORIGIN || !env.GATEWAY_KEY || !env.API_ORIGIN.startsWith("https://"))
      return offline(url,method);
    h.set("X-WC-Gateway",env.GATEWAY_KEY);
    h.set("X-WC-Client",request.headers.get("CF-Connecting-IP") || "0.0.0.0");
    const target = new URL(env.API_ORIGIN);
    target.pathname = path;
    target.search = url.search;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), method === "GET" && !live ? 9000 : 45000);
    try {
      const response = await fetch(target, {
        headers:h,method,body:request.body,redirect:"manual",signal:controller.signal,cache:"no-store",
      });
      if (live && response.status === 101) return response;
      if (response.status === 503 && path.startsWith("/api/tifo/ticket-face/"))
        return Response.json({error: "Face scanning is unavailable. Please try again."},
          {status: 503, headers: noStore});
      if (response.status >= 500 || response.status >= 300 && response.status < 400)
        return offline(url,method);
      const out = new Headers(noStore);
      for (const name of ["Content-Type","Content-Disposition","Retry-After"]) {
        const val = response.headers.get(name);
        if (val) out.set(name,val);
      }
      for (const cookie of response.headers.getSetCookie())
        if (/^TIFO(-CSRF)?=/.test(cookie)) out.append("Set-Cookie",cookie);
      return new Response(response.body,{headers:out,status:response.status});
    } catch {
      return offline(url,method);
    } finally {
      clearTimeout(timer);
    }
  },
};
