import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("wallet approval is exact-amount and only initiated by the Trade workspace", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /async function approveExactAmount\(\)/);
  assert.match(trade, /quote\.quote\.approvalSpender/);
  assert.match(trade, /BigInt\(quote\.quote\.sellAmount\)/);
  assert.match(trade, /signerAddress !== walletAddress\.toLowerCase\(\)/);
  assert.match(trade, /network\.chainId !== 8453n/);
});

test("swap confirmation is bound to the current wallet and exact firm quote", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /async function confirmSwap\(\)/);
  assert.match(trade, /firmQuote\.chainId === 8453/);
  assert.match(trade, /firmQuote\.sellToken[\s\S]*quoteRequest\.sellToken/);
  assert.match(trade, /firmQuote\.buyToken[\s\S]*quoteRequest\.buyToken/);
  assert.match(trade, /firmQuote\.sellAmount[\s\S]*quoteRequest\.sellAmount/);
  assert.match(trade, /quoteRequest\.taker[\s\S]*walletAddress\.toLowerCase\(\)/);
  assert.match(trade, /signerAddress !== walletAddress\.toLowerCase\(\)/);
  assert.match(trade, /firmQuote\.expiresAt/);
  assert.equal((trade.match(/signer\.sendTransaction\(/g) || []).length, 2);
});

test("AI investigation chat cannot approve, sign or submit wallet transactions", () => {
  const chat = read("../app/components/InvestigationChat.js");
  assert.doesNotMatch(chat, /sendTransaction\s*\(|signMessage\s*\(|signTypedData\s*\(|approve\s*\(/i);
});
