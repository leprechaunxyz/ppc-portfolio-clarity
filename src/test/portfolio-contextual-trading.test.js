import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Portfolio prepares buy and sell routes for verified holding contracts", () => {
  const portfolio = read("../app/portfolio/page.js");
  const trade = read("../app/trade/page.js");
  assert.match(portfolio, /ADDRESS\.test\(tokenAddress\)/);
  assert.match(portfolio, /\/trade\?assetAddress=/);
  assert.match(portfolio, /&side=buy/);
  assert.match(portfolio, /&side=sell/);
  assert.match(trade, /params\.get\(["']assetAddress["']\)/);
  assert.match(trade, /params\.get\(["']side["']\)/);
});
