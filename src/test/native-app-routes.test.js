import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const routes = [
  "overview", "watchlist", "portfolio", "indexes", "intelligence", "research", "signals",
  "investigations", "dossiers", "connections", "evidence",
  "saved-companies", "money-train", "settings"
];

test("all required product sections have native Next.js route entry points", () => {
  for (const route of routes) assert.ok(existsSync(resolve(root, "app", route, "page.js")), "missing native route: " + route);
});

test("the legacy bundle-mounting route is not part of the native app", () => {
  assert.equal(existsSync(resolve(root, "app", "legacy", "page.js")), false);
});

test("legacy intelligence destinations redirect into the unified tabbed workspace", () => {
  for (const [route, tab] of [["research", "research"], ["dossiers", "dossiers"], ["connections", "connections"], ["evidence", "evidence"], ["signals", "signals"]]) {
    const source = readFileSync(resolve(root, "app", route, "page.js"), "utf8");
    assert.ok(source.includes('/intelligence?tab=' + tab));
  }
  for (const route of ["saved-companies", "money-train"]) {
    const source = readFileSync(resolve(root, "app", route, "page.js"), "utf8");
    assert.match(source, /redirect\("\/watchlist"\)/);
  }
  const apiRoute = readFileSync(resolve(root, "app", "api", "[...path]", "route.js"), "utf8");
  assert.doesNotMatch(apiRoute, /investigationsHandler|api\/investigations/);
});

test("Watchlist is independent from Intelligence and the local investigation notebook", () => {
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
  assert.match(nativePage, /You do not need to follow a company first/);
  assert.match(nativePage, /mode==="investigations"/);
  assert.match(nativePage, /function saveNote/);
  assert.match(nativePage, /General investigation/);
  const intelligence = readFileSync(resolve(root, "app", "components", "IntelligenceWorkspace.js"), "utf8");
  for (const tab of ["Research", "Company reports", "Related tokens", "Sources", "Updates"]) assert.ok(intelligence.includes(tab));
  const shell = readFileSync(resolve(root, "app", "components", "AppShell.js"), "utf8");
  assert.ok(shell.includes('["Research","/intelligence"'));
  assert.ok(shell.includes('["Index Studio","/indexes"'));
  assert.ok(shell.includes('["Trade","/trade"'));
  assert.doesNotMatch(shell, /Money Train|Saved Companies/);
  assert.doesNotMatch(shell, /writePageScroll|readPageScroll|ppc:page-scroll:/);

  assert.match(shell, /window\.history\.scrollRestoration="manual"/);
  assert.match(shell, /window\.scrollTo\(\{top:0,left:0,behavior:"instant"\}\)/);
  assert.match(shell, /title:"Home",\s*items:NAV\.slice\(0,1\)/);
  assert.match(shell, /title:"Portfolio",\s*items:NAV\.slice\(1,6\)/);
  assert.match(shell, /title:"Research",\s*items:NAV\.slice\(6,7\)/);
  assert.match(shell, /title:"Workspace",\s*items:NAV\.slice\(7,8\)/);
});


test("Prices destination uses its own Prices heading without changing the route identity", () => {
  const markets = readFileSync(resolve(root, "app", "markets", "page.js"), "utf8");
  const shell = readFileSync(resolve(root, "app", "components", "AppShell.js"), "utf8");
  assert.ok(markets.includes("<h1>Prices</h1>"));
  assert.ok(!markets.includes("<h1>Markets</h1>"));
  assert.ok(shell.includes('["Prices","/markets"'));
});

test("production route smoke test expects the corrected Prices heading", () => {
  const smoke = readFileSync(resolve(root, "scripts", "smoke-routes.mjs"), "utf8");
  assert.ok(smoke.includes('["/markets", "Prices"]'));
  assert.ok(!smoke.includes('["/markets", "Markets"]'));
});

test("mobile workspace launcher stays bottom-centre with a compact touch target and safe-area clearance", () => {
  const css = readFileSync(resolve(root, "app", "globals.css"), "utf8");
  assert.ok(css.includes("left:50%!important;right:auto!important;top:auto!important;"));
  assert.ok(css.includes("bottom:calc(8px + env(safe-area-inset-bottom, 0px))!important;"));
  assert.ok(css.includes("width:48px!important;height:48px!important;flex:0 0 48px!important;"));
});

