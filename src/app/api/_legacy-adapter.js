export async function invokeLegacyApi(handler, request) {
  const url = new URL(request.url);
  const headers = Object.fromEntries(request.headers.entries());
  // The vinext proxy copies Cloudflare request.cf.country into this internal
  // header before route dispatch. Never trust CF-IPCountry or client assertions here.
  headers["cf-ipcountry"] = String(request.headers.get("x-ppc-edge-country") || "").trim().toUpperCase();
  delete headers["x-ppc-edge-country"];
  const query = Object.fromEntries(url.searchParams.entries());
  let body;
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      try { body = await request.json(); } catch { body = {}; }
    }
  }

  let statusCode = 200;
  let responseResult;
  const responseHeaders = new Headers();
  const response = {
    get statusCode() { return statusCode; },
    set statusCode(value) { statusCode = Number(value) || 200; },
    setHeader(name, value) { responseHeaders.set(String(name), String(value)); },
    status(code) { statusCode = Number(code) || 200; return this; },
    json(payload) {
      if (!responseHeaders.has("content-type")) responseHeaders.set("content-type", "application/json; charset=utf-8");
      responseResult = new Response(JSON.stringify(payload), { status: statusCode, headers: responseHeaders });
      return responseResult;
    },
    end(payload = "") {
      const content = payload === "" || payload === null || payload === undefined ? null : payload;
      responseResult = new Response(content, { status: statusCode, headers: responseHeaders });
      return responseResult;
    },
  };

  const req = { method: request.method, url: request.url, query, headers, body };
  try {
    const result = await handler(req, response);
    if (result instanceof Response) return result;
    if (responseResult instanceof Response) return responseResult;
    return new Response(null, { status: statusCode, headers: responseHeaders });
  } catch (error) {
    return Response.json({ error: "API request failed", detail: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
