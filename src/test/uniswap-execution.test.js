import test from "node:test";
import assert from "node:assert/strict";
import {
  UNISWAP_PERMIT2,
  normalizeUniswapApprovalResponse,
  normalizeUniswapClassicQuote,
  buildUniswapSwapRequest,
  normalizeUniswapSwapResponse,
  fetchUniswapApproval,
  fetchUniswapClassicQuote,
  fetchUniswapClassicSwap,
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
    swap:{ ...TX("0x5555555555555555555555555555555555555555", "0x12345678abcd"), from:TOKEN_OUT },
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


test("server-side approval and Classic quote requests use the expected Base API contracts", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options, body:JSON.parse(options.body) });
    const payload = url.endsWith("/check_approval")
      ? { requestId:"approval-ok", approval:null, cancel:null }
      : classicPayload();
    return new Response(JSON.stringify(payload), { status:200, headers:{"Content-Type":"application/json"} });
  };
  const approval = await fetchUniswapApproval({
    request:{walletAddress:WALLET,token:TOKEN_IN,amount:AMOUNT,tokenOut:TOKEN_OUT},
    apiKey:"server-secret",
    fetchImpl,
  });
  assert.equal(approval.approvalRequired, false);
  const quote = await fetchUniswapClassicQuote({
    request:{taker:WALLET,sellToken:TOKEN_IN,buyToken:TOKEN_OUT,sellAmount:AMOUNT},
    apiKey:"server-secret",
    fetchImpl,
  });
  assert.equal(quote.routing, "CLASSIC");
  assert.equal(calls[0].url.endsWith("/check_approval"), true);
  assert.equal(calls[0].body.chainId, 8453);
  assert.equal(calls[0].body.amount, AMOUNT);
  assert.equal(calls[0].options.headers["x-api-key"], "server-secret");
  assert.deepEqual(calls[1].body.protocols, ["V2","V3","V4"]);
  assert.equal(calls[1].body.permitAmount, "EXACT");
  assert.equal(calls[1].body.tokenInChainId, 8453);
  assert.equal(calls[1].body.tokenOutChainId, 8453);
});

test("server-side swap request sends only the exact quote and its matching Permit2 signature", async () => {
  const quote = normalizeUniswapClassicQuote(classicPayload(), { swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT });
  let captured;
  const fetchImpl = async (url, options) => {
    captured = { url, options, body:JSON.parse(options.body) };
    return new Response(JSON.stringify({
      requestId:"swap-ok",
      swap:TX("0x5555555555555555555555555555555555555555", "0x12345678abcd"),
    }), { status:200, headers:{"Content-Type":"application/json"} });
  };
  const result = await fetchUniswapClassicSwap({
    quoteState:quote,
    signature:"0x" + "ab".repeat(65),
    request:{taker:WALLET,sellToken:TOKEN_IN,buyToken:TOKEN_OUT,sellAmount:AMOUNT},
    apiKey:"server-secret",
    fetchImpl,
  });
  assert.equal(result.providerId, "uniswap");
  assert.equal(captured.url.endsWith("/swap"), true);
  assert.deepEqual(captured.body.quote, quote.quote);
  assert.deepEqual(captured.body.permitData, quote.permitData);
  assert.equal(captured.body.signature, "0x" + "ab".repeat(65));
  assert.equal(captured.body.simulateTransaction, true);
  assert.equal(captured.options.headers["x-api-key"], "server-secret");
});

test("Uniswap provider failures are bounded and missing credentials fail before network calls", async () => {
  let calls = 0;
  await assert.rejects(() => fetchUniswapClassicQuote({
    request:{taker:WALLET,sellToken:TOKEN_IN,buyToken:TOKEN_OUT,sellAmount:AMOUNT},
    apiKey:"",
    fetchImpl:async()=>{calls++;return new Response("{}",{status:200});},
  }), /API key is not configured/);
  assert.equal(calls, 0);
  await assert.rejects(() => fetchUniswapClassicQuote({
    request:{taker:WALLET,sellToken:TOKEN_IN,buyToken:TOKEN_OUT,sellAmount:AMOUNT},
    apiKey:"server-secret",
    fetchImpl:async()=>new Response(JSON.stringify({detail:"x".repeat(500)}),{status:429}),
  }), /request failed \(429\)/);
});


test("rejects Classic quotes that redirect output away from the connected swapper", () => {
  const payload = classicPayload({ permit:false });
  payload.quote.output.recipient = TOKEN_OUT;
  assert.throws(() => normalizeUniswapClassicQuote(payload, {
    swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount:AMOUNT,
  }), /exact Base wallet, token pair and input amount/);
});


test("rejects Permit2 amounts outside the uint160 allowance range", () => {
  const payload = classicPayload();
  const amount = (1n << 160n).toString();
  payload.quote.input.amount = amount;
  payload.permitData.values.details.amount = amount;
  assert.throws(() => normalizeUniswapClassicQuote(payload, {
    swapper:WALLET, tokenIn:TOKEN_IN, tokenOut:TOKEN_OUT, amount,
  }), /Permit2 data/);
});
