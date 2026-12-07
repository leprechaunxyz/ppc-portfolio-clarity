import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const routes = [
  "overview", "watchlist", "portfolio", "intelligence", "research", "signals",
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

test("Watchlist is independent from Intelligence and AI Workspace", () => {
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
  assert.match(nativePage, /searchIndependently/);
  assert.match(nativePage, /No Watchlist entry required/);
  const chat = readFileSync(resolve(root, "app", "components", "InvestigationChat.js"), "utf8");
  assert.match(chat, /fetch\("\/api\/assets"/);
  assert.match(chat, /No Watchlist entry required/);\n  const investigationApi = readFileSync(resolve(root, "api", "investigations.js"), "utf8");\n  assert.doesNotMatch(investigationApi, /Select a tracked company/);\n  assert.match(investigationApi, /encodeURIComponent\(company \|\| question\)/);
  const intelligence = readFileSync(resolve(root, "app", "components", "IntelligenceWorkspace.js"), "utf8");
  for (const tab of ["Research", "Dossiers", "Connections", "Evidence", "Signals"]) assert.ok(intelligence.includes(tab));
  const shell = readFileSync(resolve(root, "app", "components", "AppShell.js"), "utf8");
  assert.ok(shell.includes('["Intelligence","/intelligence"'));
  assert.ok(shell.includes('["AI Workspace","/investigations"'));
  assert.doesNotMatch(shell, /Money Train|Saved Companies/);
});
