import test from "node:test";
import assert from "node:assert/strict";
import { validateProgrammableIndex, calculateRebalance, fingerprintIndexDefinition, diffIndexDefinitions, assessIndexRisk, rebalanceUntouchedWeights, scaleConstituentWeights } from "../lib/programmable-index.js";

const a="0x1111111111111111111111111111111111111111";
const b="0x2222222222222222222222222222222222222222";

test("validates a 100% weighted index with cash reserve",()=>{
 const result=validateProgrammableIndex({name:"Base Innovators",cashReserve:10,maxConcentration:60,constituents:[{address:a,symbol:"AAA",weight:50,maxWeight:60},{address:b,symbol:"BBB",weight:50,maxWeight:60}]});
 assert.equal(result.totalWeight,100);
 assert.equal(result.driftThreshold,5);
});
test("rejects duplicate contract addresses and invalid total weights",()=>{
 assert.throws(()=>validateProgrammableIndex({name:"Duplicate",constituents:[{address:a,weight:50},{address:a,weight:50}]}),/once/);
 assert.throws(()=>validateProgrammableIndex({name:"Short",constituents:[{address:a,weight:90}],cashReserve:0}),/Basket allocations must total exactly 100%/);
});
test("rejects allocations above concentration and per-asset caps",()=>{
 assert.throws(()=>validateProgrammableIndex({name:"Overweight",maxConcentration:40,constituents:[{address:a,weight:50,maxWeight:60},{address:b,weight:50,maxWeight:60}]}),/maximum concentration/);
 assert.throws(()=>validateProgrammableIndex({name:"Over cap",constituents:[{address:a,weight:60,maxWeight:50},{address:b,weight:40,maxWeight:100}]}),/maximum weight/);
});
test("calculates buy and sell deltas against current portfolio weights",()=>{
 const result=calculateRebalance({totalValue:10000,targetWeights:[{address:a,symbol:"AAA",weight:60},{address:b,symbol:"BBB",weight:40}],currentWeights:[{address:a,weight:40},{address:b,weight:60}]});
 assert.equal(result.trades[0].side,"BUY"); assert.equal(result.trades[0].amountUsd,2000);
 assert.equal(result.trades[1].side,"SELL"); assert.equal(result.trades[1].amountUsd,-2000);
 assert.equal(result.grossTurnoverUsd,4000);
 assert.equal(result.rebalanceRequired,true);
 assert.equal(result.maxDrift,20);
});
test("rejects current allocations that do not total 100%",()=>{
 assert.throws(()=>calculateRebalance({totalValue:1000,targetWeights:[{address:a,weight:100}],currentWeights:[{address:a,weight:80}]}),/total 100/);
});
test("tracks cash-reserve target changes and drift thresholds",()=>{
 const result=calculateRebalance({totalValue:10000,targetWeights:[{address:a,symbol:"AAA",weight:90}],currentWeights:[{address:a,weight:95},{address:b,weight:0},{address:"cash-reserve",weight:5}],targetCashReserve:10,driftThreshold:6});
 assert.equal(result.cashAdjustmentUsd,500);
 assert.equal(result.maxDrift,5);
 assert.equal(result.rebalanceRequired,false);
});
test("rejects an invalid rebalance drift threshold",()=>{
 assert.throws(()=>validateProgrammableIndex({name:"Bad threshold",driftThreshold:0,constituents:[{address:a,weight:100}]}),/drift threshold/);
});
test("includes positions omitted from the target basket as proposed sells",()=>{
 const result=calculateRebalance({totalValue:10000,targetWeights:[{address:a,symbol:"AAA",weight:70}],currentWeights:[{address:a,weight:70},{address:b,symbol:"BBB",name:"Legacy holding",weight:20},{address:"cash-reserve",weight:10}],targetCashReserve:30,driftThreshold:5});
 assert.equal(result.outOfScope.length,1);
 assert.equal(result.outOfScope[0],b);
 assert.equal(result.trades.length,1);
 assert.equal(result.trades[0].side,"SELL");
 assert.equal(result.trades[0].targetWeight,0);
 assert.equal(result.trades[0].currentWeight,20);
 assert.equal(result.trades[0].amountUsd,-2000);
 assert.equal(result.grossTurnoverUsd,2000);
 assert.equal(result.maxDrift,20);
 assert.equal(result.rebalanceRequired,true);
 assert.equal(result.cashAdjustmentUsd,2000);
});
test("rejects duplicate, malformed or out-of-range current holdings even when their sum appears valid",()=>{
 assert.throws(()=>calculateRebalance({totalValue:1000,targetWeights:[{address:a,weight:100}],currentWeights:[{address:a,weight:50},{address:a,weight:50}]}),/only appear once/);
 assert.throws(()=>calculateRebalance({totalValue:1000,targetWeights:[{address:a,weight:100}],currentWeights:[{address:a,weight:-10},{address:b,weight:110}]}),/between 0 and 100/);
 assert.throws(()=>calculateRebalance({totalValue:1000,targetWeights:[{address:a,weight:100}],currentWeights:[{address:"not-an-address",weight:100}]}),/verified Base contract address/);
});
test("rejects malformed or duplicate target allocations and incomplete target totals",()=>{
 assert.throws(()=>calculateRebalance({totalValue:1000,targetWeights:[{address:a,weight:50},{address:a,weight:50}],currentWeights:[{address:a,weight:100}]}),/only appear once/);
 assert.throws(()=>calculateRebalance({totalValue:1000,targetWeights:[{address:a,weight:90}],currentWeights:[{address:a,weight:100}]}),/total 100/);
});
test("requires valid current and target reserve and a bounded drift threshold",()=>{
 const base={totalValue:1000,targetWeights:[{address:a,weight:100}],currentWeights:[{address:a,weight:100}]};
 assert.throws(()=>calculateRebalance({...base,targetCashReserve:-1}),/Target cash reserve/);
 assert.throws(()=>calculateRebalance({...base,driftThreshold:0}),/drift threshold/);
 assert.throws(()=>calculateRebalance({...base,currentWeights:null}),/unavailable/);
});

