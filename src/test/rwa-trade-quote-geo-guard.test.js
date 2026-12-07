import test from "node:test";
import assert from "node:assert/strict";
import tradeQuoteHandler, { validateFirmQuote } from "../api/trade-quote.js";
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


test("0x quote integrity accepts only the exact requested sell token, buy token and amount", () => {
  const expected = {
    sellToken: "0x1111111111111111111111111111111111111111",
    buyToken: "0x2222222222222222222222222222222222222222",
    sellAmount: "1000000",
    taker: "0x3333333333333333333333333333333333333333",
  };
  const payload = {
    sellToken: expected.sellToken.toUpperCase().replace("0X", "0x"),
    buyToken: expected.buyToken,
    sellAmount: expected.sellAmount,
    taker: expected.taker,
  };
  assert.equal(validateFirmQuote(payload, expected), true);
});

test("0x quote integrity rejects a different sell token, buy token or amount", () => {
  const expected = {
    sellToken: "0x1111111111111111111111111111111111111111",
    buyToken: "0x2222222222222222222222222222222222222222",
    sellAmount: "1000000",
    taker: "0x3333333333333333333333333333333333333333",
  };
  assert.throws(() => validateFirmQuote({ sellToken: "0x4444444444444444444444444444444444444444", buyToken: expected.buyToken, sellAmount: expected.sellAmount }, expected), /different sell token/);
  assert.throws(() => validateFirmQuote({ sellToken: expected.sellToken, buyToken: "0x4444444444444444444444444444444444444444", sellAmount: expected.sellAmount }, expected), /different buy token/);
  assert.throws(() => validateFirmQuote({ sellToken: expected.sellToken, buyToken: expected.buyToken, sellAmount: "2000000" }, expected), /different sell amount/);
});

test("0x quote integrity rejects a different taker when the provider supplies one", () => {
  const expected = {
    sellToken: "0x1111111111111111111111111111111111111111",
    buyToken: "0x2222222222222222222222222222222222222222",
    sellAmount: "1000000",
    taker: "0x3333333333333333333333333333333333333333",
  };
  assert.throws(() => validateFirmQuote({
    sellToken: expected.sellToken,
    buyToken: expected.buyToken,
    sellAmount: expected.sellAmount,
    taker: "0x4444444444444444444444444444444444444444",
  }, expected), /different wallet/);
});
