import test from "node:test";
import assert from "node:assert/strict";
import { classifyAgentIntent, validateResolvedTradeIntent } from "../lib/agent-intent.js";

test("ordinary research and investment questions never become trade instructions", () => {
  for (const prompt of [
    "Research NVIDIA for me",
    "Should I buy $200 of NVIDIA?",
    "Would you sell 25% of my position?",
    "Compare Apple and Microsoft",
    "What do you think about buying this stock?"
  ]) {
    assert.equal(classifyAgentIntent(prompt).kind, "research", prompt);
  }
});

test("explicit buy instruction becomes a non-executable trade proposal", () => {
  const intent = classifyAgentIntent("Buy $200 worth of NVIDIA for me using the best route", {
    chainId: 8453,
    spendTokenSymbol: "USDC"
  });
  assert.equal(intent.kind, "prepare_trade");
  assert.equal(intent.side, "buy");
  assert.deepEqual(intent.amount, { value: "200", denomination: "USD" });
  assert.equal(intent.assetQuery, "NVIDIA");
  assert.equal(intent.executionAllowed, false);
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

test("sell-by-percentage is explicit while dollar-denominated sells request token units", () => {
  const percentage = classifyAgentIntent("Sell 25% of my NVIDIA position");
  assert.equal(percentage.kind, "prepare_trade");
  assert.deepEqual(percentage.amount, { value: "25", denomination: "PERCENT" });

  const dollarValue = classifyAgentIntent("Sell $100 of NVIDIA");
  assert.equal(dollarValue.kind, "clarify");
  assert.ok(dollarValue.missingFields.includes("tokenAmountOrPercentage"));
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
});
