const LEGACY_ORIGIN =
  process.env.PPC_LEGACY_ORIGIN ||
  "https://ppc-portfolio-clarity-9b5jszibc-leprechaunxyz-3113.vercel.app";

const FORWARDED_REQUEST_HEADERS = new Set([
  "accept", "authorization", "content-type", "cookie",
  "if-modified-since", "if-none-match",
]);
const ALLOWED_API_METHODS = new Set(["GET", "HEAD", "POST", "DELETE", "OPTIONS"]);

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
    if (!FORWARDED_REQUEST_HEADERS.has(key) || rawValue == null) continue;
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
    const method = String(req.method || "GET").toUpperCase();
    if (!ALLOWED_API_METHODS.has(method)) {
      res.statusCode = 405;
      res.setHeader("allow", "GET, HEAD, POST, DELETE, OPTIONS");
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Method not allowed" }));
      return;
    }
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
      const body = method === "GET" || method === "HEAD" || method === "OPTIONS" ? undefined : serializeRequestBody(req.body);
      const upstream = await fetch(target, {
        method,
        headers: buildForwardHeaders(req.headers, bypassSecret),
        body,
        redirect: "manual",
      });
      res.statusCode = upstream.status;
      for (const name of [
        "content-type", "etag", "last-modified", "vary",
        "www-authenticate", "access-control-allow-origin",
        "access-control-allow-methods", "access-control-allow-headers",
      ]) {
        const value = upstream.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      // This route carries authenticated, per-user research data and session state.
      // Never allow an upstream cache header to make it publicly cacheable.
      res.setHeader("cache-control", "private, no-store, max-age=0");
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

export function buildLegacyAssetUrl(assetPath) {
  const value = String(assetPath || "");
  const safe = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(value);
  if (!safe || value.split("/").some((part) => part === "." || part === "..")) {
    throw new Error("Unsupported legacy asset path");
  }
  return new URL("/assets/" + value, LEGACY_ORIGIN).toString();
}

export function createLegacyAssetHandler() {
  return async function legacyAssetHandler(req, res) {
    const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (!secret) {
      res.statusCode = 503;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Legacy asset bridge is not configured" }));
      return;
    }
    let target;
    try {
      const request = new URL(req.url || "/", "https://ppc.invalid");
      target = buildLegacyAssetUrl(request.searchParams.get("asset"));
    } catch {
      res.statusCode = 400;
      res.end("Invalid asset path");
      return;
    }
    if (!["GET", "HEAD"].includes(String(req.method || "GET").toUpperCase())) {
      res.statusCode = 405;
      res.setHeader("allow", "GET, HEAD");
      res.end("Method not allowed");
      return;
    }
    try {
      const upstream = await fetch(target, {
        method: req.method || "GET",
        headers: buildForwardHeaders(req.headers, secret),
        redirect: "manual",
      });
      res.statusCode = upstream.status;
      for (const name of ["content-type", "etag", "last-modified"]) {
        const value = upstream.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      res.setHeader("cache-control", "public, max-age=31536000, immutable");
      if (String(req.method).toUpperCase() === "HEAD") { res.end(); return; }
      res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (error) {
      console.error("Legacy asset proxy failed", {
        message: error instanceof Error ? error.message : "Unknown error",
      });
      res.statusCode = 502;
      res.end("Legacy asset temporarily unavailable");
    }
  };
}
