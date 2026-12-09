import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("wallet approval is exact-amount and only initiated by the Trade workspace", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /async function approveExactAmount\(\)/);
  assert.match(trade, /quote\.quote\.approvalSpender/);
  assert.match(trade, /BASE_ALLOWANCE_HOLDER/);
  assert.match(trade, /quote\.quote\.sellToken[\s\S]*quoteRequest\?\.sellToken/);
  assert.match(trade, /quote\.quote\.sellAmount[\s\S]*quoteRequest\?\.sellAmount/);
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
  assert.match(trade, /firmQuote\.transaction\?\.to[\s\S]*BASE_ALLOWANCE_HOLDER/);
  assert.match(trade, /firmQuote\.allowanceTarget[\s\S]*BASE_ALLOWANCE_HOLDER/);
  assert.equal((trade.match(/signer\.sendTransaction\(/g) || []).length, 4);
});

test("Trade workspace requires a fresh manual eligibility attestation", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /const \[attested, setAttested\] = useState\(false\)/);
  assert.doesNotMatch(trade, /params\.get\("attested"\)/);
  assert.match(trade, /Confirm the required non-U\.S\.-person and permitted-jurisdiction attestation/);
  assert.match(trade, /nonUsPersonAttested:attested/);
});

test("Trade workspace requires manual eligibility attestation and invalidates quotes when it is unchecked", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /const \[attested, setAttested\] = useState\(false\)/);
  assert.doesNotMatch(trade, /params\.get\("attested"\)/);
  assert.match(trade, /setAttested\(event\.target\.checked\);clearQuotes\(\)/);
  assert.match(trade, /!tradingEnabled \|\| !attested/);
});

test("trade inputs and eligibility attestation cannot change while wallet transactions are pending", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /disabled=\{approvalBusy\|\|swapBusy\}/);
  assert.match(trade, /disabled=\{loading\|\|approvalBusy\|\|swapBusy\|\|uniswapBusy\}/);
  assert.match(trade, /disabled=\{approvalBusy\|\|swapBusy\|\|uniswapBusy\} style=\{\{marginTop:2\}\}/);
});


test("Trade status explains that person and wallet screening blocks firm quotes and execution", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /config\.counterpartyScreening\?\.configured/);
  assert.match(trade, /Live execution readiness is incomplete — review the remaining prerequisites/);
  assert.match(trade, /firm quotes and execution remain unavailable/);
  assert.match(trade, /Required screening check: \{check\}/);
  assert.match(trade, /owner-approved screening provider/);
  assert.match(trade, /readiness dependencies, not environment-flag switches/);
});
