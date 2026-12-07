import test from "node:test";
import assert from "node:assert/strict";
import { classifyAgentIntent, classifyAgentIntentWithHistory, validateResolvedTradeIntent } from "../lib/agent-intent.js";

test("ordinary research, advice questions and negated instructions never become trades", () => {
  for (const prompt of ["Research NVIDIA for me","Should I buy $200 of NVIDIA?","Would you sell 25% of my position?","Compare Apple and Microsoft","What do you think about buying this stock?","I don't want to buy $200 of NVIDIA for me","Never sell my NVIDIA position"]) {
    assert.equal(classifyAgentIntent(prompt).kind, "research", prompt);
  }
});

test("explicit buy instruction becomes a non-executable trade proposal", () => {
  const intent = classifyAgentIntent("Buy $200 worth of NVIDIA for me using USDC via the best route");
  assert.equal(intent.kind, "prepare_trade");
  assert.equal(intent.side, "buy");
  assert.deepEqual(intent.amount, { value: "200", denomination: "USD" });
  assert.equal(intent.assetQuery, "NVIDIA");
  assert.equal(intent.spendTokenSymbol, "USDC");
  assert.equal(intent.executionAllowed, false);
});

test("a direct request phrased as a question is recognized as an action request", () => {
  assert.equal(classifyAgentIntent("Can you buy $200 of NVIDIA?", { spendTokenSymbol: "USDC" }).kind, "prepare_trade");
});

test("missing amount, asset or spend token requires clarification", () => {
  assert.ok(classifyAgentIntent("Buy NVIDIA for me", { spendTokenSymbol: "USDC" }).missingFields.includes("amount"));
  assert.ok(classifyAgentIntent("Buy $200 for me", { spendTokenSymbol: "USDC" }).missingFields.includes("asset"));
  assert.ok(classifyAgentIntent("Buy $200 of NVIDIA for me").missingFields.includes("spendToken"));
});

test("unsupported payment tokens are clarified instead of being misrouted as USDC", () => {
  const intent = classifyAgentIntent("Buy $200 of NVIDIA using USDT");
  assert.equal(intent.kind, "clarify");
  assert.ok(intent.missingFields.includes("supportedSpendToken"));
});

test("follow-up replies resolve a pending payment-token clarification", () => {
  const history = [
    { role: "user", content: "Buy $200 of NVIDIA for me" },
    { role: "assistant", content: "Which Base token should be used to pay?", intentKind: "clarify" }
  ];
  const intent = classifyAgentIntentWithHistory("USDC", history);
  assert.equal(intent.kind, "prepare_trade");
  assert.equal(intent.spendTokenSymbol, "USDC");
  assert.deepEqual(intent.amount, { value: "200", denomination: "USD" });
});

test("a clarification can replace an explicitly unsupported payment token", () => {
  const history = [
    { role: "user", content: "Buy $200 of NVIDIA using USDT" },
    { role: "assistant", content: "The initial flow supports USDC only. Would you like to use USDC?", intentKind: "clarify" }
  ];
  const intent = classifyAgentIntentWithHistory("USDC", history);
  assert.equal(intent.kind, "prepare_trade");
  assert.equal(intent.spendTokenSymbol, "USDC");
});

test("server-side asset clarifications can be resolved without falling back to the selected company", () => {
  const history = [
    { role: "user", content: "Buy $200 of Apple using USDC" },
    { role: "assistant", content: "I couldn't match that asset to the verified registry.", intentKind: "clarify", intentMissingFields: ["asset"] }
  ];
  const intent = classifyAgentIntentWithHistory("AAPL", history, { selectedAsset: { name: "NVIDIA Corporation", symbol: "NVDA" } });
  assert.equal(intent.kind, "prepare_trade");
  assert.equal(intent.assetQuery, "AAPL");
  assert.equal(intent.spendTokenSymbol, "USDC");
});

test("follow-up replies resolve a missing amount and a percentage sale", () => {
  const buyHistory = [
    { role: "user", content: "Buy NVIDIA for me" },
    { role: "assistant", content: "What exact amount?", intentKind: "clarify" }
  ];
  const buy = classifyAgentIntentWithHistory("200 USDC", buyHistory, { selectedAsset: { name: "NVIDIA", symbol: "NVDA" } });
  assert.equal(buy.kind, "prepare_trade");

  const sellHistory = [
    { role: "user", content: "Sell $100 of NVIDIA" },
    { role: "assistant", content: "Specify token units or percentage", intentKind: "clarify" }
  ];
  const sell = classifyAgentIntentWithHistory("25%", sellHistory);
  assert.equal(sell.kind, "clarify");
  assert.ok(sell.missingFields.includes("tokenAmountOrPercentage"));
  assert.deepEqual(sell.amount, { value: "25", denomination: "PERCENT" });
});

test("sell-by-percentage resolves selected asset context", () => {
  const intent = classifyAgentIntent("Sell 25% of my position", { selectedAsset: { name: "NVIDIA", symbol: "NVDA" } });
  assert.equal(intent.kind, "clarify");
  assert.ok(intent.missingFields.includes("tokenAmountOrPercentage"));
  assert.deepEqual(intent.amount, { value: "25", denomination: "PERCENT" });
  assert.equal(intent.assetQuery, "NVIDIA");
});

test("dollar-denominated sells require token units or a position percentage", () => {
  const intent = classifyAgentIntent("Sell $100 of NVIDIA");
  assert.equal(intent.kind, "clarify");
  assert.ok(intent.missingFields.includes("tokenAmountOrPercentage"));
});

test("arbitrary token swaps are clarified because the initial route supports stock buys and sells only", () => {
  const intent = classifyAgentIntent("Swap 100 USDC into NVIDIA");
  assert.equal(intent.kind, "clarify");
  assert.equal(intent.side, "swap");
  assert.ok(intent.missingFields.includes("supportedAction"));
});

test("unsupported chains are clarified rather than silently routed", () => {
  const intent = classifyAgentIntent("Buy $200 of NVIDIA for me", { chainId: 1, spendTokenSymbol: "USDC" });
  assert.ok(intent.missingFields.includes("supportedChain"));
});

test("asset resolution rejects unverified, malformed, non-Base and zero-amount assets", () => {
  const intent = classifyAgentIntent("Buy $200 of NVIDIA for me", { spendTokenSymbol: "USDC" });
  const good = { address: "0x0000000000000000000000000000000000000001", chainId: 8453, tradable: true };
  assert.equal(validateResolvedTradeIntent(intent, { ...good, address: "bad" }).valid, false);
  assert.equal(validateResolvedTradeIntent(intent, { ...good, chainId: 1 }).valid, false);
  assert.equal(validateResolvedTradeIntent(intent, { ...good, tradable: false }).valid, false);
  assert.equal(validateResolvedTradeIntent(intent, good).valid, true);
  assert.equal(validateResolvedTradeIntent({ ...intent, amount: { value: "0", denomination: "USD" } }, good).valid, false);
});
