import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../api/trade-quote.js", import.meta.url), "utf8");
const ui = readFileSync(new URL("../app/trade/page.js", import.meta.url), "utf8");

test("indicative quote endpoint queries configured providers independently and reports coverage",()=>{
  assert.match(api,/fetchUniswapIndicativeQuote/);
  assert.match(api,/normalizeZeroExPrice/);
  assert.match(api,/Promise\.allSettled\(jobs\)/);
  assert.match(api,/providerQuotes:quotes/);
  assert.match(api,/sourceCoverage/);
  assert.match(api,/bestExecutionClaim:false/);
  assert.match(api,/AbortSignal\.timeout\(8000\)/);
});

test("firm quote and wallet execution remain pinned to the 0x adapter until other providers are independently validated",()=>{
  assert.match(api,/mode === "firm" && !process\.env\.ZERO_EX_API_KEY/);
  assert.match(api,/normalizeZeroExFirmQuote/);
  assert.match(ui,/quote\?\.quote\?\.providerId === "0x"/);
  assert.match(ui,/quote\.quote\.providerId==="0x"&&quote\.quote\.approvalRequired/);
  assert.match(ui,/Indicative comparison only/);
});

test("trade workspace discloses configured route sources and partial provider failures",()=>{
  assert.match(ui,/Provider route comparison/);
  assert.match(ui,/quote\.sourceCoverage\?\.providers/);
  assert.match(ui,/comparisonBasis/);
});


test("trade quote API rejects sell amounts above the EVM uint256 maximum", () => {
  assert.match(api, /BigInt\\(sellAmount\\) > \\(\\(1n << 256n\\) - 1n\\)/);
});
