import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("shared typography tokens load globally and establish readable body and metadata sizes", () => {
  const layout = read("../app/layout.js");
  const scale = read("../app/type-scale.css");
  assert.match(layout, /import ["']\.\/type-scale\.css["']/);
  assert.match(scale, /--type-body:0\.9375rem/);
  assert.match(scale, /--type-meta:0\.75rem/);
  assert.match(scale, /\.navitem\{font-size:14px\}/);
  assert.match(scale, /td\{font-size:13px\}/);
});

test("landing hero retains centered composition and enlarged navigation/CTA", () => {
  const styles = read("../app/landing.module.css");
  assert.match(styles, /\.hero\{[^}]*justify-items:center[^}]*text-align:center/);
  assert.match(styles, /\.nav nav a,\.baseLabel\{font-size:14px\}/);
  assert.match(styles, /\.launch,\.primary\{font-size:14px/);
});

test("theme persistence supports both Light and Dark instead of enforcing Light-only mode", () => {
  const shell = read("../app/components/AppShell.js");
  const globalStyles = read("../app/globals.css");
  assert.match(shell, /localStorage\.getItem\("ppc:theme"\)==="dark"\?"dark":"light"/);
  assert.match(shell, /document\.documentElement\.dataset\.theme=theme/);
  assert.match(globalStyles, /html\[data-theme="light"\]/);
  assert.match(globalStyles, /html\[data-theme="dark"\]/);
});

test("Trade workspace primary surfaces inherit the active Light or Dark theme tokens", () => {
  const source = read("../app/trade/page.js");
  assert.match(source, /const shell = \{ background:"var\(--surface\)", border:"1px solid var\(--line\)", color:"var\(--text\)"/);
  assert.match(source, /const input = \{[^\n]*background:"var\(--surface\)", color:"var\(--text\)"/);
  assert.match(source, /return <div style=\{\{width:"100%",maxWidth:"none",margin:0,display:"grid",gap:18,color:"var\(--text\)"\}\}/);
  assert.doesNotMatch(source, /const shell = \{ background:"#fff"/);
});

test("Trade status, route-selection and warning surfaces use theme-aware colors", () => {
  const source = read("../app/trade/page.js");
  assert.match(source, /walletAddress\?"color-mix\(in srgb,var\(--brand\) 10%,var\(--surface\)\)":"var\(--surface2\)"/);
  assert.match(source, /quote\.sourceCoverage\?\.complete\?"color-mix\(in srgb,var\(--positive, #287449\) 10%,var\(--surface\)\)":"var\(--surface2\)"/);
  assert.match(source, /color:"var\(--amber\)"/);
  assert.doesNotMatch(source, /background:"#[fF]{3,6}"/);
});

test("Research and Evidence primary surfaces inherit active theme tokens", () => {
  const source = read("../app/components/NativePage.js");
  assert.match(source, /const panel=\{background:"var\(--surface\)",border:"1px solid var\(--line\)"/);
  assert.match(source, /const field=\{width:"100%",background:"var\(--surface2\)",border:"1px solid var\(--line2\)",color:"var\(--text\)"/);
  assert.match(source, /background:"var\(--surface2\)"/);
  assert.doesNotMatch(source, /const panel=\{background:"#ffffff"/);
});

test("Research status badges and destructive controls use theme-aware colors", () => {
  const source = read("../app/components/NativePage.js");
  assert.match(source, /agentState\.authenticated\?"var\(--positive, #16805d\)"\:"var\(--muted\)"/);
  assert.match(source, /item\.status==="success"\?"var\(--positive, #16805d\)"\:"var\(--amber\)"/);
  assert.match(source, /background:"var\(--surface2\)",color:"var\(--red\)",borderColor:"var\(--line2\)"/);
  assert.doesNotMatch(source, /background:"#fff1f1"/);
});

test("Cloud Sync panels, inputs, status badges and consent dialog use theme tokens", () => {
  const source = read("../app/components/CloudSync.js");
  assert.match(source, /background:"var\(--surface\)"/);
  assert.match(source, /border:"1px solid var\(--line\)"/);
  assert.match(source, /const muted=\{color:"var\(--muted\)"/);
  assert.match(source, /item\.status==="success"\?"var\(--positive, #16805d\)":"var\(--amber\)"/);
  assert.doesNotMatch(source, /background:"#ffffff"/);
});

test("Unified Research workspace header and tabs inherit the active theme", () => {
  const source = read("../app/components/IntelligenceWorkspace.js");
  assert.match(source, /color:"var\(--brand\)"/);
  assert.match(source, /borderBottom:"1px solid var\(--line\)"/);
  assert.match(source, /background:activeTab===tab\.id\?"color-mix\(in srgb,var\(--brand\) 10%,var\(--surface\)\)":"transparent"/);
  assert.match(source, /color:activeTab===tab\.id\?"var\(--brand\)":"var\(--muted\)"/);
});

test("Markets partial-data warning uses theme-aware surface and status tokens", () => {
  const source = read("../app/markets/page.js");
  assert.match(source, /color:"var\(--amber\)",background:"var\(--surface2\)",border:"1px solid var\(--line2\)"/);
});

test("Overview coverage chart and tracked quote rows inherit Light/Dark theme tokens", () => {
  const source = read("../app/overview/page.js");
  assert.match(source, /conic-gradient\(var\(--brand\).*var\(--line\) 0\)/);
  assert.match(source, /background:"var\(--surface\)"/);
  assert.match(source, /borderBottom:"1px solid var\(--line\)"/);
  assert.match(source, /var\(--positive, #16834a\)/);
  assert.match(source, /var\(--negative, #c34b58\)/);
});

test("Portfolio enrollment notices, demo banners and contextual trade actions inherit the active theme", () => {
  const source = read("../app/portfolio/page.js");
  assert.match(source, /color-mix\(in srgb,var\(--positive\) 10%,var\(--surface\)\)/);
  assert.match(source, /color-mix\(in srgb,var\(--amber\) 10%,var\(--surface\)\)/);
  assert.match(source, /background:"color-mix\(in srgb,var\(--brand\) 10%,var\(--surface\)\)"/);
  assert.match(source, /color:"var\(--brand\)".*Buy/s);
  assert.doesNotMatch(source, /background:"#(?:fff|ffffff|edf4ff)"/);
});

test("Overview and Portfolio CSS modules use shared theme tokens for page surfaces and controls", () => {
  const overview = read("../app/overview/overview.module.css");
  const portfolio = read("../app/portfolio/portfolio.module.css");
  for (const source of [overview, portfolio]) {
    assert.match(source, /\.page\{[^}]*background:var\(--bg\);color:var\(--text\)/);
    assert.match(source, /background:var\(--surface\)/);
    assert.match(source, /border[^:]*:1px solid var\(--line\)/);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/);
    assert.doesNotMatch(source, /var\(--surface\)[0-9a-f]{2,}/i);
  }
  assert.match(overview, /color:var\(--brand-contrast, #fff\)/);
  assert.match(portfolio, /color:var\(--brand-contrast, #fff\)/);
});

test("Trade, Research and Cloud Sync action controls use semantic theme contrast and borders", () => {
  const trade = read("../app/trade/page.js");
  const research = read("../app/components/NativePage.js");
  const cloudSync = read("../app/components/CloudSync.js");
  assert.match(trade, /"1px solid var\(--brand\)"/);
  assert.match(trade, /border:"1px solid var\(--line\)"/);
  assert.match(trade, /border:"1px solid var\(--line2\)"/);
  assert.match(trade, /color:"var\(--brand-contrast, #fff\)"/);
  assert.match(trade, /background:quote\.quote\?\.providerId===route\.providerId\?"color-mix\(in srgb,var\(--brand\) 8%,var\(--surface\)\)":"var\(--surface\)"/);
  assert.match(research, /color:"var\(--brand-contrast, #fff\)"/);
  assert.match(cloudSync, /color:sync\.authenticated\?"var\(--brand\)":"var\(--brand-contrast, #fff\)"/);
  assert.doesNotMatch(trade, /border:"1px solid #[0-9a-fA-F]{6}"/);
});

test("Watchlist primary actions use semantic brand contrast in both themes", () => {
  const source = read("../app/watchlist/watchlist.module.css");
  assert.match(source, /\.row button\{[^}]*background:var\(--brand\);color:var\(--brand-contrast, #fff\)/);
  assert.doesNotMatch(source, /\.row button\{[^}]*color:var\(--surface\)/);
});

test("Markets and Watchlist cards, alerts and actions use semantic theme tokens", () => {
  const markets = read("../app/markets/markets.module.css");
  const watchlist = read("../app/watchlist/watchlist.module.css");
  for (const source of [markets, watchlist]) {
    assert.match(source, /background:var\(--surface\)/);
    assert.match(source, /border:1px solid var\(--line\)/);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/);
  }
  assert.match(markets, /\.positive\{color:var\(--positive\)/);
  assert.match(markets, /\.negative\{color:var\(--negative\)/);
  assert.match(watchlist, /\.row button\{[^}]*color:var\(--brand-contrast, #fff\)/);
  assert.match(watchlist, /\.notice\{background:color-mix\(in srgb,var\(--brand\) 10%,var\(--surface\)\)/);
});

test("Markets and Watchlist cards, alerts and actions use semantic theme tokens", () => {
  const markets = read("../app/markets/markets.module.css");
  const watchlist = read("../app/watchlist/watchlist.module.css");
  for (const source of [markets, watchlist]) {
    assert.match(source, /background:var\(--surface\)/);
    assert.match(source, /border:1px solid var\(--line\)/);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/);
    assert.doesNotMatch(source, /var\(--surface\)[0-9a-f]{2,}/i);
  }
  assert.match(markets, /\.positive\{color:var\(--positive\)/);
  assert.match(markets, /\.negative\{color:var\(--negative\)/);
  assert.match(watchlist, /\.row button\{[^}]*color:var\(--brand-contrast, #fff\)/);
  assert.match(watchlist, /\.notice\{background:color-mix\(in srgb,var\(--brand\) 10%,var\(--surface\)\)/);
});


test("Trade stock-linked token selector supports searchable name, ticker and contract filtering", () => {
  const trade = read("../app/trade/page.js");
  assert.match(trade, /const \[tokenSearch, setTokenSearch\] = useState\(""\)/);
  assert.match(trade, /\[item\.name, item\.symbol, item\.address\]/);
  assert.match(trade, /aria-label="Search stock-linked tokens"/);
  assert.match(trade, /filteredTokens\.slice\(0,10\)\.map\(token/);
});

test("Research searches are bounded, cancel stale requests and expose loading state", () => {
  const research = read("../app/components/NativePage.js");
  assert.match(research, /new AbortController\(\)/);
  assert.match(research, /setTimeout\(\(\)=>controller\.abort\(\),20000\)/);
  assert.match(research, /researchSearchController\.current\?\.abort\(\)/);
  assert.match(research, /aria-busy=\{searching\}/);
});

test("Wallet connection exits on relay errors or a bounded timeout without changing trade eligibility", () => {
  const wallet = read("../app/components/WalletConnect.js");
  const trade = read("../app/trade/page.js");
  assert.match(wallet, /Wallet connection timed out after 60 seconds/);
  assert.match(wallet, /data\?\.event==="CONNECT_ERROR"/);
  assert.match(wallet, /browser-injected wallet/);
  assert.match(trade, /config\?\.tradingEnabled === true/);
  assert.match(trade, /config\?\.eligibilityPolicyConfigured/);
});
