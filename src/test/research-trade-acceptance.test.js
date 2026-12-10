import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const research = readFileSync(new URL("../app/components/NativePage.js", import.meta.url), "utf8");
const trade = readFileSync(new URL("../app/trade/page.js", import.meta.url), "utf8");

test("Research restores the last completed search from the current browser session", () => {
  assert.match(research, /RESEARCH_SESSION_KEY = "ppc:research-session:v1"/);
  assert.match(research, /sessionStorage\.getItem\(RESEARCH_SESSION_KEY/);
  assert.match(research, /RESEARCH_SESSION_MAX_AGE_MS/);
  assert.match(research, /setItems\(saved\.items\)/);
  assert.match(research, /setFilings\(saved\.filings\)/);
  assert.match(research, /setSearchQuery\(saved\.query\)/);
  assert.match(research, /setItems\(saved\.items\)/);
  assert.match(research, /setFilings\(saved\.filings\)/);
  assert.match(research, /setSearchQuery\(saved\.query\)/);
  assert.match(research, /writeResearchSession\(/);
  assert.match(research, /sessionStorage\.removeItem\(RESEARCH_SESSION_KEY\)/);
});

test("Trade token search presents selectable matches above the comparison form", () => {
  const searchIndex = trade.indexOf('aria-label="Find a stock-linked token"');
  const comparisonIndex = trade.indexOf("Compare trade options");
  assert.ok(searchIndex >= 0 && comparisonIndex > searchIndex, "search UI must appear before Compare trade options");
  assert.match(trade, /aria-label="Search stock-linked tokens"/);
  assert.match(trade, /role="listbox"/);
  assert.match(trade, /filteredTokens\.slice\(0,10\)\.map/);
  assert.match(trade, /setAssetAddress\(token\.address\);setTokenSearch\("")/);
});
