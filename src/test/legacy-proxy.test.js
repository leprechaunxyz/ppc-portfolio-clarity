import test from "node:test";
import assert from "node:assert/strict";
import {
  buildForwardHeaders,
  buildLegacyTargetUrl,
  buildLegacyAssetUrl,
  serializeRequestBody,
} from "../lib/legacy-proxy.js";

test("legacy API target preserves endpoint and query parameters", () => {
  assert.equal(
    buildLegacyTargetUrl("/api/reviews?action=watchlist&limit=10", "reviews"),
    "https://ppc-portfolio-clarity-9b5jszibc-leprechaunxyz-3113.vercel.app/api/reviews?action=watchlist&limit=10",
  );
});

test("legacy API target rejects a path outside its assigned endpoint", () => {
  assert.throws(() => buildLegacyTargetUrl("/api/portfolio?address=0x0", "reviews"), /Unsupported legacy API route/);
});

test("forwarded headers preserve app auth and add the bypass only server-side", () => {
  const headers = buildForwardHeaders({
    authorization: "Bearer test-session",
    cookie: "ppc-session=abc",
    host: "localhost",
    connection: "keep-alive",
    "content-length": "100",
  }, "server-only-secret");
  assert.equal(headers.get("authorization"), "Bearer test-session");
  assert.equal(headers.get("cookie"), "ppc-session=abc");
  assert.equal(headers.get("x-vercel-protection-bypass"), "server-only-secret");
  assert.equal(headers.has("host"), false);
  assert.equal(headers.has("content-length"), false);
  assert.equal(headers.has("connection"), false);
  assert.equal(headers.has("x-forwarded-for"), false);
  assert.equal(headers.has("x-vercel-id"), false);
});

test("request bodies preserve strings and serialize objects", () => {
  assert.equal(serializeRequestBody('{"enabled":true}'), '{"enabled":true}');
  assert.equal(serializeRequestBody({ enabled: true }), '{"enabled":true}');
  assert.equal(serializeRequestBody(undefined), undefined);
});

test("legacy asset URL accepts a bundle path", () => {
  assert.equal(
    buildLegacyAssetUrl("appkit-B-f3Virz.js"),
    "https://ppc-portfolio-clarity-9b5jszibc-leprechaunxyz-3113.vercel.app/assets/appkit-B-f3Virz.js",
  );
});

test("legacy asset URL rejects traversal paths", () => {
  assert.throws(() => buildLegacyAssetUrl("../private.env"), /Unsupported legacy asset path/);
});

test("request header forwarding is an explicit auth and representation allowlist", () => {
  const headers = buildForwardHeaders({
    cookie: "ppc-session=abc",
    authorization: "Bearer test",
    "content-type": "application/json",
    accept: "application/json",
    "x-forwarded-host": "attacker.example",
    "x-user-id": "forged-user",
    "x-vercel-protection-bypass": "attacker-secret",
  }, "trusted-server-secret");
  assert.equal(headers.get("cookie"), "ppc-session=abc");
  assert.equal(headers.get("authorization"), "Bearer test");
  assert.equal(headers.get("content-type"), "application/json");
  assert.equal(headers.has("x-forwarded-host"), false);
  assert.equal(headers.has("x-user-id"), false);
  assert.equal(headers.get("x-vercel-protection-bypass"), "trusted-server-secret");
});


function createMockResponse() {
  return {
    headers: {},
    statusCode: 200,
    body: undefined,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(value) { this.body = value; },
  };
}

test("legacy handler forwards the browser session cookie and preserves upstream 401", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  let captured;
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "trusted-bypass";
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ error: "Sign in to access your saved PPC data" }), {
      status: 401,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  };
  try {
    const { createLegacyApiHandler } = await import("../lib/legacy-proxy.js");
    const handler = createLegacyApiHandler("reviews");
    const res = createMockResponse();
    await handler({
      method: "GET",
      url: "/api/reviews?action=watchlist",
      headers: { cookie: "ppc-session=user-session", authorization: "Bearer user-token" },
    }, res);
    assert.equal(captured.url, "https://ppc-portfolio-clarity-9b5jszibc-leprechaunxyz-3113.vercel.app/api/reviews?action=watchlist");
    assert.equal(captured.options.headers.get("cookie"), "ppc-session=user-session");
    assert.equal(captured.options.headers.get("authorization"), "Bearer user-token");
    assert.equal(captured.options.headers.get("x-vercel-protection-bypass"), "trusted-bypass");
    assert.equal(res.statusCode, 401);
    assert.match(String(res.body), /Sign in to access/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    else process.env.VERCEL_AUTOMATION_BYPASS_SECRET = originalSecret;
  }
});

test("legacy handler forwards the selected user's POST body without trusting spoofed identity headers", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  let captured;
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "trusted-bypass";
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const { createLegacyApiHandler } = await import("../lib/legacy-proxy.js");
    const handler = createLegacyApiHandler("reviews");
    const res = createMockResponse();
    await handler({
      method: "POST",
      url: "/api/reviews?action=watchlist",
      headers: {
        cookie: "ppc-session=account-a",
        "content-type": "application/json",
        "x-user-id": "account-b",
        "x-forwarded-host": "attacker.example",
      },
      body: { tokenAddress: "0x1111111111111111111111111111111111111111", symbol: "TEST", issuerName: "Test Inc." },
    }, res);
    assert.equal(captured.options.headers.get("cookie"), "ppc-session=account-a");
    assert.equal(captured.options.headers.has("x-user-id"), false);
    assert.equal(captured.options.headers.has("x-forwarded-host"), false);
    assert.deepEqual(JSON.parse(captured.options.body), {
      tokenAddress: "0x1111111111111111111111111111111111111111",
      symbol: "TEST",
      issuerName: "Test Inc.",
    });
    assert.equal(res.statusCode, 200);
    assert.match(String(res.body), /"ok":true/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    else process.env.VERCEL_AUTOMATION_BYPASS_SECRET = originalSecret;
  }
});


