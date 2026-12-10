import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const surfaces = [
  "../app/overview/page.js",
  "../app/portfolio/page.js",
  "../app/markets/page.js",
  "../app/watchlist/page.js",
  "../app/trade/page.js",
  "../app/components/CloudSync.js",
  "../app/components/NativePage.js",
];

test("all major asset-specific product surfaces use the shared AssetIdentity component", () => {
  for (const path of surfaces) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.match(source, /import AssetIdentity from/);
    assert.match(source, /<AssetIdentity\b/);
  }
});

test("AssetIdentity uses secure registry logos, Coinbase official-image fallback, accessible labels and initials fallback", () => {
  const source = readFileSync(new URL("../app/components/AssetIdentity.js", import.meta.url), "utf8");
  assert.match(source, /\^https:/);
  assert.match(source, /role="img"/);
  assert.match(source, /aria-label=\{label\}/);
  assert.match(source, /initials\(name, symbol\)/);
  assert.match(source, /api\.coinbase\.com\/v1\/tokenized-stocks\/images\//);
  assert.match(source, /failedLogos/);
  assert.match(source, /onError=\{\(\)=>setFailedLogos/);
});

test("Cloud Sync monitored-asset selector includes registry logo and accessible initials fallback", () => {
  const source = readFileSync(new URL("../app/components/CloudSync.js", import.meta.url), "utf8");
  assert.match(source, /<AssetIdentity name=\{item\.name\|\|item\.symbol\} symbol=\{item\.symbol\} logoUrl=\{item\.icon\} size=\{26\}\/>/);
});

test("AssetIdentity truncates long labels and scales spacing for dense mobile rows", () => {
  const source = readFileSync(new URL("../app/components/AssetIdentity.js", import.meta.url), "utf8");
  assert.match(source, /gap:Math\.max\(6,Math\.round\(dimension\*\.25\)\)/);
  assert.match(source, /maxWidth:"100%"/);
  assert.match(source, /textOverflow:"ellipsis",whiteSpace:"nowrap"/);
});

test("nested Research and Evidence rows retain asset identity beside source material", () => {
  const source = readFileSync(new URL("../app/components/NativePage.js", import.meta.url), "utf8");
  assert.match(source, /filing\.ticker&&<AssetIdentity name=\{assetNameFor\(\{symbol:filing\.ticker\}\)\}/);
  assert.match(source, /item\.symbol&&<AssetIdentity name=\{assetNameFor\(\{symbol:item\.symbol\}\)\}/);
  assert.match(source, /review\.symbol&&<AssetIdentity name=\{assetNameFor\(\{symbol:review\.symbol\}\)\}/);
});


test("Evidence news leads and the selected evidence review retain the associated asset identity", () => {
  const source = readFileSync(new URL("../app/components/NativePage.js", import.meta.url), "utf8");
  assert.match(source, /item\.symbol&&<AssetIdentity name=\{assetNameFor\(\{symbol:item\.symbol\}\)\} symbol=\{item\.symbol\} logoUrl=\{logoFor\(\{symbol:item\.symbol\}\)\} size=\{26\}\/>/);
  assert.match(source, /reviewSource\.symbol&&<AssetIdentity name=\{assetNameFor\(\{symbol:reviewSource\.symbol\}\)\} symbol=\{reviewSource\.symbol\} logoUrl=\{logoFor\(\{symbol:reviewSource\.symbol\}\)\} size=\{26\}\/>/);
});


test("Research, Dossier and Evidence rows fall back to the active issuer identity when source metadata omits a ticker", () => {
  const source = readFileSync(new URL("../app/components/NativePage.js", import.meta.url), "utf8");
  assert.match(source, /item\.symbol\|\|selectedSymbol/);
  assert.match(source, /item\.symbol\|\|dossierSubject\.symbol/);
  assert.match(source, /!filing\.ticker&&selectedSymbol&&<AssetIdentity/);
  assert.match(source, /!item\.symbol&&selectedSymbol&&<AssetIdentity/);
});

test("Portfolio demo fixture tickers resolve logos from matching verified Coinbase Base registry assets", () => {
  const source = readFileSync(new URL("../app/portfolio/page.js", import.meta.url), "utf8");
  assert.match(source, /function logoForHolding\(holding, assetIcons, registryAssets\)/);
  assert.match(source, /symbol\.endsWith\("X"\)/);
  assert.match(source, /baseSymbol \+ "C"/);
  assert.match(source, /registryMatch\?\.icon/);
  assert.match(source, /logoUrl=\{logoForHolding\(activeHolding,assetIcons,registryAssets\)\}/);
  assert.match(source, /logoUrl=\{logoForHolding\(item,assetIcons,registryAssets\)\}/);
});
