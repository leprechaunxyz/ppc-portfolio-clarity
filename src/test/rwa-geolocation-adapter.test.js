import test from "node:test";
import assert from "node:assert/strict";
import { invokeLegacyApi } from "../app/api/_legacy-adapter.js";

test("uses Cloudflare edge country instead of a forged client country header", async () => {
  const request = new Request("https://preview.example/api/rwa-eligibility?asset=0x1111111111111111111111111111111111111111", {
    headers: { "cf-ipcountry": "US" },
  });
  Object.defineProperty(request, "cf", { value: { country: "GB" } });
  const response = await invokeLegacyApi(async (req, res) => res.json({ country: req.headers["cf-ipcountry"] }), request);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { country: "GB" });
});

test("fails closed when Cloudflare edge country metadata is absent", async () => {
  const request = new Request("https://preview.example/api/rwa-eligibility?asset=0x1111111111111111111111111111111111111111", {
    headers: { "cf-ipcountry": "GB" },
  });
  const response = await invokeLegacyApi(async (req, res) => res.json({ country: req.headers["cf-ipcountry"] }), request);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { country: "" });
});