test("enforces the documented name, concentration and drift boundaries",()=>{
 const valid=validateProgrammableIndex({name:"Boundary Basket",maxConcentration:100,driftThreshold:0.5,constituents:[{address:a,weight:100,maxWeight:100}]});
 assert.equal(valid.maxConcentration,100);
 assert.equal(valid.driftThreshold,0.5);
 assert.throws(()=>validateProgrammableIndex({name:"",constituents:[{address:a,weight:100}]}),/name between/);
 assert.throws(()=>validateProgrammableIndex({name:"x".repeat(49),constituents:[{address:a,weight:100}]}),/name between/);
 assert.throws(()=>validateProgrammableIndex({name:"Bad cap",maxConcentration:0,constituents:[{address:a,weight:100}]}),/Maximum concentration/);
 assert.throws(()=>validateProgrammableIndex({name:"Bad asset cap",constituents:[{address:a,weight:100,maxWeight:0}]}),/maximum weight/);
});

test("applies the trade-value ceiling and triggers rebalance at the exact drift threshold",()=>{
 const input={
  totalValue:1000,
  targetWeights:[{address:a,weight:60},{address:b,weight:40}],
  currentWeights:[{address:a,weight:50},{address:b,weight:50}],
  driftThreshold:10,
 };
 const capped=calculateRebalance({...input,maxTradeUsd:99});
 assert.equal(capped.maxDrift,10);
 assert.equal(capped.rebalanceRequired,true);
 assert.equal(capped.grossTurnoverUsd,200);
 assert.equal(capped.withinTradeLimit,false);
 const allowed=calculateRebalance({...input,maxTradeUsd:100});
 assert.equal(allowed.withinTradeLimit,true);
});

