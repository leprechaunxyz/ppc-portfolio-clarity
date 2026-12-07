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
  assert.match(nativePage, /ppc:watchlist-updated/);
  assert.match(nativePage, /searchIndependently/);
  assert.match(nativePage, /No Watchlist membership required/);
  assert.match(nativePage, /storage/);
  const shell = readFileSync(resolve(root, "app", "components", "AppShell.js"), "utf8");
  assert.ok(shell.includes('["Intelligence","/intelligence"'));
  assert.ok(shell.includes('["AI Workspace","/investigations"'));
  assert.doesNotMatch(shell, /Money Train|Saved Companies/);
  const workspace = readFileSync(resolve(root, "app", "components", "IntelligenceWorkspace.js"), "utf8");
  for (const tab of ["Research", "Dossiers", "Connections", "Evidence"]) assert.ok(workspace.includes(tab));
});

test("AI Workspace is a conversational interface backed by a server-only API route", () => {
  const page = readFileSync(resolve(root, "app", "investigations", "page.js"), "utf8");
  const chat = readFileSync(resolve(root, "app", "components", "AIChatWorkspace.js"), "utf8");
  const api = readFileSync(resolve(root, "app", "api", "chat", "route.js"), "utf8");
  assert.match(page, /AIChatWorkspace/);
  assert.match(chat, /fetch\("\/api\/chat"/);
  assert.match(chat, /localStorage/);
  assert.match(chat, /Watchlist is optional/);
  assert.match(api, /process\.env\.OPENAI_API_KEY/);
  assert.match(api, /Cross-origin requests are not allowed/);
  assert.match(api, /never invent current prices/);
  assert.match(api, /never claim to have connected a wallet/);
});
