import test from "node:test";
import assert from "node:assert/strict";
import {
  UNISWAP_PERMIT2,
  normalizeUniswapApprovalResponse,
  normalizeUniswapClassicQuote,
  buildUniswapSwapRequest,
  normalizeUniswapSwapResponse,
} from "../lib/uniswap-execution.js";

const WALLET = "0x1111111111111111111111111111111111111111";
const TOKEN_IN = "0x2222222222222222222222222222222222222222";
const TOKEN_OUT = "0x3333333333333333333333333333333333333333";
const AMOUNT = "1000000";
const APPROVE = (spender, amount) => "0x095ea7b3" + spender.slice(2).toLowerCase().padStart(64, "0") + BigInt(amount).toString(16).padStart(64, "0");
const TX = (to, data) => ({ to, from:WALLET, data, value:"0", chainId:8453, gasLimit:"150000", maxFeePerGas:"1000000000", maxPriorityFeePerGas:"1000000" });

function classicPayload({ permit = true, routing = "CLASSIC" } = {}) {
  return {
    routing,
    requestId:"quote-123",
    quote:{
      chainId:8453,
      swapper:WALLET,
      input:{ token:TOKEN_IN, amount:AMOUNT, chainId:8453 },
      output:{ token:TOKEN_OUT, amount:"2000000", minimumAmount:"1980000", chainId:8453 },
      route:[{ protocol:"V3" }],
    },
    permitData:permit ? {
      domain:{ name:"Permit2", chainId:8453, verifyingContract:UNISWAP_PERMIT2 },
      types:{ PermitSingle:[{ name:"details", type:"PermitDetails" }] },
      values:{ details:{ token:TOKEN_IN, amount:AMOUNT, expiration:"1900000000", nonce:"0" }, spender:"0x4444444444444444444444444444444444444444", sigDeadline:"1900000000" },
    } : null,
  };
}

test("normalizes exact Base Permit2 approval transactions and rejects other spenders", () => {
  const result = normalizeUniswapApprovalResponse({
    requestId:"approval-1",
    approval:TX(TOKEN_IN, APPROVE(UNISWAP_PERMIT2, AMOUNT)),
    cancel:null,
    gasFee:"1000000000000",
  }, { walletAddress:WALLET, token:TOKEN_IN, amount:AMOUNT, chainId:8453 });
  assert.equal(result.approvalRequired, true);
  assert.equal(result.approval.to, TOKEN_IN);
  assert.equal(result.permit2, UNISWAP_PERMIT2);
  assert.throws(() => normalizeUniswapApprovalResponse({
    approval:TX(TOKEN_IN, APPROVE(TOKEN_OUT, AMOUNT)),
  }, { walletAddress:WALLET, token:TOKEN_IN, amount:AMOUNT, chainId:8453 }), /exact Permit2 allowance/);
});

test("supports approval reset only as a zero allowance cancellation followed by exact Permit2 approval", () => {
  const result = normalizeUniswapApprovalResponse({
    cancel:TX(TOKEN_IN, APPROVE(UNISWAP_PERMIT2, "0")),
    approval:TX(TOKEN_IN, APPROVE(UNISWAP_PERMIT2, AMOUNT)),
  }, { walletAddress:WALLET, token:TOKEN_IN, amount:AMOUNT, chainId:8453 });
  assert.ok(result.cancel);
  assert.ok(result.approval);
  assert.equal(result.approvalRequired, true);
});

test("rejects approval transactions bound to a different wallet or chain", () => {
  assert.throws(() => normalizeUniswapApprovalResponse({
    approval:{ ...TX(TOKEN_IN, APPROVE(UNISWAP_PERMIT2, AMOUNT)), from:TOKEN_OUT },
  }, { walletAddress:WALLET, token:TOKEN_IN, amount:AMOUNT, chainId:8453 }), /connected Base wallet/);
  assert.throws(() => normalizeUniswapApprovalResponse({
    approval:{ ...TX(TOKEN_IN, APPROVE(UNISWAP_PERMIT2, AMOUNT)), chainId:1 },
  }, { walletAddress:WALLET, token:TOKEN_IN, amount:AMOUNT, chainId:8453 }), /connected Base wallet/);
});