test("simulates a full cash-reserve target as an asset exit without sending transactions",()=>{
 const result=calculateRebalance({
  totalValue:1000,
  targetWeights:[{address:a,symbol:"AAA",weight:0}],
  currentWeights:[{address:a,symbol:"AAA",weight:100}],
  targetCashReserve:100,
  driftThreshold:5,
 });
 assert.equal(result.trades.length,1);
 assert.equal(result.trades[0].side,"SELL");
 assert.equal(result.trades[0].amountUsd,-1000);
 assert.equal(result.cashAdjustmentUsd,1000);
 assert.equal(result.targetCashReserve,100);
 assert.equal(result.rebalanceRequired,true);
});


test("canonical index fingerprints ignore constituent ordering but change when rules change",()=>{
 const first=validateProgrammableIndex({name:"Versioned Index",cashReserve:10,maxConcentration:60,constituents:[{address:a,symbol:"AAA",weight:50,maxWeight:60},{address:b,symbol:"BBB",weight:50,maxWeight:60}]});
 const reordered=validateProgrammableIndex({name:"Versioned Index",cashReserve:10,maxConcentration:60,constituents:[{address:b,symbol:"BBB",weight:50,maxWeight:60},{address:a,symbol:"AAA",weight:50,maxWeight:60}]});
 const changed=validateProgrammableIndex({name:"Versioned Index",cashReserve:10,maxConcentration:60,constituents:[{address:a,symbol:"AAA",weight:55,maxWeight:60},{address:b,symbol:"BBB",weight:45,maxWeight:60}]});
 assert.equal(fingerprintIndexDefinition(first),fingerprintIndexDefinition(reordered));
 assert.notEqual(fingerprintIndexDefinition(first),fingerprintIndexDefinition(changed));
});

test("index definition diffs identify allocation, constituent and rule changes",()=>{
 const before={name:"Old Index",cashReserve:10,maxConcentration:60,driftThreshold:5,constituents:[{address:a,symbol:"AAA",weight:50,maxWeight:60},{address:b,symbol:"BBB",weight:50,maxWeight:60}]};
 const after={name:"New Index",cashReserve:5,maxConcentration:55,driftThreshold:4,constituents:[{address:a,symbol:"AAA",weight:55,maxWeight:60},{address:"0x3333333333333333333333333333333333333333",symbol:"CCC",weight:45,maxWeight:60}]};
 const changes=diffIndexDefinitions(before,after);
 assert.ok(changes.some(item=>item.field==="name"));
 assert.ok(changes.some(item=>item.field==="cashReserve"));
 assert.ok(changes.some(item=>item.field==="constituent.weight"&&item.address===a));
 assert.ok(changes.some(item=>item.field==="constituent"&&item.change==="removed"&&item.address===b));
 assert.ok(changes.some(item=>item.field==="constituent"&&item.change==="added"));
});


test("assesses concentration and DEX liquidity coverage without inventing missing observations",()=>{
 const risk=assessIndexRisk({
  constituents:[
   {address:a,symbol:"AAA",weight:60,maxWeight:70,sector:"Technology"},
   {address:b,symbol:"BBB",weight:40,maxWeight:60},
  ],
  marketPairs:[{address:a,liquidityUsd:250000,volume24h:50000,observedAt:"2026-12-10T10:00:00.000Z"}],
  fetchedAt:"2026-12-10T10:00:00.000Z",
  now:Date.parse("2026-12-10T10:01:00.000Z"),
 });
 assert.equal(risk.largestConstituentWeight,60);
 assert.equal(risk.effectiveConstituentCount,1/(0.6**2+0.4**2));
 assert.equal(risk.marketCoverageWeight,60);
 assert.equal(risk.liquidityCoverageWeight,60);
 assert.equal(risk.weightedPoolLiquidityUsd,150000);
 assert.equal(risk.lowestPoolLiquidityUsd,250000);
 assert.equal(risk.sectorCoverageWeight,60);
 assert.equal(risk.snapshotFresh,true);
 assert.equal(risk.assets[1].liquidityUsd,null);
});

test("marks stale or missing market snapshots as not fresh",()=>{
 const missing=assessIndexRisk({constituents:[{address:a,weight:100}]});
 assert.equal(missing.snapshotFresh,false);
 assert.equal(missing.marketCoverageWeight,0);
 const stale=assessIndexRisk({constituents:[{address:a,weight:100}],fetchedAt:"2026-12-10T00:00:00.000Z",now:Date.parse("2026-12-10T01:00:00.000Z")});
 assert.equal(stale.snapshotFresh,false);
});


