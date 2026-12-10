import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Cloud Sync exposes scheduled agent findings and monitoring health", () => {
  const component = read("../app/components/CloudSync.js");
  const worker = read("../workers/ppc-clarity-data.js");
  const research = read("../app/components/NativePage.js");
  assert.match(component, /Recent company updates/);
  assert.match(component, /Disconnect Cloud Sync/);
  assert.match(component, /clientRef\.current\.signOut\(\)/);
  assert.match(component, /Automatic check status/);
  assert.match(component, /sync\.monitoringStatus/);
  assert.match(component, /PPC research helper/);
  assert.match(component, /AssetIdentity/);
  assert.match(component, /Wallet activity on Base/);
  assert.match(component, /transferMonitoringIntervalMinutes/);
  assert.match(component, /Wallet activity on Base checked every/);
  assert.match(component, /const asset=watchlist\.find/);
  assert.match(component, /const tokenAddress=asset\?\.address\|\|asset\?\.token_address\|\|asset\?\.tokenAddress/);
  assert.match(component, /JSON\.stringify\(\{symbol,tokenAddress,enabled,minPriority:"all"\}\)/);
  assert.match(component, /transfer_status/);
  assert.match(research, /complete wallet scan and a verified token match/);
  assert.match(research, /Wallet activity:/);
  assert.match(research, /transferMonitoringIntervalMinutes/);
  assert.match(research, /transfer_last_scanned_block/);
  assert.match(worker, /async scheduled\(controller,env,ctx\)/);
  assert.match(worker, /\/api\/news\?symbols=/);
});


test("Watchlist exposes independent wallet-scoped alert controls for each saved verified asset", () => {
  const page = read("../app/watchlist/page.js");
  const styles = read("../app/watchlist/watchlist.module.css");
  assert.match(page, /aria-label=\{"Enable wallet-scoped monitoring alerts for " \+ company\.name\}/);
  assert.match(page, /checked=\{alertsEnabled\}/);
  assert.match(page, /onChange=\{event => toggleAssetAlert\(company, event\.target\.checked\)\}/);
  assert.match(page, /method: enabled \? "POST" : "DELETE"/);
  assert.match(page, /tokenAddress: company\.address/);
  assert.match(page, /credentials: "include"/);
  assert.match(page, /Enable Cloud Sync to turn on alerts/);\n  assert.match(page, /does not enable email delivery/);
  assert.match(page, /className=\{styles\.remove\}/);
  assert.match(styles, /\.alertToggle/);
  assert.match(styles, /\.alertHint/);
});


test("Research includes monitor events only when the ticker maps to one exact complete-registry contract", () => {
  const research = read("../app/components/NativePage.js");
  assert.ok(research.includes("function monitorEventsForAsset(asset=searchedAsset)"));
  assert.ok(research.includes("assetRegistryComplete"));
  assert.ok(research.includes("symbolMatches.length!==1"));
  assert.ok(research.includes("monitorEventsForAsset(searchedAsset).map"));
  assert.ok(research.includes('kind:"monitoring"'));
  assert.ok(research.includes('source:"PPC Base Monitor · "'));
  assert.ok(research.includes("agentState.authenticated,agentState.alertEvents"));
  assert.ok(research.includes("filings.slice(0,4)"));
  assert.ok(research.includes("items.slice(0,4)"));
});

test("Research refreshes opt-in portfolio context after Portfolio scans and clears it for Demo mode", () => {
  const portfolio = read("../app/portfolio/page.js");
  const research = read("../app/components/NativePage.js");
  assert.ok(portfolio.includes("ppc:portfolio-context-updated"));
  assert.ok(portfolio.includes("registryComplete:true"));
  assert.ok(research.includes('window.addEventListener("ppc:portfolio-context-updated",syncPortfolioContext)'));
  assert.ok(research.includes("stored?.registryComplete===true"));
  assert.ok(research.includes("No wallet address, balances or quantities are sent."));
});

test("portfolio context is optional, time-bounded and excludes wallet/balance fields", () => {
  const portfolio = read("../app/portfolio/page.js");
  const research = read("../app/components/NativePage.js");
  assert.ok(portfolio.includes('localStorage.setItem("ppc:agent-portfolio-context"'));
  assert.ok(portfolio.includes("scanComplete:true"));
  assert.ok(portfolio.includes("contractAddress=String(item.address||item.tokenAddress||\"\").toLowerCase()"));
  assert.ok(portfolio.includes("registryComplete:true"));
  assert.ok(research.includes("age<=30*60*1000"));
  assert.ok(research.includes("{source.id} · {source.kind}"));
  assert.ok(research.includes("sources supporting this: {note.interpretation.supportingEvidenceIds.join"));
  assert.ok(research.includes("sources that disagree: {note.interpretation.contraryEvidenceIds.join"));
  assert.ok(research.includes("ppc:agent-portfolio-context-enabled"));
  assert.ok(research.includes("No wallet address, balances or quantities are sent."));
});


test("Research discloses read-only registry and DEX tool status with retrieval time", () => {
  const source = read("../app/components/NativePage.js");
  assert.ok(source.includes("agentAnalysis.readOnlyTools"));
  assert.ok(source.includes("agentAnalysis.toolsRetrievedAt"));
  assert.ok(source.includes("Base trading-pool prices"));
  assert.ok(source.includes("Information source"));
  assert.ok(source.includes('item.id==="TREG1"||item.id==="TDEX1"'));
  assert.ok(source.includes('agentAnalysis?.status!=="complete"&&agentAnalysis?.readOnlyTools'));
  assert.ok(source.includes("!response.ok&&response.status!==429&&!payload.readOnlyTools"));
  assert.ok(source.includes("const requestKey=[contractAddress,searchedAsset?.symbol||selectedSymbol"));
  assert.ok(!source.includes('if(!evidence.length){agentAnalysisKey.current=""'));
});


test("Research surfaces wallet activity status and source evidence", () => {
  const source = read("../app/components/NativePage.js");
  assert.ok(source.includes("transferMonitoring"));
  assert.ok(source.includes('"TMON3"'));
  assert.ok(source.includes("Wallet activity"));
});


test("Research snapshots can be saved from read-only tool evidence without SEC or publisher items", () => {
  const source = read("../app/components/NativePage.js");
  assert.ok(source.includes("const canSaveResearchSnapshot=items.length>0||filings.length>0||Boolean(agentAnalysis?.evidence?.length)"));
  assert.ok(source.includes("disabled={!canSaveResearchSnapshot}"));
  assert.ok(source.includes("createResearchSnapshot({"));
});


test("Research renders evidence coverage and evidence-linked conditional scenario watchpoints", () => {
  const research = read("../app/components/NativePage.js");
  assert.match(research, /Sources found/);
  assert.match(research, /primarySourceCount/);
  assert.match(research, /discoveryLeadCount/);
  assert.match(research, /Things to watch for/);
  assert.match(research, /scenarioConditions\.scenarios/);
  assert.match(research, /scenario\.evidenceIds\.map/);
  assert.match(research, /href=\{source\.url\}/);
  assert.match(research, /coverageNote/);
});


test("Cloud Sync clearly distinguishes saved email opt-in from active delivery and explains blocked push permission", () => {
  const component = read("../app/components/CloudSync.js");
  assert.match(component, /Email preferences saved, but delivery is not active because the email provider is not configured/);
  assert.match(component, /no email will be delivered until the provider is configured/i);
  assert.match(component, /Notification\.permission==="denied"/);
  assert.match(component, /Notifications are blocked for this site in your browser settings/);
  assert.match(component, /No push subscription was created/);
});
