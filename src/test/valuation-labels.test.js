import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const frontend = await readFile(new URL("../public/assets/index-CzdTiGqH.js", import.meta.url), "utf8");

test("CSV valuation basis requires a usable DEX USD price", () => {
  assert.ok(frontend.includes('d?.priceUsd!=null?"DEX spot":h?"Fresh issuer NAV reference":"No current reference"'));
});

test("exposure breakdown labels DEX only when a usable USD price exists", () => {
  assert.ok(frontend.includes('(d.market?.priceUsd!=null?"DEX spot":"fresh NAV reference")'));
});

test("largest holding ranking excludes stale issuer NAV when no DEX price exists", () => {
  assert.ok(frontend.includes('b.shares*(b.market?.priceUsd??(!b.navStale?b.navPrice:0))-g.shares*(g.market?.priceUsd??(!g.navStale?g.navPrice:0))'));
});

test("position-linked timeline labels the actual valuation source", () => {
  assert.ok(frontend.includes('(T?.priceUsd!=null?"DEX pool observation":f.navStale?"No current reference":"Issuer NAV reference")'));
});

import vm from "node:vm";

test("24h portfolio return reports its DEX-only coverage denominator", () => {
  const match = frontend.match(/function yt\(e\)\{[\s\S]*?function bt\(e\)\{[\s\S]*?\}\}/);
  assert.ok(match, "24h valuation functions are present");
  const { yt, bt } = vm.runInNewContext(match[0] + ";({ yt, bt })");
  const result = bt([
    { shares: 1, market: { priceUsd: 110, priceChange24h: 10 } },
    { shares: 2, navPrice: 50, navStale: false },
  ]);
  assert.ok(Math.abs(yt({ shares: 1, market: { priceUsd: 110, priceChange24h: 10 } }) - 10) < 1e-9);
  assert.ok(Math.abs(result.delta - 10) < 1e-9);
  assert.ok(Math.abs(result.percent - 10) < 1e-9);
  assert.equal(result.covered, 1);
  assert.equal(result.total, 2);
  assert.equal(result.coveragePercent, 50);
});

test("24h portfolio return stays unavailable when no valid DEX observations exist", () => {
  const match = frontend.match(/function yt\(e\)\{[\s\S]*?function bt\(e\)\{[\s\S]*?\}\}/);
  assert.ok(match, "24h valuation functions are present");
  const { bt } = vm.runInNewContext(match[0] + ";({ bt })");
  const result = bt([
    { shares: 1, market: { priceUsd: 10, priceChange24h: -100 } },
    { shares: 0, market: { priceUsd: 10, priceChange24h: 5 } },
  ]);
  assert.equal(result.delta, null);
  assert.equal(result.percent, null);
  assert.equal(result.covered, 0);
  assert.equal(result.total, 2);
  assert.equal(result.coveragePercent, 0);
});


test("historical exposure positions preserve valuation source and observation time", () => {
  assert.ok(frontend.includes('priceBasis:r.basis,observedAt:r.market?.observedAt||r.h.navUpdatedAt||null'));
});

test("portfolio attribution excludes positions whose valuation source changed or is missing", () => {
  assert.ok(frontend.includes('if(!ae.priceBasis||ae.priceBasis!==Z.priceBasis){sourceMismatch++;continue}if(![le,V,oe,Te].every(Number.isFinite)||oe<=0||Te<=0)continue;'));
  assert.ok(frontend.includes('same recorded valuation source'));
  assert.ok(frontend.includes('same-source matched contracts'));
  assert.ok(frontend.includes('sourceMismatch,entered:Ie'));
  assert.ok(frontend.includes('contracts excluded because valuation source changed'));
});

test("new exposure snapshots retain priced and unpriced coverage counts", () => {
  assert.ok(frontend.includes('valuationCoverage:{pricedPositions:u.length,unpricedPositions:Math.max(0,Number(t.dataset.exposureUnpriced||0)),totalPositions:u.length+Math.max(0,Number(t.dataset.exposureUnpriced||0))}'));
});