test("rescales the existing constituent proportions when the cash reserve changes",()=>{
 const items=[{address:a,weight:40},{address:b,weight:30},{address:"0x3333333333333333333333333333333333333333",weight:15},{address:"0x4444444444444444444444444444444444444444",weight:15}];
 const half=scaleConstituentWeights(items,50);
 assert.deepEqual(half.map(item=>item.weight),[20,15,7.5,7.5]);
 assert.equal(half.reduce((sum,item)=>sum+item.weight,0)+50,100);
 const quarter=scaleConstituentWeights(half,75);
 assert.deepEqual(quarter.map(item=>item.weight),[10,7.5,3.75,3.75]);
 assert.equal(quarter.reduce((sum,item)=>sum+item.weight,0)+75,100);
});
test("scales an overcommitted existing basket down to the new investable budget",()=>{
 const items=[{address:a,weight:70},{address:b,weight:60}];
 const result=scaleConstituentWeights(items,50);
 assert.deepEqual(result.map(item=>item.weight),[26.92,23.08]);
 assert.equal(result.reduce((sum,item)=>sum+item.weight,0)+50,100);
});
test("splits an empty allocation evenly when a reserve is set before manual weights",()=>{
 const result=scaleConstituentWeights([{address:a,weight:0},{address:b,weight:0}],50);
 assert.deepEqual(result.map(item=>item.weight),[50,50]);
});
test("redistributes only untouched assets when a constituent is manually adjusted",()=>{
 const items=[{address:a,symbol:"AAA",weight:25},{address:b,symbol:"BBB",weight:25},{address:"0x3333333333333333333333333333333333333333",symbol:"CCC",weight:25},{address:"0x4444444444444444444444444444444444444444",symbol:"DDD",weight:25}];
 const first=rebalanceUntouchedWeights(items.map(item=>item.address===a?{...item,weight:40}:item),new Set([a]),0);
 assert.deepEqual(first.map(item=>item.weight),[40,20,20,20]);
 const second=rebalanceUntouchedWeights(first.map(item=>item.address===b?{...item,weight:30}:item),new Set([a,b]),0);
 assert.deepEqual(second.map(item=>item.weight),[40,30,15,15]);
 assert.equal(second.reduce((sum,item)=>sum+item.weight,0),100);
});

test("redistributes untouched weights after adding or removing a constituent, independently of cash reserve",()=>{
 const c="0x3333333333333333333333333333333333333333";
 const d="0x4444444444444444444444444444444444444444";
 const initial=[{address:a,weight:40},{address:b,weight:20},{address:c,weight:20},{address:d,weight:20}];
 const locked=new Set([a]);
 const added=rebalanceUntouchedWeights([...initial,{address:"0x5555555555555555555555555555555555555555",weight:0}],locked,0);
 assert.deepEqual(added.map(item=>item.weight),[40,15,15,15,15]);
 const removed=rebalanceUntouchedWeights(added.filter(item=>item.address!==d),locked,0);
 assert.deepEqual(removed.map(item=>item.weight),[40,20,20,20]);
 const reserveChanged=rebalanceUntouchedWeights(removed,locked,10);
 assert.deepEqual(reserveChanged.map(item=>item.weight),[40,20,20,20]);
 assert.equal(reserveChanged.reduce((sum,item)=>sum+item.weight,0),100);
});

test("preserves manual values and reports an overcommitted allocation without silently changing them",()=>{
 const items=[{address:a,weight:70},{address:b,weight:30}];
 const result=rebalanceUntouchedWeights(items,new Set([a,b]),0);
 assert.deepEqual(result.map(item=>item.weight),[70,30]);
 const oneLocked=rebalanceUntouchedWeights(items,new Set([a]),0);
 assert.deepEqual(oneLocked.map(item=>item.weight),[70,30]);
});