test("mobile Prices summary and toolbar spacing clears the fixed bottom-centre launcher", () => {
  const styles = readFileSync(resolve(root, "app", "markets", "markets.module.css"), "utf8");
  assert.ok(styles.includes(".heading{padding-top:16px;padding-bottom:12px}"));
  assert.ok(styles.includes(".heading p{font-size:12px;line-height:1.4}"));
  assert.ok(styles.includes(".metrics article{padding:8px 10px}"));
  assert.ok(styles.includes(".panel{padding:12px 10px;margin:8px 0}"));
});

test("Markets hands verified assets into Research and contextual route preparation", () => {
  const markets = readFileSync(resolve(root, "app", "markets", "page.js"), "utf8");
  const intelligencePage = readFileSync(resolve(root, "app", "intelligence", "page.js"), "utf8");
  const workspace = readFileSync(resolve(root, "app", "components", "IntelligenceWorkspace.js"), "utf8");
  const nativePage = readFileSync(resolve(root, "app", "components", "NativePage.js"), "utf8");
  const tradePage = readFileSync(resolve(root, "app", "trade", "page.js"), "utf8");
  assert.doesNotMatch(markets, /Open Trade workspace/);
  assert.match(markets, /\/intelligence\?tab=research&q=/);
  assert.match(intelligencePage, /params\?\.q/);
  assert.match(workspace, /initialSearchQuery/);
  assert.match(nativePage, /searchIndependently\(\{preventDefault\(\)\{\}\},query\)/);
  assert.match(nativePage, /Prepare to buy/);
  assert.match(nativePage, /Prepare to sell/);
  assert.match(nativePage, /\/trade\?assetAddress=/);
  assert.match(tradePage, /params\.get\("assetAddress"\)/);
  assert.match(tradePage, /params\.get\("side"\)/);
  assert.match(tradePage, /AssetIdentity name=\{asset\.name\}/);
});


