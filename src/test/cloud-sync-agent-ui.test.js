import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Cloud Sync exposes scheduled agent findings and monitoring health", () => {
  const component = read("../app/components/CloudSync.js");
  const worker = read("../workers/ppc-clarity-data.js");
  const research = read("../app/components/NativePage.js");
  assert.match(component, /Recent agent findings/);
  assert.match(component, /Disconnect Cloud Sync/);
  assert.match(component, /clientRef\.current\.signOut\(\)/);
  assert.match(component, /Background monitoring health/);
  assert.match(component, /sync\.monitoringStatus/);
  assert.match(component, /Stock Intelligence Agent/);
  assert.match(component, /AssetIdentity/);
  assert.match(component, /Base wallet transfers/);
  assert.match(component, /transferMonitoringIntervalMinutes/);
  assert.match(component, /Base transfers: every/);
  assert.match(component, /const asset=watchlist\.find/);
  assert.match(component, /const tokenAddress=asset\?\.address\|\|asset\?\.token_address\|\|asset\?\.tokenAddress/);
  assert.match(component, /JSON\.stringify\(\{symbol,tokenAddress,enabled,minPriority:"all"\}\)/);
  assert.match(component, /transfer_status/);
  assert.match(research, /complete scan and a unique contract match in the complete Base registry/);
  assert.match(research, /Base wallet transfers:/);
  assert.match(research, /transferMonitoringIntervalMinutes/);
  assert.match(research, /transfer_last_scanned_block/);
  assert.match(worker, /async scheduled\(controller,env,ctx\)/);
  assert.match(worker, /\/api\/news\?symbols=/);
});


test("Watchlist exposes independent wallet-scoped alert controls for each saved verified asset", () => {
  const page = read("../app/watchlist/page.js");
  const styles = read("../app/watchlist/watchlist.module.css");
  assert.match(page, /aria-label=\{"Enable alerts for " \+ company\.name\}/);
  assert.match(page, /checked=\{alertsEnabled\}/);
  assert.match(page, /onChange=\{event => toggleAssetAlert\(company, event\.target\.checked\)\}/);
  assert.match(page, /method: enabled \? "POST" : "DELETE"/);
  assert.match(page, /tokenAddress: company\.address/);
  assert.match(page, /credentials: "include"/);
  assert.match(page, /Enable Cloud Sync to turn on alerts/);
  assert.match(page, /className=\{styles\.remove\}/);
  assert.match(styles, /\.alertToggle/);
  assert.match(styles, /\.alertHint/);
});


test("Research composes authenticated ticker-matched monitoring findings into agent evidence", () => {
  const research = read("../app/components/NativePage.js");
  assert.ok(research.includes("agentState.authenticated?agentState.alertEvents.filter"));
  assert.ok(research.includes('kind:"monitoring"'));
  assert.ok(research.includes('source:"PPC Base Monitor · "'));
  assert.ok(research.includes("agentState.authenticated,agentState.alertEvents"));
  assert.ok(research.includes("filings.slice(0,4)"));
  assert.ok(research.includes("items.slice(0,4)"));
  assert.ok(research.includes("alertEvents.filter(item=>String(item.symbol||\"\").toUpperCase()===String(searchedAsset?.symbol||selectedSymbol).toUpperCase()).slice(0,4)"));
});

test("portfolio context is optional, time-bounded and excludes wallet/balance fields", () => {
  const portfolio = read("../app/portfolio/page.js");
  const research = read("../app/components/NativePage.js");
  assert.ok(portfolio.includes('localStorage.setItem("ppc:agent-portfolio-context"'));
  assert.ok(portfolio.includes("scanComplete:true"));
  assert.ok(portfolio.includes("symbol:String(item.symbol).trim().toUpperCase(),name:String(item.name||item.symbol).trim().slice(0,100)"));
  assert.ok(research.includes("age<=30*60*1000"));
  assert.ok(research.includes("{source.id} · {source.kind}"));
  assert.ok(research.includes("· support: {note.interpretation.supportingEvidenceIds.join"));
  assert.ok(research.includes("· contrary: {note.interpretation.contraryEvidenceIds.join"));
  assert.ok(research.includes("ppc:agent-portfolio-context-enabled"));
  assert.ok(research.includes("No wallet address or balances are sent."));
});


test("Research discloses read-only registry and DEX tool status with retrieval time", () => {
  const source = read("../app/components/NativePage.js");
  assert.ok(source.includes("agentAnalysis.readOnlyTools"));
  assert.ok(source.includes("agentAnalysis.toolsRetrievedAt"));
  assert.ok(source.includes("Base DEX observations"));
  assert.ok(source.includes("Read-only tool source"));
  assert.ok(source.includes('item.id==="TREG1"||item.id==="TDEX1"'));
  assert.ok(source.includes('agentAnalysis?.status!=="complete"&&agentAnalysis?.readOnlyTools'));
  assert.ok(source.includes("!response.ok&&response.status!==429&&!payload.readOnlyTools"));
  assert.ok(source.includes("const requestKey=[contractAddress,searchedAsset?.symbol||selectedSymbol"));
  assert.ok(!source.includes('if(!evidence.length){agentAnalysisKey.current=""'));
});


test("Research surfaces Base Transfer monitor status and source evidence", () => {
  const source = read("../app/components/NativePage.js");
  assert.ok(source.includes("transferMonitoring"));
  assert.ok(source.includes('"TMON3"'));
  assert.ok(source.includes("Base Transfer monitor"));
});


test("Research snapshots can be saved from read-only tool evidence without SEC or publisher items", () => {
  const source = read("../app/components/NativePage.js");
  assert.ok(source.includes("const canSaveResearchSnapshot=items.length>0||filings.length>0||Boolean(agentAnalysis?.evidence?.length)"));
  assert.ok(source.includes("disabled={!canSaveResearchSnapshot}"));
  assert.ok(source.includes("createResearchSnapshot({"));
});
