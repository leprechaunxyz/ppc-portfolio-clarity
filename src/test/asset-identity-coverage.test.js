import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("shared asset identity is used across all major asset-display surfaces", () => {
  for (const path of [
    "../app/overview/page.js",
    "../app/portfolio/page.js",
    "../app/markets/page.js",
    "../app/watchlist/page.js",
    "../app/components/NativePage.js",
    "../app/components/CloudSync.js",
    "../app/trade/page.js",
  ]) assert.match(read(path), /AssetIdentity/);
});

test("asset logos are HTTPS-only, accessible and have a monogram fallback", () => {
  const component = read("../app/components/AssetIdentity.js");
  assert.match(component, /https:/);
  assert.match(component, /aria-label=\{label\}/);
  assert.match(component, /initials\(name, symbol\)/);
  assert.match(component, /onError=\{\(\)=>setFailed\(true\)\}/);
});