test("historical allocation comparison uses verified contract addresses instead of ticker symbols", () => {
  assert.ok(frontend.includes('const previous=new Map(I.positions.filter(r=>r&&r.address).map(r=>[String(r.address).toLowerCase(),r])),current=new Map(y.map(r=>[r.address,r]))'));
  assert.ok(frontend.includes('Contract-level allocation change since previous snapshot'));
  assert.ok(frontend.includes('currentPositions=JSON.parse(document.querySelector("[data-exposure-history]")?.dataset.exposurePositions||"[]")'));
  assert.ok(frontend.includes('String(k.address).toLowerCase()'));
  assert.ok(frontend.includes('P.textContent="Contract allocation changes"'));
  assert.ok(!frontend.includes('I.issuers.find(F=>F.symbol===r.symbol)'));
});

test("selected snapshot comparisons exclude overlapping contracts with changed or missing valuation sources", () => {
  assert.ok(frontend.includes('basisBefore=typeof before?.priceBasis==="string"?before.priceBasis.trim():""'));
  assert.ok(frontend.includes('basisNow=typeof now?.priceBasis==="string"?now.priceBasis.trim():""'));
  assert.ok(frontend.includes('comparable=!overlap||(!!basisBefore&&basisBefore===basisNow)'));
  assert.ok(frontend.includes('delta:comparable?currentValue-previousValue:null'));
  assert.ok(frontend.includes('Not comparable — valuation source changed or metadata missing'));
  assert.ok(frontend.includes('contracts excluded because valuation source changed or its metadata is missing'));
});

test("selected snapshot comparisons disclose valuation coverage changes and legacy unknown coverage", () => {
  assert.ok(frontend.includes('previousCoverage=o.valuationCoverage&&typeof o.valuationCoverage==="object"?o.valuationCoverage:null'));
  assert.ok(frontend.includes('currentCoverage={pricedPositions:currentPositions.length,unpricedPositions:currentUnpriced,totalPositions:currentPositions.length+currentUnpriced}'));
  assert.ok(frontend.includes('coverageChanged=!!previousCoverage&&["pricedPositions","unpricedPositions","totalPositions"].some(k=>Number(previousCoverage[k])!==Number(currentCoverage[k]))'));
  assert.ok(frontend.includes('Valuation coverage changed since the saved snapshot.'));
  assert.ok(frontend.includes('Saved snapshot has no coverage metadata; coverage comparability is unknown.'));
});

test("exposure history CSV exports contract-level valuation evidence and snapshot coverage metadata", () => {
  assert.ok(frontend.includes('"Valuation coverage status","Priced positions","Unpriced positions","Total positions","Contract address","Symbol","Name","Shares","Reference price USD","Reference value USD","Price basis","Price observed at"'));
  assert.ok(frontend.includes('h=Array.isArray(d.positions)?d.positions.filter(g=>g&&typeof g==="object"&&!Array.isArray(g)):[]'));
  assert.ok(frontend.includes('g.address,g.symbol,g.name,g.shares,g.price,g.value,g.priceBasis,g.observedAt'));
  assert.ok(frontend.includes('coverage=v?"known":"unknown"'));
  assert.ok(frontend.includes('v?.pricedPositions??"",v?.unpricedPositions??"",v?.totalPositions??""'));
  assert.ok(frontend.includes('else l.push([...meta,"","","","","","","",""]'));
});

test("exposure history CSV safely skips malformed legacy snapshot and position entries", () => {
  assert.ok(frontend.includes('t=d.filter(r=>r&&typeof r==="object"&&!Array.isArray(r))'));
  assert.ok(frontend.includes('d.positions.filter(g=>g&&typeof g==="object"&&!Array.isArray(g))'));
  assert.ok(frontend.includes('else l.push([...meta,"","","","","","","",""]'));
});

