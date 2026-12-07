const TRUSTED_ZEROEX_KEYS = {
  "0x-signing-key-prod-24092026": {
    kty: "OKP",
    crv: "Ed25519",
    x: "19P3C981JsyQsqwVho8Tlabx51rslvdruSH59mGuWn0",
  },
};

const REQUIRED_COVERAGE = [
  "@status",
  "content-digest",
  "@method;req",
  "@authority;req",
  "@path;req",
  "@query;req",
];

function toBase64(bytes) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary);
}

function parseSignatureInput(value) {
  const match = String(value || "").match(/^sig=\\(([^)]*)\\)(.*)$/);
  if (!match) throw new Error("The 0x response has a malformed Signature-Input header.");
  const components = [...match[1].matchAll(/"([^"]+)"(;req)?/g)].map((item) => ({
    name: item[1],
    request: item[2] !== undefined,
  }));
  const params = {};
  for (const item of match[2].matchAll(/;([a-z]+)=(?:"([^"]*)"|(\\d+))/g)) {
    params[item[1]] = item[2] !== undefined ? item[2] : Number(item[3]);
  }
  return { components, serializedParams: match[0].slice(4), params };
}

function decodeSignature(value) {
  const match = String(value || "").match(/^sig=:([A-Za-z0-9+/]+=*):$/);
  if (!match) throw new Error("The 0x response has a malformed Signature header.");
  const binary = atob(match[1]);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function digestHeader(body) {
  const digest = await crypto.subtle.digest("SHA-256", body);
  return "sha-256=:" + toBase64(new Uint8Array(digest)) + ":";
}

function getComponentValue(component, requestUrl, method, status, headers) {
  if (component.request) {
    const url = new URL(requestUrl);
    switch (component.name) {
      case "@method": return String(method).toUpperCase();
      case "@authority": return url.host.toLowerCase();
      case "@path": return url.pathname;
      case "@query": return url.search || "?";
      default: throw new Error("The 0x response signature contains an unsupported request component.");
    }
  }
  if (component.name === "@status") return String(status);
  const value = headers.get(component.name);
  if (value === null) throw new Error("The signed 0x response is missing " + component.name + ".");
  return value.trim();
}

/**
 * Verify an RFC 9421 signed response from 0x. Rejects unknown keys, stale
 * signatures, missing request/response coverage, digest mismatches and
 * invalid Ed25519 signatures. The caller must pass the exact URL used.
 */
export async function verifyZeroExSignedResponse({
  requestUrl,
  method = "GET",
  status,
  headers,
  body,
  now = Math.floor(Date.now() / 1000),
  maxAgeSeconds = 60,
  trustedKeys = TRUSTED_ZEROEX_KEYS,
}) {
  const signatureInput = headers.get("signature-input");
  const signature = headers.get("signature");
  if (!signatureInput || !signature) throw new Error("The 0x routing response was not signed; it cannot be used.");
  const parsed = parseSignatureInput(signatureInput);
  const keyId = parsed.params.keyid;
  if (typeof keyId !== "string" || !Object.prototype.hasOwnProperty.call(trustedKeys, keyId)) {
    throw new Error("The 0x response signature uses an untrusted signing key.");
  }
  if (parsed.params.alg !== "ed25519") throw new Error("The 0x response signature uses an unsupported algorithm.");
  if (parsed.params.tag !== "0x-swap-api") throw new Error("The response signature is not tagged as a 0x Swap API response.");
  const created = parsed.params.created;
  if (!Number.isInteger(created) || Math.abs(now - created) > maxAgeSeconds) {
    throw new Error("The 0x response signature is outside the accepted freshness window.");
  }

  const covered = parsed.components.map((item) => item.request ? item.name + ";req" : item.name);
  for (const required of REQUIRED_COVERAGE) {
    if (!covered.includes(required)) throw new Error("The 0x response signature does not cover " + required + ".");
  }

  const bodyBytes = body instanceof Uint8Array ? body : new Uint8Array(body);
  if (headers.get("content-digest") !== await digestHeader(bodyBytes)) {
    throw new Error("The 0x response body does not match its signed Content-Digest.");
  }

  const lines = parsed.components.map((component) =>
    '"' + component.name + '"' + (component.request ? ";req" : "") + ": " +
    getComponentValue(component, requestUrl, method, status, headers)
  );
  lines.push('"@signature-params": ' + parsed.serializedParams);
  const signatureBase = new TextEncoder().encode(lines.join("\n"));
  const publicKey = await crypto.subtle.importKey("jwk", trustedKeys[keyId], { name: "Ed25519" }, false, ["verify"]);
  const valid = await crypto.subtle.verify({ name: "Ed25519" }, publicKey, decodeSignature(signature), signatureBase);
  if (!valid) throw new Error("The 0x response signature is invalid or does not match this request.");

  return { keyId, created };
}
