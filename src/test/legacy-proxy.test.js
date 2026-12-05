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