test("exposure history CSV handles snapshots with no position records without inventing contracts", () => {
  assert.ok(frontend.includes('h.length)h.forEach(g=>l.push([...meta,g.address,g.symbol,g.name,g.shares,g.price,g.value,g.priceBasis,g.observedAt]'));
  assert.ok(frontend.includes('else l.push([...meta,"","","","","","","",""]'));
  assert.ok(frontend.includes('const v=d.valuationCoverage&&typeof d.valuationCoverage==="object"?d.valuationCoverage:null'));
});

test("exposure snapshot storage is restricted to a valid normalized wallet address", () => {
  assert.ok(frontend.includes('function exposureHistoryKey(){return typeof n.account==="string"&&/^0x[a-f0-9]{40}$/i.test(n.account)?"ppc-exposure-history:"+n.account.toLowerCase():null}'));
  assert.ok(frontend.includes('const N=exposureHistoryKey();let k=[],historyError="",historyRaw=null;try{if(N){historyRaw=localStorage.getItem(N);const r=readExposureHistory(N)') );
  assert.ok(frontend.includes('if(!l){i&&(i.textContent="Connect a wallet before saving exposure history.")'));
  assert.ok(frontend.includes('if(!s){w("Connect a wallet before exporting exposure history");return}'));
});

test("saved exposure snapshots record their owning wallet and reject mismatched records", () => {
  assert.ok(frontend.includes('account:n.account.toLowerCase(),createdAt:new Date().toISOString(),total:'));
  assert.ok(frontend.includes('(!A.account||A.account===n.account.toLowerCase())'));
  assert.ok(frontend.includes('(!v.account||v.account===n.account.toLowerCase())'));
});

test("selected exposure comparisons reload the snapshot from the active wallet store", () => {
  assert.ok(frontend.includes('const historyKey=exposureHistoryKey();if(!historyKey)'));
  assert.ok(frontend.includes('saved.find(v=>v&&v.id===s.value&&(!v.account||v.account===n.account.toLowerCase()))'));
  assert.ok(frontend.includes('That snapshot is not available in the connected wallet'));
});

test("deleting exposure snapshots uses the active wallet-scoped store", () => {
  assert.ok(frontend.includes('const t=exposureHistoryKey(),o=s.dataset.deleteExposure;if(!t)'));
});

test("wallet transitions clear any historical comparison selection and result", () => {
  assert.ok(frontend.includes('s!==n.account&&(n.account=s,document.getElementById("exposure-compare-select")&&(document.getElementById("exposure-compare-select").selectedIndex=0),document.getElementById("exposure-compare-result")?.replaceChildren()'));
  assert.ok(frontend.includes('n.portfolioLoaded=!1,n.portfolioScan=null,n.markets=[],n.research=null'));
});

test("late balance responses from a previous wallet cannot overwrite the active wallet balance", () => {
  assert.ok(frontend.includes('pe.request({method:"eth_getBalance",params:[s,"latest"]}).then(t=>{if(n.account===s)n.balance='));
});

test("exposure snapshot backup export is wallet-scoped and versioned", () => {
  assert.ok(frontend.includes('format:"ppc-exposure-history",version:1,account:n.account.toLowerCase()'));
  assert.ok(frontend.includes('data-export-exposure-backup'));
  assert.ok(frontend.includes('(!v.account||v.account===n.account.toLowerCase())'));
});

test("exposure snapshot restore rejects a backup belonging to another wallet", () => {
  assert.ok(frontend.includes('backup.account.toLowerCase()!==n.account.toLowerCase()'));
  assert.ok(frontend.includes('Backup does not belong to the connected wallet or has an unsupported format'));
  assert.ok(frontend.includes('Connect the destination wallet before restoring snapshots'));
});

test("exposure snapshot restore validates records, merges by ID, and caps history at 30", () => {
  assert.ok(frontend.includes('valid.length!==backup.snapshots.length'));
  assert.ok(frontend.includes('byId.set(v.id,{...v,account:n.account.toLowerCase()})'));
  assert.ok(frontend.includes('.slice(0,30)'));
  assert.ok(frontend.includes('file.size>2e6'));
});