test("normalizes a Classic quote with Permit2 data for the exact Base wallet and pair", () => {
  const quote = normalizeUniswapClassicQuote(classicPayload(), { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT });
  assert.equal(quote.executionSupported, true);
  assert.equal(quote.indicativeOnly, false);
  assert.equal(quote.requiresPermitSignature, true);
  assert.equal(quote.minBuyAmount, "1980000");
  const request = buildUniswapSwapRequest(quote, "0x" + "ab".repeat(65));
  assert.equal(request.quote, quote.quote);
  assert.equal(request.permitData, quote.permitData);
  assert.equal(request.simulateTransaction, true);
});

test("rejects non-Classic routes and quotes for a different wallet, token pair or amount", () => {
  assert.throws(() => normalizeUniswapClassicQuote(classicPayload({ routing:"DUTCH_V2" }), { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT }), /Only Uniswap Classic/);
  assert.throws(() => normalizeUniswapClassicQuote(classicPayload(), { swapper:TOKEN_OUT, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT }), /exact Base wallet/);
  assert.throws(() => normalizeUniswapClassicQuote(classicPayload(), { swapper:WALLET, tokenIn:TOKEN_OUT, tokenOut:TOKEN_IN, amount:AMOUNT }), /exact Base wallet/);
  assert.throws(() => normalizeUniswapClassicQuote(classicPayload(), { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:"2000000" }), /exact Base wallet/);
});

test("rejects Permit2 data with wrong chain, input token or amount", () => {
  const wrongChain = classicPayload();
  wrongChain.permitData.domain.chainId = 1;
  assert.throws(() => normalizeUniswapClassicQuote(wrongChain, { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT }), /Permit2 data/);
  const wrongToken = classicPayload();
  wrongToken.permitData.values.details.token = TOKEN_OUT;
  assert.throws(() => normalizeUniswapClassicQuote(wrongToken, { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT }), /Permit2 data/);
  const wrongAmount = classicPayload();
  wrongAmount.permitData.values.details.amount = "2000000";
  assert.throws(() => normalizeUniswapClassicQuote(wrongAmount, { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT }), /Permit2 data/);
});

test("allows a no-Permit2 quote only without a permit signature", () => {
  const quote = normalizeUniswapClassicQuote(classicPayload({ permit:false }), { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT });
  assert.equal(quote.requiresPermitSignature, false);
  assert.deepEqual(buildUniswapSwapRequest(quote), { quote:quote.quote, simulateTransaction:true });
  assert.throws(() => buildUniswapSwapRequest(quote, "0x" + "ab".repeat(65)), /must not be attached/);
});

test("normalizes only nonzero-calldata Base swap transactions bound to the quote wallet", () => {
  const quote = normalizeUniswapClassicQuote(classicPayload({ permit:false }), { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT });
  const result = normalizeUniswapSwapResponse({
    requestId:"swap-123",
    swap:TX("0x5555555555555555555555555555555555555555", "0x12345678abcd"),
    gasFee:"123456",
  }, quote);
  assert.equal(result.transaction.from, WALLET);
  assert.equal(result.transaction.chainId, 8453);
  assert.equal(result.transaction.value, "0");
  assert.equal(result.providerId, "uniswap");
  assert.equal(result.notSubmitted, true);
  assert.throws(() => normalizeUniswapSwapResponse({
    swap:{ ...TX("0x5555555555555555555555555555555555555555", "0x12345678abcd"), chainId:1 },
  }, quote), /connected Base wallet/);
  assert.throws(() => normalizeUniswapSwapResponse({
    swap:TX("0x5555555555555555555555555555555555555555", "0x12345678abcd"),
  }, quote), /connected Base wallet/);
});


test("rejects Uniswap approval transactions with native value or excessive gas limits", () => {
  assert.throws(() => normalizeUniswapApprovalResponse({
    approval:{ ...TX(TOKEN_IN, APPROVE(UNISWAP_PERMIT2, AMOUNT)), value:"1" },
  }, { walletAddress:WALLET, token:TOKEN_IN, amount:AMOUNT, chainId:8453 }), /cannot transfer native value/);
  assert.throws(() => normalizeUniswapApprovalResponse({
    approval:{ ...TX(TOKEN_IN, APPROVE(UNISWAP_PERMIT2, AMOUNT)), gasLimit:"10000001" },
  }, { walletAddress:WALLET, token:TOKEN_IN, amount:AMOUNT, chainId:8453 }), /gas limit exceeds/);
});
