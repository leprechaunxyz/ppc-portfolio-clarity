import test from "node:test";
import assert from "node:assert/strict";
import tradeQuoteHandler from "../api/trade-quote.js";
import { invokeLegacyApi } from "../app/api/_legacy-adapter.js";
import { applyTrustedCountryHeader } from "../lib/rwa-eligibility.js";

test("a client-forged allowed country cannot reach the 0x quote handler", async () => {
  const previous = {
    RWA_ALLOWED_COUNTRIES: process.env.RWA_ALLOWED_COUNTRIES,
    RWA_BLOCKED_COUNTRIES: process.env.RWA_BLOCKED_COUNTRIES,
    RWA_ASSET_RULES: process.env.RWA_ASSET_RULES,
    ZEROX_API_KEY: process.env.ZEROX_API_KEY,
  };
  const token = "0x1111111111111111111111111111111111111111";
  process.env.RWA_ALLOWED_COUNTRIES = "GB";
  process.env.RWA_BLOCKED_COUNTRIES = "";
  process.env.RWA_ASSET_RULES = JSON.stringify({
    [token]: { allowedCountries: ["GB"], excludedCountries: [] },
  });
  process.env.ZEROX_API_KEY = "test-key";
  try {
    const spoofedHeaders = applyTrustedCountryHeader(new Headers({ "cf-ipcountry": "GB", "x-ppc-edge-country": "GB" }), undefined);
    const request = new Request("https://preview.example/api/trade-quote?asset=" + token + "&side=buy&taker=0x2222222222222222222222222222222222222222&amount=10", { headers: spoofedHeaders });
    const response = await invokeLegacyApi(tradeQuoteHandler, request);
    assert.equal(response.status, 403);
    const payload = await response.json();
    assert.equal(payload.code, "GEOLOCATION_UNAVAILABLE");
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
