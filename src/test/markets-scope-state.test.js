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

test("Markets refreshes changed scopes without collapsing the already-rendered table", () => {
  assert.match(markets, /const marketHasLoaded = useRef\(false\)/);
  assert.match(markets, /if \(isRefresh \|\| marketHasLoaded\.current\) setRefreshing\(true\); else setLoading\(true\)/);
  assert.match(markets, /marketHasLoaded\.current = true/);
});

test("Markets restores each scope's previous window scroll position after switching tabs", () => {
  assert.match(markets, /const scopeScroll = useRef\(\{\}\)/);
  assert.match(markets, /scopeScroll\.current\[scope\] = window\.scrollY/);
  assert.match(markets, /useLayoutEffect\(\(\) => \{/);
  assert.match(markets, /window\.scrollTo\(\{ top: savedScroll, left: 0, behavior: "instant" \}\)/);
  assert.match(markets, /onClick=\{\(\) => changeScope\("watchlist"\)\}/);
  assert.match(markets, /onClick=\{\(\) => changeScope\("all"\)\}/);
});

test("mobile Markets asset column stays readable while the table can scroll horizontally", () => {
  const styles = readFileSync(new URL("../app/markets/markets.module.css", import.meta.url), "utf8");
  assert.match(styles, /@media\(max-width:560px\)\{\.tableWrap th:first-child,\.tableWrap td:first-child\{min-width:190px\}/);
  assert.match(styles, /\.tableWrap table\{min-width:900px\}/);
});


test("Prices route keeps its explicit Prices page heading and route identity", () => {
  assert.match(markets, /<h1>Prices<\/h1>/);
  assert.match(markets, /BASE NETWORK · LIVE PRICE CHECKS/);
  assert.doesNotMatch(markets, /<h1>Market<\/h1>/);
});
