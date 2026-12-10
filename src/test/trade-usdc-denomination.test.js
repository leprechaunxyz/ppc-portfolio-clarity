import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const tradePage = readFileSync(new URL("../app/trade/page.js", import.meta.url), "utf8");
const tradeApi = readFileSync(new URL("../api/trade-quote.js", import.meta.url), "utf8");

test("Buy and Sell both accept USDC amounts; Sell uses an exact USDC output request", () => {
  assert.match(tradePage, /const amountDecimals = 6/);
  assert.match(tradePage, /parseUnits\(String\(amount\)\.replace\(\/,\/g, ""\)\.trim\(\), amountDecimals\)\.toString\(\)/);
  assert.match(tradePage, /SPEND AMOUNT \(USDC\)/);
  assert.match(tradePage, /RECEIVE AMOUNT \(USDC\)/);
  assert.match(tradePage, /side === "buy" \? \{ sellAmount:enteredUsdcAmount \} : \{ buyAmount:enteredUsdcAmount \}/);
});

test("sell quote requests send buyAmount instead of a guessed stock-token sell amount", () => {
  assert.match(tradeApi, /const exactOutput = Boolean\(buyAmount\)/);
  assert.match(tradeApi, /exactOutput\?\{buyAmount\}:\{sellAmount\}/);
  assert.match(tradeApi, /normalizeZeroExPrice\(payload,\{sellToken,buyToken,\.\.\.\(exactOutput\?\{buyAmount\}:\{sellAmount\}\)\}\)/);
});

test("exact-output sell quotes cannot enter firm or Uniswap execution preparation without max-input execution support", () => {
  assert.match(tradeApi, /mode === "firm" && body\.buyAmount/);
  assert.match(tradeApi, /mode\.startsWith\("uniswap-"\) && body\.buyAmount/);
  assert.match(tradePage, /!quoteRequest\?\.buyAmount && tradingEnabled/);
  assert.match(tradePage, /quoteRequest\?\.buyAmount \|\| quote\?\.quote\?\.providerId/);
});

test("sell quote UI explains the USDC target and maximum stock-token input", () => {
  assert.match(tradePage, /USDC target:/);
  assert.match(tradePage, /estimated stock tokens to sell: up to/);
  assert.match(tradePage, /no firm sell execution is enabled for this quote type yet/);
});
