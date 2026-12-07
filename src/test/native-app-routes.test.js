import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const routes = [
  "overview", "watchlist", "portfolio", "research", "signals",
  "investigations", "dossiers", "connections", "evidence",
  "saved-companies", "money-train", "settings"
];

test("all required product sections have native Next.js route entry points", () => {
  for (const route of routes) {
    assert.ok(existsSync(resolve(root, "app", route, "page.js")), "missing native route: " + route);
  }
});

test("the legacy bundle-mounting route is not part of the native app", () => {
  assert.equal(existsSync(resolve(root, "app", "legacy", "page.js")), false);
});

test("Watchlist and native saved-company views share one storage key and update event", () => {
  const watchlist = readFileSync(resolve(root, "app", "watchlist", "page.js"), "utf8");
  const nativePage = readFileSync(resolve(root, "app", "components", "NativePage.js"), "utf8");
  assert.match(watchlist, /ppc-watchlist/);
  assert.match(watchlist, /ppc:watchlist-updated/);
  assert.match(watchlist, /ppc:watchlist-reconciled/);
  assert.match(nativePage, /ppc-watchlist/);
  assert.match(nativePage, /ppc:watchlist-reconciled/);
  const cloudSync = readFileSync(resolve(root, "app", "components", "CloudSync.js"), "utf8");
  assert.match(cloudSync, /ppc:watchlist-reconciled/);
  assert.match(cloudSync, /accountRef\.current=next/);
  assert.match(cloudSync, /if\(requestedAccount!==accountRef\.current\)return null/);
  assert.match(cloudSync, /if\(!payload\)return/);
  assert.match(nativePage, /ppc:watchlist-updated/);
  assert.match(nativePage, /storage/);
});
