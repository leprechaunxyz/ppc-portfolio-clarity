import test from "node:test";
import assert from "node:assert/strict";
import { getMarketUpstreamFailure } from "../lib/market-upstream-error.js";

test("maps an upstream HTTP 429 to an explicit rate-limit response", () => {
  const result = getMarketUpstreamFailure(429, "120");
  assert.equal(result.status, 503);
  assert.equal(result.code, "UPSTREAM_RATE_LIMITED");
  assert.equal(result.retryAfterSeconds, 120);
  assert.match(result.error, /rate-limiting/);
});

test("parses an HTTP-date Retry-After value and bounds the retry delay", () => {
  const now = Date.parse("2026-12-08T10:00:00.000Z");
  const result = getMarketUpstreamFailure(429, "Tue, 08 Dec 2026 10:02:30 GMT", now);
  assert.equal(result.retryAfterSeconds, 150);
  assert.equal(getMarketUpstreamFailure(429, "7200", now).retryAfterSeconds, 3600);
});

test("uses a conservative retry hint when the provider omits Retry-After", () => {
  assert.equal(getMarketUpstreamFailure(429, null).retryAfterSeconds, 60);
});

test("keeps non-rate-limit upstream failures distinct", () => {
  const result = getMarketUpstreamFailure(503, null);
  assert.equal(result.status, 502);
  assert.equal(result.code, "UPSTREAM_UNAVAILABLE");
  assert.equal(result.retryAfterSeconds, null);
});
