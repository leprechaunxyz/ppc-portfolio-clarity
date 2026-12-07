import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPortfolioMonitoringPlan } from "../lib/portfolio-monitoring.js";

const wallet="0x1111111111111111111111111111111111111111";
const session={authenticated:true,address:wallet.toUpperCase()};
const holdings=[
  {address:"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",symbol:"AAPLx"},
  {address:"0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",symbol:"NVDAx"},
  {address:"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",symbol:"AAPLx"},
  {address:"invalid",symbol:"FAKE"}
];

test("only complete real scans for the same authenticated wallet can auto-enroll monitoring",()=>{
  assert.equal(buildPortfolioMonitoringPlan({walletAddress:wallet,session,holdings,scanComplete:true,demoMode:false}).eligible,true);
  assert.equal(buildPortfolioMonitoringPlan({walletAddress:wallet,session,holdings,scanComplete:false,demoMode:false}).reason,"incomplete-scan");
  assert.equal(buildPortfolioMonitoringPlan({walletAddress:wallet,session,holdings,scanComplete:true,demoMode:true}).reason,"demo-mode");
  assert.equal(buildPortfolioMonitoringPlan({walletAddress:"0x2222222222222222222222222222222222222222",session,holdings,scanComplete:true,demoMode:false}).reason,"wallet-session-mismatch");
  assert.equal(buildPortfolioMonitoringPlan({walletAddress:wallet,session:{authenticated:false},holdings,scanComplete:true,demoMode:false}).reason,"cloud-sync-not-authenticated");
});

test("monitoring enrollment deduplicates verified contract holdings by symbol and excludes invalid addresses",()=>{
  const plan=buildPortfolioMonitoringPlan({walletAddress:wallet,session,holdings,scanComplete:true,demoMode:false});
  assert.deepEqual(plan.symbols,["AAPLX","NVDAX"]);
  assert.equal(plan.wallet,wallet);
});

test("Portfolio page only enrolls complete scans through the matching signed Cloud Sync session",()=>{
  const page=readFileSync(new URL("../app/portfolio/page.js",import.meta.url),"utf8");
  assert.match(page,/data\.scanComplete!==true/);
  assert.match(page,/\/api\/reviews\?action=session/);
  assert.match(page,/buildPortfolioMonitoringPlan/);
  assert.match(page,/\/api\/reviews\?action=alerts/);
  assert.match(page,/credentials:"include"/);
});
