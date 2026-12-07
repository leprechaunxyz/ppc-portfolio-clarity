import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign, webcrypto } from "node:crypto";
import { verifyZeroExSignedResponse } from "../lib/zeroex-signature.js";

globalThis.crypto ||= webcrypto;

function createSignedResponse({ now = 1_800_000_000, body = '{"buyAmount":"100"}', components } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const jwk = publicKey.export({ format: "jwk" });
  const keyId = "test-0x-key";
  const url = "https://api.0x.org/swap/allowance-holder/price?chainId=8453&sellAmount=100";
  const bytes = new TextEncoder().encode(body);
  const digest = "sha-256=:" + createHash("sha256").update(bytes).digest("base64") + ":";
  const headers = new Headers({
    "content-type": "application/json",
    "content-digest": digest,
  });
  const covered = components || [
    '"@status"',
    '"content-digest"',
    '"@method";req',
    '"@authority";req',
    '"@path";req',
    '"@query";req',
  ];
  const serializedParams = "(" + covered.join(" ") + ");created=" + now + ';keyid="' + keyId + '";alg="ed25519";tag="0x-swap-api"';
  headers.set("signature-input", "sig=" + serializedParams);
  const lines = [
    '"@status": 200',
    '"content-digest": ' + digest,
    '"@method";req: GET',
    '"@authority";req: api.0x.org',
    '"@path";req: /swap/allowance-holder/price',
    '"@query";req: ?chainId=8453&sellAmount=100',
    '"@signature-params": ' + serializedParams,
  ];
  const signature = sign(null, Buffer.from(lines.join("\\n")), privateKey).toString("base64");
  headers.set("signature", "sig=:" + signature + ":");
  return {
    requestUrl: url,
    method: "GET",
    status: 200,
    headers,
    body: bytes,
    now,
    trustedKeys: { [keyId]: jwk },
  };
}

test("accepts a fresh Ed25519-signed 0x response bound to the exact GET request", async () => {
  const input = createSignedResponse();
  const result = await verifyZeroExSignedResponse(input);
  assert.equal(result.keyId, "test-0x-key");
  assert.equal(result.created, input.now);
});

test("rejects a response body changed after signing", async () => {
  const input = createSignedResponse();
  input.body = new TextEncoder().encode('{"buyAmount":"999"}');
  await assert.rejects(() => verifyZeroExSignedResponse(input), /Content-Digest/);
});

test("rejects a stale signature", async () => {
  const input = createSignedResponse({ now: 1_700_000_000 });
  await assert.rejects(() => verifyZeroExSignedResponse(input), /freshness window/);
});

test("rejects an unknown signing key", async () => {
  const input = createSignedResponse();
  input.trustedKeys = {};
  await assert.rejects(() => verifyZeroExSignedResponse(input), /untrusted signing key/);
});

test("rejects signatures that omit required request binding", async () => {
  const input = createSignedResponse({ components: ['"@status"', '"content-digest"'] });
  await assert.rejects(() => verifyZeroExSignedResponse(input), /does not cover/);
});
