import test from "node:test";
import assert from "node:assert/strict";
import { applyTrustedCountryHeader } from "../lib/rwa-eligibility.js";
import { invokeLegacyApi } from "../app/api/_legacy-adapter.js";

test("trusted edge metadata replaces a client-forged internal country header", () => {
  const headers = applyTrustedCountryHeader(
    new Headers({ "x-ppc-edge-country": "US", "cf-ipcountry": "US" }),
    "GB",
  );
  assert.equal(headers.get("x-ppc-edge-country"), "GB");
  assert.equal(headers.get("cf-ipcountry"), "US");
});

test("missing edge metadata removes a forged internal country header", () => {
  const headers = applyTrustedCountryHeader(
    new Headers({ "x-ppc-edge-country": "GB", "cf-ipcountry": "GB" }),
    undefined,
  );
  assert.equal(headers.get("x-ppc-edge-country"), null);
});

test("legacy adapter consumes only the sanitized internal edge-country header", async () => {
  const headers = applyTrustedCountryHeader(new Headers({ "cf-ipcountry": "US" }), "GB");
  const request = new Request("https://preview.example/api/rwa-eligibility?asset=0x1111111111111111111111111111111111111111", { headers });
  const response = await invokeLegacyApi(async (req, res) => res.json({
    country: req.headers["cf-ipcountry"],
    internalHeaderForwarded: Object.hasOwn(req.headers, "x-ppc-edge-country"),
  }), request);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { country: "GB", internalHeaderForwarded: false });
});
