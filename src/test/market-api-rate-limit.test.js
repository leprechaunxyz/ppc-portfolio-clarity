import test from "node:test";
import assert from "node:assert/strict";
import marketHandler from "../api/market.js";

const address = "0x1111111111111111111111111111111111111111";

function responseRecorder() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; return this; },
    end() { return this; },
  };
}

test("market API exposes upstream 429 as an explicit retryable rate-limit state", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response("rate limited", {
    status: 429,
    headers: { "Retry-After": "45" },
  });

  const res = responseRecorder();
  await marketHandler({ method: "GET", query: { addresses: address } }, res);

  assert.equal(res.statusCode, 503);
  assert.equal(res.headers["retry-after"], "45");
  assert.equal(res.headers["cache-control"], "no-store");
  assert.equal(res.body.code, "UPSTREAM_RATE_LIMITED");
  assert.equal(res.body.retryAfterSeconds, 45);
  assert.match(res.body.error, /rate-limiting/);
  assert.equal(res.body.pairs.length, 0);
});

test("market API preserves generic upstream failure classification for non-429 responses", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response("upstream unavailable", { status: 503 });

  const res = responseRecorder();
  await marketHandler({ method: "GET", query: { addresses: address } }, res);

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "UPSTREAM_UNAVAILABLE");
  assert.equal(res.headers["cache-control"], "no-store");
  assert.equal(res.body.retryAfterSeconds, undefined);
});


test("market API logs sanitized provider diagnostics without token addresses", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  let diagnostic = null;
  t.after(() => { globalThis.fetch = originalFetch; console.error = originalError; });
  globalThis.fetch = async () => new Response("rate limited", {
    status: 429,
    headers: { "Retry-After": "45" },
  });
  console.error = (message, details) => { diagnostic = { message, details }; };

  const res = responseRecorder();
  await marketHandler({ method: "GET", query: { addresses: address } }, res);

  assert.equal(diagnostic.message, "[market-api] upstream request failed");
  assert.equal(diagnostic.details.provider, "DexScreener");
  assert.equal(diagnostic.details.code, "UPSTREAM_RATE_LIMITED");
  assert.equal(diagnostic.details.upstreamStatus, 429);
  assert.equal(diagnostic.details.requestedCount, 1);
  assert.equal(diagnostic.details.detail, "Upstream returned HTTP 429");
  assert.equal(JSON.stringify(diagnostic).includes(address), false);
});
