import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeZeroExPrice, normalizeZeroExFirmQuote } from "../lib/zeroex-quote.js";

const sellToken = "0x0000000000000000000000000000000000000001";
const buyToken = "0x0000000000000000000000000000000000000002";
const spender = "0x0000000000001ff3684f28c67538d4d072c22734";
const payload = {
  liquidityAvailable: true,
  allowanceTarget: spender,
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
    allowance: { actual: "0", spender },
    balance: { token: sellToken, actual: "1000000", expected: "1000000" },
    invalidSourcesPassed: []
  },
  tokenMetadata: { buyToken: { buyTaxBps: "0" }, sellToken: { sellTaxBps: "0" } },
  route: { fills: [
    { from: sellToken, to: buyToken, source: "Aerodrome", proportionBps: "6500" },
    { from: sellToken, to: buyToken, source: "Uniswap_V3", proportionBps: "3500" }
  ] }
};

test("normalizes an indicative multi-source route without calldata", () => {
  const quote = normalizeZeroExPrice(payload, { sellToken, buyToken, sellAmount:"1000000" });
  assert.equal(quote.quoteType, "indicative");
  assert.equal(quote.notExecutable, true);
  assert.equal(quote.chainId, 8453);
  assert.equal(quote.buyAmount, payload.buyAmount);
  assert.deepEqual(quote.route.sources, ["Aerodrome", "Uniswap_V3"]);
  assert.equal(quote.balanceCheck.sufficient, true);
  assert.equal(quote.approvalRequired, true);
  assert.equal(quote.approvalSpender, spender);
  assert.equal(quote.minOutputShortfallBps, "100");
  assert.equal("transaction" in quote, false);
  assert.equal("calldata" in quote, false);
});


test("normalizes exact-output sells as a requested USDC amount with a bounded maximum stock-token input", () => {
  const exactOutPayload = {
    ...payload,
    sellAmount: undefined,
    maxSellAmount: "15000000",
    buyAmount: "5000000",
    minBuyAmount: undefined,
    issues: {
      ...payload.issues,
      balance: { token:sellToken, actual:"15000000", expected:"15000000" },
      allowance: { actual:"0", spender }
    }
  };
  const quote = normalizeZeroExPrice(exactOutPayload, { sellToken, buyToken, buyAmount:"5000000" });
  assert.equal(quote.exactOutput, true);
  assert.equal(quote.buyAmount, "5000000");
  assert.equal(quote.minBuyAmount, "5000000");
  assert.equal(quote.sellAmount, "15000000");
  assert.equal(quote.maxSellAmount, "15000000");
  assert.equal(quote.executionSupported, false);
  assert.equal(quote.balanceCheck.sufficient, true);
  assert.throws(() => normalizeZeroExFirmQuote(exactOutPayload, { sellToken, buyToken, buyAmount:"5000000" }), /maximum-input execution adapter/);
});

test("accepts 0x sellAmount as the provider-calculated input for exact-output requests", () => {
  const exactOutPayload = {
    ...payload,
    sellAmount:"15000000",
    maxSellAmount:undefined,
    buyAmount:"5000000",
    minBuyAmount:"5000000",
    issues:{
      ...payload.issues,
      balance:{token:sellToken,actual:"15000000",expected:"15000000"}
    }
  };
  const quote=normalizeZeroExPrice(exactOutPayload,{sellToken,buyToken,buyAmount:"5000000"});
  assert.equal(quote.sellAmount,"15000000");
  assert.equal(quote.maxSellAmount,"15000000");
  assert.equal(quote.exactOutput,true);
});

test("marks insufficient balance without hiding the indicative quote", () => {
  const quote = normalizeZeroExPrice({ ...payload, issues: { ...payload.issues, balance: { token:sellToken, actual:"10", expected:"1000000" } } }, { sellToken, buyToken, sellAmount:"1000000" });
  assert.equal(quote.balanceCheck.sufficient, false);
});

test("rejects balance checks for a different token or sell amount", () => {
  assert.throws(() => normalizeZeroExPrice({ ...payload, issues:{...payload.issues,balance:{token:buyToken,actual:"1000000",expected:"1000000"}} }, {sellToken,buyToken,sellAmount:"1000000"}), /different token/);
  assert.throws(() => normalizeZeroExPrice({ ...payload, issues:{...payload.issues,balance:{token:sellToken,actual:"1000000",expected:"500000"}} }, {sellToken,buyToken,sellAmount:"1000000"}), /different sell amount/);
});

test("rejects a minimum output greater than the quoted output", () => {
  assert.throws(() => normalizeZeroExPrice({ ...payload, minBuyAmount:"260000000000000000" }, {sellToken,buyToken,sellAmount:"1000000"}), /minimum output above/);
});

test("rejects firm quotes that exceed the 100 bps slippage ceiling", () => {
  const firmPayload = {
    ...payload,
    minBuyAmount:"247475000000000000",
    issues:{...payload.issues,allowance:null},
    zid:"0xquoteid123",
    transaction:{to:spender,data:"0x12345678",value:"0",gas:"180000",gasPrice:"1000000"}
  };
  assert.throws(() => normalizeZeroExFirmQuote(firmPayload,{sellToken,buyToken,sellAmount:"1000000"}), /100 bps slippage limit/);
});

test("rejects an allowance target that does not match the provider spender", () => {
  assert.throws(() => normalizeZeroExPrice({ ...payload, issues:{ ...payload.issues, allowance:{ actual:"0", spender:buyToken } } }, { sellToken, buyToken }), /does not match/);
});