test("exposure backup restore rechecks wallet identity after asynchronous file read", () => {
  assert.ok(frontend.includes('const fileText=await file.text();if(exposureHistoryKey()!==key)'));
  assert.ok(frontend.includes('Wallet changed while reading the backup; reconnect and try again'));
});

test("exposure history reads reject corrupted or non-array storage instead of overwriting it", () => {
  assert.ok(frontend.includes('function readExposureHistory(key){const raw=localStorage.getItem(key);if(raw==null||raw==="")return[];const parsed=JSON.parse(raw);if(!Array.isArray(parsed))throw new Error("Saved exposure history is corrupted; export or clear the damaged entry before continuing");return parsed}'));
  assert.ok(frontend.includes('p=readExposureHistory(l)}catch(err){i&&(i.textContent=err.message);w(err.message);return}'));
});

test("exposure history writes verify persisted bytes and surface storage failures", () => {
  assert.ok(frontend.includes('function writeExposureHistory(key,records){const serialized=JSON.stringify(records);localStorage.setItem(key,serialized);if(localStorage.getItem(key)!==serialized)throw new Error("Snapshot storage verification failed; no successful save can be confirmed");return true}'));
  assert.ok(frontend.includes('Could not save snapshot: "+(err?.message||"browser storage unavailable")'));
  assert.ok(frontend.includes('Could not remove snapshot: "+(err?.message||"browser storage unavailable")'));
});

test("snapshot restore uses validated reads and verified writes", () => {
  assert.ok(frontend.includes('const existing=readExposureHistory(key),current=existing.filter'));
  assert.ok(frontend.includes('writeExposureHistory(key,restored)'));
});

test("corrupt exposure history exposes wallet-scoped raw export and explicit clear controls", () => {
  assert.ok(frontend.includes('data-export-exposure-raw'));
  assert.ok(frontend.includes('data-clear-exposure-corrupt'));
  assert.ok(frontend.includes('ppc-exposure-history-raw-recovery'));
  assert.ok(frontend.includes('Download the original wallet-scoped storage value before clearing it.'));
});

test("corrupt history clear refuses readable data and verifies removal", () => {
  assert.ok(frontend.includes('if(valid){w("History is readable; refusing to clear it as corrupted");return}'));
  assert.ok(frontend.includes('localStorage.removeItem(key);if(localStorage.getItem(key)!==null)throw new Error("Storage removal could not be verified")'));
  assert.ok(frontend.includes('Damaged history cleared for this wallet only'));
});

test("damaged exposure history cannot be cleared until its raw recovery export is triggered", () => {
  assert.ok(frontend.includes('exposureRawRecoveryExportedFor=key;w("Downloaded raw wallet history for recovery")'));
  assert.ok(frontend.includes('if(exposureRawRecoveryExportedFor!==key){w("Download the raw recovery file before clearing damaged history");return}'));
});


test("exposure backup restore strictly validates snapshot identity, wallet, value, timestamp and record arrays", () => {
  assert.ok(frontend.includes('v.id.trim().length>0&&v.id.length<=128'));
  assert.ok(frontend.includes('typeof v.account==="string"&&/^0x[a-f0-9]{40}$/i.test(v.account)&&v.account.toLowerCase()===n.account.toLowerCase()'));
  assert.ok(frontend.includes('v.issuers.every(item=>item&&typeof item==="object"&&!Array.isArray(item))'));
  assert.ok(frontend.includes('v.positions.every(item=>item&&typeof item==="object"&&!Array.isArray(item))'));
  assert.ok(frontend.includes('typeof v.total==="number"&&Number.isFinite(v.total)&&v.total>=0'));
  assert.ok(frontend.includes('typeof v.createdAt==="string"&&Number.isFinite(Date.parse(v.createdAt))'));
});
