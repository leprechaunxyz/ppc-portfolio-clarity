import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Watchlist exposes wallet-scoped alert toggles on each saved asset", () => {
  const page = read("../app/watchlist/page.js");
  const styles = read("../app/watchlist/watchlist.module.css");
  const cloudSync = read("../app/components/CloudSync.js");

  assert.match(page, /Enable wallet-scoped monitoring alerts for /);
  assert.match(page, /checked=\{alertsEnabled\}/);
  assert.match(page, /fetch\("\/api\/reviews\?action=session"/);
  assert.match(page, /fetch\("\/api\/reviews\?action=alerts"/);
  assert.match(page, /tokenAddress: company\.address/);
  assert.match(page, /method: enabled \? "POST" : "DELETE"/);
  assert.match(page, /ppc:watchlist-alert-updated/);
  assert.match(page, /Enable Cloud Sync to turn on alerts/);
  assert.match(page, /does not enable email delivery/);
  assert.match(styles, /\.alertToggle/);
  assert.match(cloudSync, /ppc:watchlist-alert-updated/);
});

test("Watchlist alert state is separate from removing a saved asset", () => {
  const page = read("../app/watchlist/page.js");
  assert.match(page, /function removeCompany\(address\)/);
  assert.match(page, /async function toggleAssetAlert\(company, enabled\)/);
  assert.match(page, /onClick=\{\(\) => removeCompany\(company\.address\)\}/);
  assert.match(page, /onChange=\{event => toggleAssetAlert\(company, event\.target\.checked\)\}/);
});
