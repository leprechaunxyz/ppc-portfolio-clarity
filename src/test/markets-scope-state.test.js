import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const markets = readFileSync(new URL("../app/markets/page.js", import.meta.url), "utf8");

test("Markets keeps independent pagination, search and sorting state for Registry and Watchlist", () => {
  assert.match(markets, /const \[scopeViews, setScopeViews\] = useState\(/);
  assert.match(markets, /all: \{ marketPage: 1, searchTerm: "", sort:/);
  assert.match(markets, /watchlist: \{ marketPage: 1, searchTerm: "", sort:/);
  assert.match(markets, /\[scope\]: \{ \.\.\.current\[scope\], \.\.\.patch \}/);
  assert.doesNotMatch(markets, /setMarketPage\(1\);\s*\}, \[scope, searchTerm\]\)/);
});

test("Markets restores each scope's previous window scroll position after switching tabs", () => {
  assert.match(markets, /const scopeScroll = useRef\(\{\}\)/);
  assert.match(markets, /scopeScroll\.current\[scope\] = window\.scrollY/);
  assert.match(markets, /useLayoutEffect\(\(\) => \{/);
  assert.match(markets, /window\.scrollTo\(\{ top: savedScroll, left: 0, behavior: "instant" \}\)/);
  assert.match(markets, /onClick=\{\(\) => changeScope\("watchlist"\)\}/);
  assert.match(markets, /onClick=\{\(\) => changeScope\("all"\)\}/);
});
