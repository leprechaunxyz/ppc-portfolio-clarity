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
  {address:"0xcccccccccccccccccccccccccccccccccccccccc",symbol:"FAKE"},
];
const registryAssets=[
  {address:"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",symbol:"AAPLx"},
  {address:"0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",symbol:"NVDAx"},
  {address:"0xdddddddddddddddddddddddddddddddddddddddd",symbol:"DUP"},
  {address:"0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",symbol:"DUP"},
];

test("only complete real scans for the same authenticated wallet can auto-enroll monitoring",()=>{
  const args={walletAddress:wallet,session,holdings,registryAssets,registryComplete:true,scanComplete:true,demoMode:false};
  assert.equal(buildPortfolioMonitoringPlan(args).eligible,true);
  assert.equal(buildPortfolioMonitoringPlan({...args,scanComplete:false}).reason,"incomplete-scan");
  assert.equal(buildPortfolioMonitoringPlan({...args,demoMode:true}).reason,"demo-mode");
  assert.equal(buildPortfolioMonitoringPlan({...args,walletAddress:"0x2222222222222222222222222222222222222222"}).reason,"wallet-session-mismatch");
  assert.equal(buildPortfolioMonitoringPlan({...args,session:{authenticated:false}}).reason,"cloud-sync-not-authenticated");
});

test("monitoring enrollment requires a unique ticker-to-exact-contract registry match",()=>{
  const plan=buildPortfolioMonitoringPlan({walletAddress:wallet,session,holdings:[...holdings,{address:"0xffffffffffffffffffffffffffffffffffffffff",symbol:"DUP"}],registryAssets,registryComplete:true,scanComplete:true,demoMode:false});
  assert.deepEqual(plan.symbols,["AAPLX","NVDAX"]);
  assert.deepEqual(plan.assets,[
    {address:"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",symbol:"AAPLX"},
    {address:"0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",symbol:"NVDAX"},
  ]);
  assert.equal(plan.wallet,wallet);
});

test("ticker matches with a different contract or ambiguous registry symbols are not enrolled",()=>{
  const plan=buildPortfolioMonitoringPlan({walletAddress:wallet,session,holdings:[
    {address:"0x9999999999999999999999999999999999999999",symbol:"AAPLx"},
    {address:"0xffffffffffffffffffffffffffffffffffffffff",symbol:"DUP"},
  ],registryAssets,registryComplete:true,scanComplete:true,demoMode:false});
  assert.equal(plan.eligible,true);
  assert.equal(plan.reason,"no-verified-registry-holdings");
  assert.deepEqual(plan.symbols,[]);
});

test("Portfolio page only enrolls complete scans through matching signed Cloud Sync and loaded registry",()=>{
  const page=readFileSync(new URL("../app/portfolio/page.js",import.meta.url),"utf8");
  assert.match(page,/data\.scanComplete!==true/);
  assert.match(page,/\/api\/reviews\?action=session/);
  assert.match(page,/buildPortfolioMonitoringPlan/);
  assert.match(page,/registryAssets/);
  assert.match(page,/payload\.paginationComplete===true/);
  assert.match(page,/registryComplete/);
  assert.match(page,/registryAssets,registryComplete,monitoringRetry/);
  assert.match(page,/\/api\/reviews\?action=alerts/);
  assert.match(page,/tokenAddress:asset\.address/);
  assert.match(page,/credentials:"include"/);
});

test("incomplete token registry cannot auto-enroll portfolio monitoring", () => {
  const plan = buildPortfolioMonitoringPlan({
    walletAddress: wallet,
    session,
    holdings,
    registryAssets,
    registryComplete: false,
    scanComplete: true,
    demoMode: false,
  });
  assert.equal(plan.eligible, false);
  assert.equal(plan.reason, "registry-incomplete");
  assert.deepEqual(plan.assets, []);
});
