import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Portfolio prepares buy and sell routes for verified holding contracts", () => {
  const portfolio = read("../app/portfolio/page.js");
  const trade = read("../app/trade/page.js");
  assert.match(portfolio, /ADDRESS\.test\(tokenAddress\)/);
  assert.match(portfolio, /\/trade\?assetAddress=/);
  assert.match(portfolio, /&side=buy/);
  assert.match(portfolio, /&side=sell/);
  assert.match(trade, /params\.get\(["']assetAddress["']\)/);
  assert.match(trade, /params\.get\(["']side["']\)/);
});


test("optional Research portfolio context persists contract identity without balances", () => {
  const portfolio = read("../app/portfolio/page.js");
  const research = read("../app/components/NativePage.js");
  assert.match(portfolio, /contractAddress,chainId:8453/);
  assert.match(portfolio, /return \[contractAddress,/);
  assert.match(research, /contractAddress:\/\^0x\[0-9a-f\]\{40\}\$\/i\.test/);
  assert.match(research, /chainId:item\?\.chainId===8453\?8453:null/);
  assert.match(research, /verified holdings matched by their unique token addresses/);
  assert.doesNotMatch(portfolio.slice(portfolio.indexOf("const positions="),portfolio.indexOf("try { localStorage.setItem")), /balance|walletAddress|exposure/);
});


test("Portfolio holdings open Research using company names in demo and stock codes for live data", () => {
  const portfolio = read("../app/portfolio/page.js");
  const researchRoute = read("../app/intelligence/page.js");
  const workspace = read("../app/components/IntelligenceWorkspace.js");
  assert.match(portfolio, /\/intelligence\?tab=research&q=/);
  assert.match(portfolio, /encodeURIComponent\(demoMode \? \(h\.name\|\|h\.symbol\|\|""\) : \(h\.symbol\|\|h\.name\|\|""\)\)/);
  assert.match(researchRoute, /params\?\.q/);
  assert.match(workspace, /initialSearchQuery=\{active\.id === "research" \? initialSearchQuery : ""\}/);
});


test("Demo mode labels fictional holdings and does not scan a real wallet", () => {
  const portfolio = read("../app/portfolio/page.js");
  const toggle = read("../app/components/DemoModeToggle.js");
  assert.match(portfolio, /const DEMO_RESULT =/);
  assert.match(portfolio, /if\(demoMode\)\{/);
  assert.match(portfolio, /setData\(DEMO_RESULT\)/);
  assert.match(portfolio, /DEMO MODE · SIMULATED DATA/);
  assert.match(portfolio, /These sample holdings and values are fictional examples/);
  assert.match(portfolio, /No wallet is connected, no funds are used and no blockchain transaction is performed/);
  assert.match(toggle, /DEMO ON/);
  assert.match(toggle, /LIVE DATA/);
});
