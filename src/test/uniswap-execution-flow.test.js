import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Uniswap Classic API execution modes remain compliance-gated and server-keyed", () => {
  const api = read("../api/trade-quote.js");
  assert.match(api, /"uniswap-approval", "uniswap-quote", "uniswap-swap"/);
  assert.match(api, /mode\.startsWith\("uniswap-"\).*UNISWAP_API_KEY/);
  assert.match(api, /\["firm", "uniswap-approval", "uniswap-quote", "uniswap-swap"\].includes\(mode\)/);
  assert.match(api, /fetchUniswapApproval/);
  assert.match(api, /fetchUniswapClassicQuote/);
  assert.match(api, /fetchUniswapClassicSwap/);
  assert.match(api, /uniswapExecutionAvailable:uniswapConfigured && eligibilityPolicyConfigured && counterpartyScreening\.configured/);
});

test("Trade UI requires a fresh Permit2 approval check and exact quote before Uniswap signing", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /mode:"uniswap-approval"/);
  assert.match(trade, /mode:"uniswap-quote"/);
  assert.match(trade, /mode:"uniswap-swap"/);
  assert.match(trade, /signer\.signTypedData\(uniswapQuote\.permitData\.domain, uniswapQuote\.permitData\.types, uniswapQuote\.permitData\.values\)/);
  assert.match(trade, /config\?\.uniswapExecutionAvailable/);
  assert.match(trade, /setUniswapApproval\(null\);setUniswapQuote\(null\);setUniswapTransaction\(null\)/);
});

test("Uniswap wallet transactions are simulated, chain- and wallet-bound, then user-signed", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /provider\.call\(\{ from:signerAddress, to:tx\.to, data:tx\.data, value:0n \}\)/);
  assert.match(trade, /provider\.call\(\{ from:signerAddress, to:tx\.to, data:tx\.data, value \}\)/);
  assert.match(trade, /network\.chainId !== 8453n/);
  assert.match(trade, /signerAddress !== transactionWallet/);
  assert.match(trade, /await signer\.sendTransaction\(request\)/);
  assert.match(trade, /ppc:portfolio-refresh/);
});

test("Uniswap execution remains a distinct Classic lifecycle and does not mix UniswapX", () => {
  const execution = read("../lib/uniswap-execution.js");
  assert.match(execution, /String\(payload\.routing \|\| ""\)\.toUpperCase\(\) !== "CLASSIC"/);
  assert.match(execution, /protocols:\["V2","V3","V4"\]/);
  assert.match(execution, /permitAmount:"EXACT"/);
  assert.doesNotMatch(execution, /DUTCH_V2|DUTCH_V3|PRIORITY/);
});

test("Uniswap Permit2 approval is blocked when the issuer B20 transfer preflight fails", () => {
  const trade = read("../app/trade/page.js");
  const approvalFlow = trade.slice(trade.indexOf("async function submitUniswapApproval"), trade.indexOf("async function prepareUniswapSwap"));
  assert.match(approvalFlow, /checkB20TransferPreflight/);
  assert.match(approvalFlow, /if \(!transferPreflight\.allowed\)/);
});

test("Uniswap approval and Permit2 signing steps are bound to the current exact quote state", () => {
  const trade = read("../app/trade/page.js");
  const approvalFlow = trade.slice(trade.indexOf("async function submitUniswapApproval"), trade.indexOf("async function prepareUniswapSwap"));
  const permitFlow = trade.slice(trade.indexOf("async function prepareUniswapSwap"), trade.indexOf("async function confirmUniswapSwap"));
  assert.match(approvalFlow, /uniswapApproval\.wallet/);
  assert.match(approvalFlow, /uniswapApproval\.token/);
  assert.match(approvalFlow, /uniswapApproval\.amount/);
  assert.match(permitFlow, /uniswapQuote\.providerId !== "uniswap"/);
  assert.match(permitFlow, /uniswapQuote\.routing !== "CLASSIC"/);
  assert.match(permitFlow, /uniswapQuote\.sellAmount/);
});

test("Uniswap execution quote discloses the fixed one-percent slippage tolerance", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /Maximum possible price change: 1%/);
});