test("rejects any approval spender other than the official Base AllowanceHolder", () => {
  const untrusted = "0x0000000000000000000000000000000000000003";
  assert.throws(() => normalizeZeroExPrice({ ...payload, allowanceTarget:untrusted, issues:{...payload.issues,allowance:{actual:"0",spender:untrusted}} }, {sellToken,buyToken}), /unrecognized Base AllowanceHolder/);
  assert.throws(() => normalizeZeroExFirmQuote({ ...payload, allowanceTarget:untrusted, issues:{...payload.issues,allowance:null}, zid:"z", transaction:{to:untrusted,data:"0x1234",value:"0",gas:"180000",gasPrice:"1000000"} }, {sellToken,buyToken,sellAmount:"1000000"}), /unrecognized Base AllowanceHolder|valid AllowanceHolder/);
});

test("the firm-quote approval-required response is pinned to the official Base AllowanceHolder", () => {
  const source = readFileSync(new URL("../api/trade-quote.js", import.meta.url), "utf8");
  assert.match(source, /spender !== target \|\| target !== BASE_ALLOWANCE_HOLDER/);
  assert.match(source, /official Base AllowanceHolder/);
});

test("normalizes a firm quote only when it is validated and ready for user signature", () => {
  const firmPayload = {
    ...payload,
    issues: { ...payload.issues, allowance:null },
    zid:"0xquoteid123",
    transaction: { to:spender, data:"0x12345678", value:"0", gas:"180000", gasPrice:"1000000" }
  };
  const firm = normalizeZeroExFirmQuote(firmPayload, { sellToken, buyToken, sellAmount:"1000000" });
  assert.equal(firm.quoteType, "firm");
  assert.equal(firm.requiresUserSignature, true);
  assert.equal(firm.notSubmitted, true);
  assert.equal(firm.notExecutableByAgent, true);
  assert.equal(firm.transaction.to, spender);
  assert.equal(firm.transaction.value, "0");
});

test("rejects firm quotes with wrong target, native value, tax or incomplete simulation", () => {
  const firmPayload = { ...payload, issues:{ ...payload.issues, allowance:null }, zid:"z", transaction:{to:spender,data:"0x1234",value:"0",gas:"180000",gasPrice:"1000000"} };
  assert.throws(() => normalizeZeroExFirmQuote({ ...firmPayload, transaction:{...firmPayload.transaction,to:buyToken} }, {sellToken,buyToken}), /does not match/);
  assert.throws(() => normalizeZeroExFirmQuote({ ...firmPayload, transaction:{...firmPayload.transaction,value:"1"} }, {sellToken,buyToken}), /Native-token value/);
  assert.throws(() => normalizeZeroExFirmQuote({ ...firmPayload, tokenMetadata:{buyToken:{buyTaxBps:"100"},sellToken:{sellTaxBps:"0"}} }, {sellToken,buyToken}), /transfer-tax/);
  assert.throws(() => normalizeZeroExFirmQuote({ ...firmPayload, issues:{...firmPayload.issues,simulationIncomplete:true} }, {sellToken,buyToken}), /simulation/);
});

test("rejects no liquidity, pair substitution, malformed amounts and malformed fills", () => {
  assert.throws(() => normalizeZeroExPrice({ ...payload, liquidityAvailable:false }, {sellToken,buyToken}), /No executable liquidity/);
  assert.throws(() => normalizeZeroExPrice({ ...payload, sellToken:buyToken }, {sellToken,buyToken}), /different token pair/);
  assert.throws(() => normalizeZeroExPrice({ ...payload, buyAmount:"0" }, {sellToken,buyToken}), /invalid token amounts/);
  assert.throws(() => normalizeZeroExPrice({ ...payload, route:{fills:[{from:"bad",to:buyToken}]} }, {sellToken,buyToken}), /malformed route details/);
});


test("rejects quote and balance amounts outside the uint256 range", () => {
  const oversized = "1" + "0".repeat(78);
  assert.throws(() => normalizeZeroExPrice({ ...payload, buyAmount: oversized }, { sellToken, buyToken, sellAmount: "1000000" }), /invalid token amounts/);
  const balanceQuote = normalizeZeroExPrice({ ...payload, issues: { ...payload.issues, balance: { token: sellToken, actual: oversized, expected: "1000000" } } }, { sellToken, buyToken, sellAmount: "1000000" });
  assert.equal(balanceQuote.balanceCheck, null);
});

test("rejects firm transaction values outside the uint256 range", () => {
  const firmPayload = { ...payload, issues: { ...payload.issues, allowance: null }, zid: "quote", transaction: { to: spender, data: "0x1234", value: "1" + "0".repeat(78), gas: "180000", gasPrice: "1000000" } };
  assert.throws(() => normalizeZeroExFirmQuote(firmPayload, { sellToken, buyToken, sellAmount: "1000000" }), /Native-token value transfers/);
});


test("rejects malformed or incomplete 0x route fill proportions", () => {
  const malformed = { ...payload, route: { fills: [
    { from: sellToken, to: buyToken, source: "Aerodrome", proportionBps: "10001" }
  ] } };
  const incomplete = { ...payload, route: { fills: [
    { from: sellToken, to: buyToken, source: "Aerodrome", proportionBps: "6500" },
    { from: sellToken, to: buyToken, source: "Uniswap_V3", proportionBps: "3000" }
  ] } };
  const missingSource = { ...payload, route: { fills: [
    { from: sellToken, to: buyToken, proportionBps: "10000" }
  ] } };
  assert.throws(() => normalizeZeroExPrice(malformed, { sellToken, buyToken, sellAmount: "1000000" }), /malformed route details/);
  assert.throws(() => normalizeZeroExPrice(incomplete, { sellToken, buyToken, sellAmount: "1000000" }), /incomplete route proportions/);
  assert.throws(() => normalizeZeroExPrice(missingSource, { sellToken, buyToken, sellAmount: "1000000" }), /malformed route details/);
});