test("legacy handler rejects unsupported methods before contacting the upstream", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => { fetchCalled = true; throw new Error("must not fetch"); };
  try {
    const { createLegacyApiHandler } = await import("../lib/legacy-proxy.js");
    const handler = createLegacyApiHandler("reviews");
    const res = createMockResponse();
    await handler({ method: "PUT", url: "/api/reviews?action=watchlist", headers: {} }, res);
    assert.equal(res.statusCode, 405);
    assert.equal(res.headers.allow, "GET, HEAD, POST, DELETE, OPTIONS");
    assert.match(String(res.body), /Method not allowed/);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("legacy handler never forwards bodies for GET, HEAD, or OPTIONS", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const seen = [];
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "trusted-bypass";
  globalThis.fetch = async (_url, options) => {
    seen.push({ method: options.method, body: options.body });
    return new Response(null, { status: 204 });
  };
  try {
    const { createLegacyApiHandler } = await import("../lib/legacy-proxy.js");
    const handler = createLegacyApiHandler("reviews");
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const res = createMockResponse();
      await handler({ method, url: "/api/reviews?action=session", headers: {}, body: { forged: true } }, res);
      assert.equal(res.statusCode, 204);
    }
    assert.deepEqual(seen, [
      { method: "GET", body: undefined },
      { method: "HEAD", body: undefined },
      { method: "OPTIONS", body: undefined },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    else process.env.VERCEL_AUTOMATION_BYPASS_SECRET = originalSecret;
  }
});


test("authenticated Cloud Sync responses are always private and non-cacheable", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "trusted-bypass";
  globalThis.fetch = async () => new Response(JSON.stringify({ authenticated: true, address: "0xabc" }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "public, max-age=3600",
    },
  });
  try {
    const { createLegacyApiHandler } = await import("../lib/legacy-proxy.js");
    const handler = createLegacyApiHandler("reviews");
    const res = createMockResponse();
    await handler({
      method: "GET",
      url: "/api/reviews?action=session",
      headers: { cookie: "ppc-session=private-user-session" },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["cache-control"], "private, no-store, max-age=0");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    else process.env.VERCEL_AUTOMATION_BYPASS_SECRET = originalSecret;
  }
});


test("legacy handler preserves multiple session cookies and their security attributes", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "trusted-bypass";
  globalThis.fetch = async () => {
    const headers = new Headers({ "content-type": "application/json" });
    headers.append("set-cookie", "ppc-session=session-value; Path=/; HttpOnly; Secure; SameSite=Lax");
    headers.append("set-cookie", "ppc-refresh=refresh-value; Path=/; HttpOnly; Secure; SameSite=Strict");
    return new Response(JSON.stringify({ authenticated: true }), { status: 200, headers });
  };
  try {
    const { createLegacyApiHandler } = await import("../lib/legacy-proxy.js");
    const handler = createLegacyApiHandler("reviews");
    const res = createMockResponse();
    await handler({
      method: "POST",
      url: "/api/reviews?action=session",
      headers: { cookie: "ppc-session=prior-session", "content-type": "application/json" },
      body: { action: "renew" },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.headers["set-cookie"], [
      "ppc-session=session-value; Path=/; HttpOnly; Secure; SameSite=Lax",
      "ppc-refresh=refresh-value; Path=/; HttpOnly; Secure; SameSite=Strict",
    ]);
    assert.match(res.headers["set-cookie"][0], /HttpOnly; Secure; SameSite=Lax/);
    assert.match(res.headers["set-cookie"][1], /HttpOnly; Secure; SameSite=Strict/);
    assert.equal(res.headers["cache-control"], "private, no-store, max-age=0");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    else process.env.VERCEL_AUTOMATION_BYPASS_SECRET = originalSecret;
  }
});


test("legacy Cloud Sync proxy keeps two independent browser session cookies isolated", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const seen = [];
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "trusted-bypass";
  globalThis.fetch = async (_url, options) => {
    const cookie = options.headers.get("cookie");
    seen.push(cookie);
    const account = cookie?.match(/ppc-session=([^;]+)/)?.[1] || "anonymous";
    return new Response(JSON.stringify({ authenticated: account !== "anonymous", account }), {
      status: 200,
      headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
    });
  };
  try {
    const { createLegacyApiHandler } = await import("../lib/legacy-proxy.js");
    const handler = createLegacyApiHandler("reviews");
    const sessionA = createMockResponse();
    const sessionB = createMockResponse();
    await handler({ method: "GET", url: "/api/reviews?action=session", headers: { cookie: "ppc-session=wallet-a" } }, sessionA);
    await handler({ method: "GET", url: "/api/reviews?action=session", headers: { cookie: "ppc-session=wallet-b" } }, sessionB);
    assert.deepEqual(seen, ["ppc-session=wallet-a", "ppc-session=wallet-b"]);
    assert.deepEqual(JSON.parse(String(sessionA.body)), { authenticated: true, account: "wallet-a" });
    assert.deepEqual(JSON.parse(String(sessionB.body)), { authenticated: true, account: "wallet-b" });
    assert.equal(sessionA.headers["cache-control"], "private, no-store, max-age=0");
    assert.equal(sessionB.headers["cache-control"], "private, no-store, max-age=0");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    else process.env.VERCEL_AUTOMATION_BYPASS_SECRET = originalSecret;
  }
});