test("Research receives wallet-scoped scheduled agent findings from Cloud Sync", () => {
  const cloudSync = readFileSync(resolve(root, "app", "components", "CloudSync.js"), "utf8");
  const nativePage = readFileSync(resolve(root, "app", "components", "NativePage.js"), "utf8");
  const worker = readFileSync(resolve(root, "workers", "ppc-clarity-data.js"), "utf8");
  assert.match(cloudSync, /ppc:agent-monitoring-updated/);
  assert.match(nativePage, /addEventListener\("ppc:agent-monitoring-updated"/);
  assert.match(nativePage, /Background stock intelligence agent/);
  assert.match(nativePage, /agentState\.monitoringStatus/);
  assert.match(nativePage, /agentState\.alertEvents/);
  assert.match(worker, /async scheduled\(controller,env,ctx\)/);
  assert.match(worker, /INSERT INTO alert_monitoring_state/);
  assert.match(worker, /INSERT INTO alert_events/);
});


test("asset logo matching prefers verified contract addresses and avoids ambiguous ticker matches", () => {
  const nativePage = readFileSync(resolve(root, "app", "components", "NativePage.js"), "utf8");
  const overview = readFileSync(resolve(root, "app", "overview", "page.js"), "utf8");
  const portfolio = readFileSync(resolve(root, "app", "portfolio", "page.js"), "utf8");
  assert.match(nativePage, /byAddress=assetRegistry\.find/);
  assert.match(nativePage, /symbolMatches\.length===1\?symbolMatches\[0\]:null/);
  assert.match(overview, /function assetForSymbol\(symbol\)/);
  assert.match(overview, /matches\.length===1\?matches\[0\]:null/);
  assert.match(portfolio, /function logoForHolding\(holding, assetIcons\)/);
  assert.match(portfolio, /holding\?\.icon \|\| assetIcons\[address\] \|\| assetIcons\[symbol\]/);
  assert.match(portfolio, /logoUrl=\{logoForHolding\(h,assetIcons\)\}/);
});


test("Research surfaces scheduled token-registry and DEX monitoring separately from company news", () => {
  const worker = readFileSync(resolve(root, "workers", "ppc-clarity-data.js"), "utf8");
  const nativePage = readFileSync(resolve(root, "app", "components", "NativePage.js"), "utf8");
  assert.match(worker, /async function monitorTokenRegistry/);
  assert.match(worker, /compareTokenRegistrySnapshots/);
  assert.match(worker, /token_monitoring_state/);
  assert.match(worker, /token_last_checked_at/);
  assert.match(worker, /market_price_usd/);
  assert.match(nativePage, /Supported token list:/);
  assert.match(nativePage, /Company reference price:/);
  assert.match(nativePage, /Money available in trading pool:/);
  assert.match(nativePage, /Features the company has paused:/);
});


test("Research presents the evidence-backed sentiment tracker before the article list",()=>{
  const nativePage=readFileSync(resolve(root,"app","components","NativePage.js"),"utf8");
  const engine=readFileSync(resolve(root,"lib","research-sentiment.js"),"utf8");
  const sentimentIndex=nativePage.indexOf('aria-label="Research news sentiment"');
  const workflowIndex=nativePage.indexOf("<AgentWorkflowCard");
  const summaryIndex=nativePage.indexOf('aria-label="PPC research summary"');
  const articleIndex=nativePage.indexOf("researchBrief.findings.map");
  assert.ok(sentimentIndex>=0);
  assert.ok(workflowIndex>sentimentIndex);
  assert.ok(summaryIndex>sentimentIndex);
  assert.ok(articleIndex>sentimentIndex);
  assert.match(nativePage,/Sentiment time window/);
  assert.match(nativePage,/\[7,30\]\.map/);
  assert.match(nativePage,/Inspect sentiment evidence and methodology/);
  assert.match(nativePage,/Coverage is partial/);
  assert.match(engine,/Mixed signals/);
  assert.match(engine,/deduplicates/i);
  assert.match(engine,/Insufficient evidence/);
});


test("merged agentic release features coexist behind explicit human and zero-spend gates",()=>{
  const nativePage=readFileSync(resolve(root,"app","components","NativePage.js"),"utf8");
  const workflowCard=readFileSync(resolve(root,"app","components","AgentWorkflowCard.js"),"utf8");
  const reasoning=readFileSync(resolve(root,"lib","agent-reasoning.js"),"utf8");
  const worker=readFileSync(resolve(root,"workers","ppc-clarity-data.js"),"utf8");
  const screening=readFileSync(resolve(root,"lib","rwa-counterparty-screening.js"),"utf8");
  const eligibility=readFileSync(resolve(root,"lib","rwa-eligibility.js"),"utf8");
  const cloudSync=readFileSync(resolve(root,"app","components","CloudSync.js"),"utf8");

  assert.match(nativePage,/buildResearchSentiment/);
  assert.match(nativePage,/aria-label="Research news sentiment"/);
  assert.match(nativePage,/AgentWorkflowCard/);
  assert.match(nativePage,/Sentiment time window/);
  assert.match(workflowCard,/aria-label="Stock intelligence agent workflow"/);
  assert.match(reasoning,/requiresUserReview: true/);
  assert.match(reasoning,/executionAllowed: false/);
  assert.ok(reasoning.includes('DEFAULT_AGENT_MODEL = "@cf/zai-org/glm-4.7-flash"'));
  assert.match(worker,/PPC_AI_FREE_TIER_CONFIRMED/);
  assert.doesNotMatch(worker,/PPC_AI_SPEND_APPROVED/);
  assert.match(worker,/featureEnabled&&freeTierConfirmed&&bindingAvailable/);
  assert.match(worker,/aiGateBlockers/);
  assert.match(nativePage,/No paid fallback is available/);
  assert.match(nativePage,/free_quota_exhausted/);
  assert.match(nativePage,/no paid fallback was attempted/);
  assert.match(worker,/PPC_AI_ENABLED/);
  assert.match(screening,/configured: false/);
  assert.match(screening,/SCREENING_PROVIDER_NOT_APPROVED/);
  assert.match(eligibility,/validateRwaAssetEligibilityPolicy/);
  assert.match(eligibility,/ASSET_POLICY_REVIEW_STALE_OR_INVALID/);
  assert.match(cloudSync,/delivery is not active because the email provider is not configured/);
  assert.match(cloudSync,/Notifications are blocked for this site in your browser settings/);
});
