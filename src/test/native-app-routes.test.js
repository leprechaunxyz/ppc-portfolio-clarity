import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const routes = [
  "overview", "watchlist", "portfolio", "intelligence",
  "investigations", "settings"
];

test("all required product sections have native Next.js route entry points", () => {
  for (const route of routes) {
    assert.ok(existsSync(resolve(root, "app", route, "page.js")), "missing native route: " + route);
  }
});

test("the legacy bundle-mounting route is not part of the native app", () => {
  assert.equal(existsSync(resolve(root, "app", "legacy", "page.js")), false);
});

test("Watchlist is the only saved-company collection and intelligence is independently searchable", () => {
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
  assert.match(nativePage, /ppc:watchlist-updated/);\n  assert.match(nativePage, /searchIndependently/);\n  assert.match(nativePage, /No Watchlist membership required/);
  assert.match(nativePage, /storage/);\n  const shell = readFileSync(resolve(root, "app", "components", "AppShell.js"), "utf8");\n  assert.match(shell, /Intelligence.*\\/intelligence/);\n  assert.match(shell, /AI Assistant.*\\/investigations/);\n  assert.doesNotMatch(shell, /Money Train|Saved Companies/);\n  const workspace = readFileSync(resolve(root, "app", "components", "IntelligenceWorkspace.js"), "utf8");\n  for (const tab of ["Research", "Dossiers", "Connections", "Evidence"]) assert.ok(workspace.includes(tab));
});
