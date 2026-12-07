import test from "node:test";
import assert from "node:assert/strict";
import { classifyAgentIntent, validateResolvedTradeIntent } from "../lib/agent-intent.js";

test("ordinary research, advice questions and negated instructions never become trades", () => {
  for (const prompt of [
    "Research NVIDIA for me",
    "Should I buy $200 of NVIDIA?",
    "Would you sell 25% of my position?",
    "Compare Apple and Microsoft",
    "What do you think about buying this stock?",
    "I don't want to buy $200 of NVIDIA for me",
    "Never sell my NVIDIA position"
  ]) {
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
  const intent = classifyAgentIntent("Can you buy $200 of NVIDIA?", { spendTokenSymbol: "USDC" });
  assert.equal(intent.kind, "prepare_trade");
});

test("missing amount, asset or spend token requires clarification", () => {
  const noAmount = classifyAgentIntent("Buy NVIDIA for me", { spendTokenSymbol: "USDC" });
  assert.equal(noAmount.kind, "clarify");
  assert.ok(noAmount.missingFields.includes("amount"));

  const noAsset = classifyAgentIntent("Buy $200 for me", { spendTokenSymbol: "USDC" });
  assert.equal(noAsset.kind, "clarify");
  assert.ok(noAsset.missingFields.includes("asset"));

  const noSpendToken = classifyAgentIntent("Buy $200 of NVIDIA for me");
  assert.equal(noSpendToken.kind, "clarify");
  assert.ok(noSpendToken.missingFields.includes("spendToken"));
});

test("sell-by-percentage resolves selected asset context", () => {
  const intent = classifyAgentIntent("Sell 25% of my position", {
    selectedAsset: { name: "NVIDIA", symbol: "NVDA" }
  });
  assert.equal(intent.kind, "prepare_trade");
  assert.deepEqual(intent.amount, { value: "25", denomination: "PERCENT" });
  assert.equal(intent.assetQuery, "NVIDIA");
});

test("dollar-denominated sells require token units or a position percentage", () => {
  const intent = classifyAgentIntent("Sell $100 of NVIDIA");
  assert.equal(intent.kind, "clarify");
  assert.ok(intent.missingFields.includes("tokenAmountOrPercentage"));
});

test("swap requires an explicit input token and amount", () => {
  const intent = classifyAgentIntent("Swap 100 USDC into NVIDIA");
  assert.equal(intent.kind, "prepare_trade");
  assert.equal(intent.side, "swap");
  assert.equal(intent.spendTokenSymbol, "USDC");
  assert.equal(intent.assetQuery, "NVIDIA");
});

test("unsupported chains are clarified rather than silently routed", () => {
  const intent = classifyAgentIntent("Buy $200 of NVIDIA for me", {
    chainId: 1,
    spendTokenSymbol: "USDC"
  });
  assert.equal(intent.kind, "clarify");
  assert.ok(intent.missingFields.includes("supportedChain"));
});

test("asset resolution rejects unverified, malformed or non-Base assets", () => {
  const intent = classifyAgentIntent("Buy $200 of NVIDIA for me", { spendTokenSymbol: "USDC" });
  assert.equal(validateResolvedTradeIntent(intent, { address: "not-an-address", chainId: 8453, tradable: true }).valid, false);
  assert.equal(validateResolvedTradeIntent(intent, { address: "0x0000000000000000000000000000000000000001", chainId: 1, tradable: true }).valid, false);
  assert.equal(validateResolvedTradeIntent(intent, { address: "0x0000000000000000000000000000000000000001", chainId: 8453, tradable: false }).valid, false);
  assert.equal(validateResolvedTradeIntent(intent, { address: "0x0000000000000000000000000000000000000001", chainId: 8453, tradable: true }).valid, true);
  assert.equal(validateResolvedTradeIntent({ ...intent, amount: { value: "0", denomination: "USD" } }, { address: "0x0000000000000000000000000000000000000001", chainId: 8453, tradable: true }).valid, false);
});
