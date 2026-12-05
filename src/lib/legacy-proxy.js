const LEGACY_ORIGIN =
  process.env.PPC_LEGACY_ORIGIN ||
  "https://ppc-portfolio-clarity-9b5jszibc-leprechaunxyz-3113.vercel.app";

const HOP_BY_HOP_HEADERS = new Set([
  "connection", "content-length", "host", "keep-alive",
  "proxy-authenticate", "proxy-authorization", "te", "trailer",
  "transfer-encoding", "upgrade", "x-vercel-protection-bypass",
]);

export function buildLegacyTargetUrl(requestUrl, endpoint) {
  const request = new URL(requestUrl || "/", "https://ppc.invalid");
  const expectedPath = "/api/" + endpoint;
  if (request.pathname !== expectedPath) throw new Error("Unsupported legacy API route");
  return new URL(request.pathname + request.search, LEGACY_ORIGIN).toString();
}

export function buildForwardHeaders(incomingHeaders = {}, bypassSecret = "") {
  const headers = new Headers();
  for (const [name, rawValue] of Object.entries(incomingHeaders)) {
    const key = name.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(key) || rawValue == null) continue;
    headers.set(key, Array.isArray(rawValue) ? rawValue.join(", ") : String(rawValue));
  }
  if (bypassSecret) headers.set("x-vercel-protection-bypass", bypassSecret);
  return headers;
}

export function serializeRequestBody(body) {
  if (body == null) return undefined;
  if (Buffer.isBuffer(body) || typeof body === "string") return body;
  return JSON.stringify(body);
}

export function createLegacyApiHandler(endpoint) {
  return async function legacyApiHandler(req, res) {
    const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (!bypassSecret) {
      res.statusCode = 503;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Legacy API bridge is not configured" }));
      return;
    }

    let target;
    try { target = buildLegacyTargetUrl(req.url, endpoint); }
    catch {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }

    try {
      const method = String(req.method || "GET").toUpperCase();
      const body = method === "GET" || method === "HEAD" ? undefined : serializeRequestBody(req.body);
      const upstream = await fetch(target, {
        method,
        headers: buildForwardHeaders(req.headers, bypassSecret),
        body,
        redirect: "manual",
      });
      res.statusCode = upstream.status;
      for (const name of [
        "cache-control", "content-type", "etag", "last-modified", "vary",
        "www-authenticate", "access-control-allow-origin",
        "access-control-allow-methods", "access-control-allow-headers",
      ]) {
        const value = upstream.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      const cookies = upstream.headers.getSetCookie?.() || [];
      if (cookies.length) res.setHeader("set-cookie", cookies);
      res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (error) {
      console.error("Legacy API proxy failed", {
        endpoint,
        message: error instanceof Error ? error.message : "Unknown error",
      });
      res.statusCode = 502;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Portfolio service temporarily unavailable" }));
    }
  };
}
