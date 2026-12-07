import test from "node:test";
import assert from "node:assert/strict";
import { normalizeZeroExPrice } from "../lib/zeroex-quote.js";

const sellToken = "0x0000000000000000000000000000000000000001";
const buyToken = "0x0000000000000000000000000000000000000002";
const payload = {
  liquidityAvailable: true,
  sellToken,
  buyToken,
  sellAmount: "1000000",
  buyAmount: "250000000000000000",
  minBuyAmount: "247500000000000000",
  gas: "180000",
  gasPrice: "1000000",
  totalNetworkFee: "180000000",
  issues: {
    simulationIncomplete: false,
    allowance: { actual: "0", spender: "0x0000000000000000000000000000000000000003" },
    balance: { token: sellToken, actual: "1000000", expected: "1000000" },
    invalidSourcesPassed: []
  },
  tokenMetadata: { buyToken: { buyTaxBps: "0" }, sellToken: { sellTaxBps: "0" } },
  route: { fills: [
    { from: sellToken, to: buyToken, source: "Aerodrome", proportionBps: "6500" },
    { from: sellToken, to: buyToken, source: "Uniswap_V3", proportionBps: "3500" }
  ] }
};

test("normalizes an indicative multi-source 0x route without executable calldata", () => {
  const quote = normalizeZeroExPrice(payload, { sellToken, buyToken });
  assert.equal(quote.quoteType, "indicative");
  assert.equal(quote.notExecutable, true);
  assert.equal(quote.chainId, 8453);
  assert.equal(quote.buyAmount, payload.buyAmount);
  assert.deepEqual(quote.route.sources, ["Aerodrome", "Uniswap_V3"]);
  assert.equal(quote.balanceCheck.sufficient, true);
  assert.equal(quote.approvalRequired, true);
  assert.equal(quote.minOutputShortfallBps, "100");
  assert.equal("transaction" in quote, false);
  assert.equal("calldata" in quote, false);
});

test("marks insufficient balance without hiding the indicative quote", () => {
  const quote = normalizeZeroExPrice({ ...payload, issues: { ...payload.issues, balance: { token: sellToken, actual: "10", expected: "1000" } } }, { sellToken, buyToken });
  assert.equal(quote.balanceCheck.sufficient, false);
});

test("rejects a quote with no liquidity", () => {
  assert.throws(() => normalizeZeroExPrice({ ...payload, liquidityAvailable: false }, { sellToken, buyToken }), /No executable liquidity/);
});

test("rejects provider token-pair substitution", () => {
  assert.throws(() => normalizeZeroExPrice({ ...payload, sellToken: buyToken }, { sellToken, buyToken }), /different token pair/);
});

test("rejects malformed amounts and malformed route fills", () => {
  assert.throws(() => normalizeZeroExPrice({ ...payload, buyAmount: "0" }, { sellToken, buyToken }), /invalid token amounts/);
  assert.throws(() => normalizeZeroExPrice({ ...payload, route: { fills: [{ from: "bad", to: buyToken }] } }, { sellToken, buyToken }), /malformed route details/);
});
