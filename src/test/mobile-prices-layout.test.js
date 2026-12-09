import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("mobile Prices intro stays compact so the bottom-centre launcher clears toolbar controls", () => {
  const page = readFileSync(resolve(root, "app", "markets", "page.js"), "utf8");
  const css = readFileSync(resolve(root, "app", "markets", "markets.module.css"), "utf8");
  assert.ok(page.includes("Browse stock-linked tokens on Base. Compare pool prices and liquidity. Prices are estimates, not guaranteed sale prices."));
  assert.ok(css.includes(".heading{padding-top:24px}"));
  assert.ok(css.includes(".actions{width:100%;justify-content:space-between}"));
});
