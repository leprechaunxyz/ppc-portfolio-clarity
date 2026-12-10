import test from "node:test";
import assert from "node:assert/strict";
import { fetchCoinbaseTokenLogo } from "../api/asset-logo.js";

test("resolves only Coinbase tokenized-stock symbols through the official image endpoint", async () => {
  let requested = "";
  const result = await fetchCoinbaseTokenLogo("TSLAc", async (url, options) => {
    requested = String(url);
    assert.equal(options.redirect, "follow");
    return new Response(new Uint8Array([137,80,78,71]), { status:200, headers:{ "content-type":"image/png" } });
  });
  assert.equal(requested, "https://api.coinbase.com/v1/tokenized-stocks/images/TSLAc.png");
  assert.equal(result.contentType, "image/png");
  assert.deepEqual([...result.bytes], [137,80,78,71]);
});

test("rejects arbitrary symbols before making an upstream request", async () => {
  let called = false;
  await assert.rejects(
    fetchCoinbaseTokenLogo("https://evil.example/logo.png", async () => { called = true; }),
    /verified Coinbase tokenized-stock symbol/
  );
  assert.equal(called, false);
});

test("rejects non-image and oversized upstream responses", async () => {
  await assert.rejects(
    fetchCoinbaseTokenLogo("AAPLc", async () => new Response("not an image", { status:200, headers:{ "content-type":"text/plain" } })),
    /non-image/
  );
  const large = new Uint8Array(2 * 1024 * 1024 + 1);
  await assert.rejects(
    fetchCoinbaseTokenLogo("AAPLc", async () => new Response(large, { status:200, headers:{ "content-type":"image/png" } })),
    /oversized/
  );
});
