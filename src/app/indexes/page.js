"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AssetIdentity from "../components/AssetIdentity";
import { calculateRebalance, validateProgrammableIndex, assessIndexRisk, rebalanceUntouchedWeights, scaleConstituentWeights } from "../../lib/programmable-index.js";
import { runHistoricalBacktest } from "../../lib/historical-backtest.js";
import { buildIndexDefinitionManifest } from "../../lib/index-definition-manifest.js";
import { buildWalletCurrentAllocation } from "../../lib/basket-wallet-import.js";
import { filterBasketAssets } from "../../lib/basket-asset-search.js";
import { PROGRAMMABLE_INDEX_STORAGE_KEY, readSavedIndexes, upsertSavedIndex, removeSavedIndex, writeSavedIndexes, createVersionedIndex, compareIndexVersions } from "../../lib/programmable-index-storage.js";
import styles from "./indexes.module.css";

const DEMO_ASSETS = [
 {address:"0x1111111111111111111111111111111111111111",symbol:"AAPLx",name:"Apple",decimals:18,icon:null},
 {address:"0x2222222222222222222222222222222222222222",symbol:"NVDAx",name:"NVIDIA",decimals:18,icon:null},
 {address:"0x3333333333333333333333333333333333333333",symbol:"TSLAx",name:"Tesla",decimals:18,icon:null},
 {address:"0x4444444444444444444444444444444444444444",symbol:"AMZNx",name:"Amazon",decimals:18,icon:null}
];
const money=(value)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(Number(value)||0);

export default function IndexStudioPage(){
 const [assets,setAssets]=useState([]);
 const [registryStatus,setRegistryStatus]=useState("loading");
 const [indexes,setIndexes]=useState([]);
 const [name,setName]=useState("My Base Stock Index");
 const [selected,setSelected]=useState([]);
 const [manuallyAdjusted,setManuallyAdjusted]=useState(()=>new Set());
 const [assetSearch,setAssetSearch]=useState("");
 const [cashReserve,setCashReserve]=useState(0);
 const [maxConcentration,setLimitConcentration]=useState(40);
 const [driftThreshold,setDriftThreshold]=useState(5);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [activeId,setActiveId]=useState("");
 const [totalValue,setTotalValue]=useState("10000");
 const [currentWeights,setCurrentWeights]=useState({});
 const [otherCurrentAddress,setOtherCurrentAddress]=useState("");
 const [otherCurrentSearch,setOtherCurrentSearch]=useState("");
 const [walletAddress,setWalletAddress]=useState("");
 const [walletImporting,setWalletImporting]=useState(false);
 const [walletImportError,setWalletImportError]=useState("");
 const [walletImportNotice,setWalletImportNotice]=useState("");
 const [hasImportedCurrentPortfolio,setHasImportedCurrentPortfolio]=useState(false);
 const [importedWalletAddress,setImportedWalletAddress]=useState("");
 const [currentCashWeight,setCurrentCashWeight]=useState(null);
 const [simulated,setSimulated]=useState(false);
 const [historyOpen,setHistoryOpen]=useState("");
 const [marketSnapshot,setMarketSnapshot]=useState({status:"idle",pairs:[],fetchedAt:null,error:""});
 const [verificationSnapshot,setVerificationSnapshot]=useState({status:"idle",results:[],fetchedAt:null,error:""});
 const [backtestCsv,setBacktestCsv]=useState("");
 const [backtestSource,setBacktestSource]=useState("");
 const [backtestCadence,setBacktestCadence]=useState("monthly");
 const [backtestCapital,setBacktestCapital]=useState("10000");
 const [backtestFeeBps,setBacktestFeeBps]=useState("10");
 const [backtestSlippageBps,setBacktestSlippageBps]=useState("10");
 const [backtestBenchmarkAddress,setBacktestBenchmarkAddress]=useState("");
 const [backtestResult,setBacktestResult]=useState(null);
 const [backtestError,setBacktestError]=useState("");
 const [indexManifest,setIndexManifest]=useState(null);
 const [indexManifestError,setIndexManifestError]=useState("");

 useEffect(()=>{
  try{const saved=localStorage.getItem("ppc:connected-wallet-address")||"";if(/^0x[a-fA-F0-9]{40}$/.test(saved))setWalletAddress(saved);}catch{}
  const syncConnectedWallet=event=>{const address=String(event?.detail?.address||"");if(/^0x[a-fA-F0-9]{40}$/.test(address)){setWalletAddress(address);if(importedWalletAddress&&importedWalletAddress!==address.toLowerCase()){setWalletImportNotice("Connected wallet changed. Import the new wallet's holdings again before simulating.");setSimulated(false);}}};
  window.addEventListener("ppc:wallet-account-changed",syncConnectedWallet);
  return()=>window.removeEventListener("ppc:wallet-account-changed",syncConnectedWallet);
 },[importedWalletAddress]);

 useEffect(()=>{
  setIndexes(readSavedIndexes(localStorage,PROGRAMMABLE_INDEX_STORAGE_KEY));
  let active=true;
  fetch("/api/assets",{cache:"no-store"}).then(async response=>{if(!response.ok)throw new Error("Registry unavailable");const payload=await response.json();if(!payload.paginationComplete||!Array.isArray(payload.tokens)||!payload.tokens.length)throw new Error("Registry could not be fully verified");if(active){setAssets(payload.tokens.map(token=>({address:token.address||token.contract_address,symbol:token.symbol,name:token.name,icon:token.icon,decimals:token.decimals,keldrinIdentityState:token.keldrinIdentityState||"unknown",keldrinCoverageLevel:token.keldrinCoverageLevel||null,keldrinSupplyState:token.keldrinSupplyState||"unknown"})).filter(token=>/^0x[a-f0-9]{40}$/i.test(token.address||"")));setRegistryStatus("live");}}).catch(()=>{if(active){setAssets(DEMO_ASSETS);setRegistryStatus("demo");}});
  return()=>{active=false;};
 },[]);


 useEffect(()=>{
  const addresses=[...new Set(selected.map(item=>String(item.address||"").toLowerCase()).filter(address=>/^0x[a-f0-9]{40}$/.test(address)))];
  if(!addresses.length){setMarketSnapshot({status:"idle",pairs:[],fetchedAt:null,error:""});return;}
  const controller=new AbortController();
  setMarketSnapshot(current=>({...current,status:"loading",error:""}));
  fetch("/api/market?addresses="+encodeURIComponent(addresses.join(",")),{cache:"no-store",signal:controller.signal})
   .then(async response=>{const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error||"Market liquidity data is unavailable.");return payload;})
   .then(payload=>{if(!controller.signal.aborted)setMarketSnapshot({status:"ready",pairs:Array.isArray(payload.pairs)?payload.pairs:[],fetchedAt:payload.fetchedAt||null,error:""});})
   .catch(error=>{if(!controller.signal.aborted)setMarketSnapshot({status:"error",pairs:[],fetchedAt:null,error:error.message||"Market liquidity data is unavailable."});});

  return()=>controller.abort();
 },[selected.map(item=>item.address).join(",")]);

 useEffect(()=>{
  const addresses=[...new Set(selected.map(item=>String(item.address||"").toLowerCase()).filter(address=>/^0x[a-f0-9]{40}$/.test(address)))];
  if(registryStatus!=="live"||!addresses.length){setVerificationSnapshot({status:"idle",results:[],fetchedAt:null,error:""});return;}
  const controller=new AbortController();
  setVerificationSnapshot(current=>({...current,status:"loading",error:""}));
  fetch("/api/verification?addresses="+encodeURIComponent(addresses.join(",")),{cache:"no-store",signal:controller.signal})
   .then(async response=>{const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error||"Keldrin verification is unavailable.");return payload;})
   .then(payload=>{if(!controller.signal.aborted)setVerificationSnapshot({status:"ready",results:Array.isArray(payload.results)?payload.results:[],fetchedAt:payload.fetchedAt||null,error:""});})
   .catch(error=>{if(!controller.signal.aborted)setVerificationSnapshot({status:"error",results:[],fetchedAt:null,error:error.message||"Keldrin verification is unavailable."});});
  return()=>controller.abort();
 },[selected.map(item=>item.address).join(","),registryStatus]);

 const totalWeight=selected.reduce((sum,item)=>sum+Number(item.weight||0),0);
 const remaining=100-totalWeight;
 const currentIndex=indexes.find(item=>item.id===activeId)||null;
 const validation=useMemo(()=>{try{return validateProgrammableIndex({name,constituents:selected,cashReserve,maxConcentration,driftThreshold});}catch{return null;}},[name,selected,cashReserve,maxConcentration,driftThreshold]);
 useEffect(()=>{
  setBacktestResult(null);setBacktestError("");
 },[validation,backtestCsv,backtestSource,backtestCadence,backtestCapital,backtestFeeBps,backtestSlippageBps,backtestBenchmarkAddress]);
 useEffect(()=>{
  setIndexManifest(null);setIndexManifestError("");
 },[validation,activeId,walletAddress]);
 const riskAssessment=useMemo(()=>{try{return assessIndexRisk({constituents:selected,marketPairs:marketSnapshot.pairs,fetchedAt:marketSnapshot.fetchedAt});}catch{return null;}},[selected,marketSnapshot]);
 const selectedIds=new Set(selected.map(item=>item.address.toLowerCase()));
 const visibleAssets=filterBasketAssets(assets,assetSearch);
 const availableCurrentHoldings=assets.filter(asset=>!selectedIds.has(String(asset.address).toLowerCase())&&!Object.prototype.hasOwnProperty.call(currentWeights,asset.address.toLowerCase()));
 const filteredCurrentHoldings=availableCurrentHoldings.filter(asset=>{const query=otherCurrentSearch.trim().toLowerCase();return !query||[asset.name,asset.symbol,asset.address].some(value=>String(value||"").toLowerCase().includes(query));});

 const addAsset=(asset)=>{
  setError("");setNotice("");setSimulated(false);
  if(selectedIds.has(asset.address.toLowerCase()))return;
  setSelected(items=>rebalanceUntouchedWeights([...items,{...asset,weight:0,maxWeight:100}],manuallyAdjusted));
  if(hasImportedCurrentPortfolio){const key=asset.address.toLowerCase();setCurrentWeights(values=>({...values,[key]:values[key]??0}));}
 };
 const updateAsset=(address,field,value)=>{
  if(field==="weight"){
   const nextLocked=new Set(manuallyAdjusted);nextLocked.add(address.toLowerCase());setManuallyAdjusted(nextLocked);
   setSelected(items=>rebalanceUntouchedWeights(items.map(item=>item.address===address?{...item,weight:Math.min(Math.max(0,Number(value)||0),Math.max(0,100-items.filter(other=>other.address!==address&&nextLocked.has(String(other.address).toLowerCase())).reduce((sum,other)=>sum+Number(other.weight||0),0)))}:item),nextLocked));
  }else setSelected(items=>items.map(item=>item.address===address?{...item,[field]:value}:item));
  setSimulated(false);
 };
 const removeAsset=(address)=>{
  const nextLocked=new Set(manuallyAdjusted);nextLocked.delete(address.toLowerCase());setManuallyAdjusted(nextLocked);
  setSelected(items=>rebalanceUntouchedWeights(items.filter(item=>item.address!==address),nextLocked));
  setSimulated(false);
 };
 const equalWeight=()=>{
  if(!selected.length)return;
  setManuallyAdjusted(new Set());
  setSelected(items=>rebalanceUntouchedWeights(items,new Set()));
  setError("");setSimulated(false);
 };
 const saveIndex=()=>{
  try{const valid=validateProgrammableIndex({name,constituents:selected,cashReserve,maxConcentration,driftThreshold});const id=currentIndex?.id||(globalThis.crypto?.randomUUID?.()||("idx-"+Date.now()+"-"+Math.random().toString(36).slice(2,8)));const record=createVersionedIndex(indexes,valid,id);const next=upsertSavedIndex(indexes,record);writeSavedIndexes(localStorage,next,PROGRAMMABLE_INDEX_STORAGE_KEY);setIndexes(next);setActiveId(id);setNotice("Basket saved on this device. It is not a tradable token or blockchain product.");setError("");}
  catch(cause){setError(cause.message);}
 };
 const loadIndex=(item)=>{setActiveId(item.id);setName(item.name);const invested=100-Number(item.cashReserve||0);const oldWeights=item.constituents.reduce((sum,entry)=>sum+Number(entry.weight||0),0);const migrated=Math.abs(oldWeights+Number(item.cashReserve||0)-100)<0.01&&invested>0?item.constituents.map(entry=>({...entry,weight:entry.weight*100/invested})):item.constituents;setSelected(migrated);setManuallyAdjusted(new Set());setCashReserve(item.cashReserve);if(!hasImportedCurrentPortfolio)setCurrentCashWeight(item.cashReserve);setLimitConcentration(item.maxConcentration);setDriftThreshold(item.driftThreshold??5);setError("");setNotice("Saved basket loaded.");setSimulated(false);};
 const simulate=()=>{
  try{
   if(importedWalletAddress&&walletAddress.trim().toLowerCase()!==importedWalletAddress)throw new Error("The wallet address changed after import. Import current holdings again before simulating.");
   if(!validation)throw new Error("Fix the index allocation rules before simulating.");
   const current=buildCurrentWeights();
   const portfolioTargets=validation.constituents.map(item=>({...item,weight:item.weight*(100-cashReserve)/100}));
    const result=calculateRebalance({totalValue:Number(totalValue),targetWeights:portfolioTargets,currentWeights:current,targetCashReserve:cashReserve,driftThreshold});
   setSimulated(true);setNotice(result.trades.length||Math.abs(result.cashAdjustmentUsd)>0.01?("Simulation ready · "+result.trades.length+" proposed asset actions · "+(result.rebalanceRequired?"drift trigger reached":"within drift tolerance")+" · no transactions sent."):"Your current allocation already matches this index.");setError("");
  }catch(cause){setError(cause.message);setSimulated(false);}
 };
 const buildCurrentWeights=()=>{const selectedAddresses=new Set(selected.map(item=>item.address.toLowerCase()));return [...selected.map(item=>({address:item.address,weight:Number(currentWeights[item.address.toLowerCase()]??(hasImportedCurrentPortfolio?0:item.weight*(100-cashReserve)/100))})),...Object.entries(currentWeights).filter(([address,weight])=>!selectedAddresses.has(address.toLowerCase())&&Number(weight)>0).map(([address,weight])=>{const asset=assets.find(item=>item.address.toLowerCase()===address.toLowerCase());return {address,symbol:asset?.symbol,name:asset?.name,weight:Number(weight)};}),{address:"cash-reserve",weight:Number(currentCashWeight??(hasImportedCurrentPortfolio?0:cashReserve))}];};
 const rebalance=useMemo(()=>{if(!simulated||!validation)return null;try{const portfolioTargets=validation.constituents.map(item=>({...item,weight:item.weight*(100-cashReserve)/100}));return calculateRebalance({totalValue:Number(totalValue),targetWeights:portfolioTargets,currentWeights:buildCurrentWeights(),targetCashReserve:cashReserve,driftThreshold});}catch{return null;}},[simulated,validation,totalValue,currentWeights,selected,cashReserve,currentCashWeight,driftThreshold,hasImportedCurrentPortfolio]);
 const addOtherCurrentHolding=()=>{if(!otherCurrentAddress)return;const key=otherCurrentAddress.toLowerCase();setCurrentWeights(values=>({...values,[key]:values[key]??0}));setOtherCurrentAddress("");setSimulated(false);};
 const importWalletHoldings=async()=>{
  const wallet=walletAddress.trim();
  if(!/^0x[a-fA-F0-9]{40}$/.test(wallet)){setWalletImportError("Enter a valid 0x Base wallet address.");return;}
  setWalletImporting(true);setWalletImportError("");setWalletImportNotice("");
  try{
   const response=await fetch("/api/portfolio?address="+encodeURIComponent(wallet),{cache:"no-store"});
   const payload=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(payload.error||payload.message||"The wallet scan could not be completed.");
   if(payload.scanComplete!==true||payload.registryComplete!==true||!Array.isArray(payload.holdings)){
    const failures=Number(payload.scanStats?.failedReads??payload.failures?.length??0);
    throw new Error("The wallet scan is incomplete ("+failures+" checks failed). No current weights were imported.");
   }
   const holdings=payload.holdings;
   if(!holdings.length)throw new Error("No supported tokenized-stock holdings were found in this wallet.");
   if(holdings.some(item=>!/^0x[a-fA-F0-9]{40}$/i.test(String(item.address||item.tokenAddress||""))))throw new Error("The wallet scan returned a holding without a verified Base contract address. No current weights were imported.");
   const addresses=holdings.map(item=>String(item.address||item.tokenAddress).toLowerCase());
   const pairs=[];
   for(let offset=0;offset<addresses.length;offset+=30){
    try{const quoteResponse=await fetch("/api/market?addresses="+encodeURIComponent(addresses.slice(offset,offset+30).join(",")),{cache:"no-store"});if(quoteResponse.ok){const quotePayload=await quoteResponse.json().catch(()=>({}));if(Array.isArray(quotePayload.pairs))pairs.push(...quotePayload.pairs);}}catch{}
   }
   const allocation=buildWalletCurrentAllocation({holdings,marketPairs:pairs});
   const nextAssets=allocation.holdings.map(item=>({address:item.address,symbol:item.symbol,name:item.name,decimals:item.decimals,icon:item.icon}));
   setAssets(existing=>{const byAddress=new Map(existing.map(item=>[item.address.toLowerCase(),item]));nextAssets.forEach(item=>byAddress.set(item.address.toLowerCase(),{...byAddress.get(item.address.toLowerCase()),...item}));return [...byAddress.values()];});
   setCurrentWeights(allocation.weights);setCurrentCashWeight(0);setTotalValue(allocation.totalValue.toFixed(2));setHasImportedCurrentPortfolio(true);setImportedWalletAddress(wallet.toLowerCase());setRegistryStatus("live");setSimulated(false);
   const sources=[allocation.dexPricedCount?allocation.dexPricedCount+" recent DEX prices":null,allocation.referencePricedCount?allocation.referencePricedCount+" fresh issuer reference values":null].filter(Boolean).join(" and ");
   setWalletImportNotice("Imported "+allocation.holdings.length+" verified holdings · estimated value "+money(allocation.totalValue)+" · "+sources+". Read-only; no wallet signature requested.");
  }catch(cause){setWalletImportError(cause.message||"Wallet holdings could not be imported.");}
  finally{setWalletImporting(false);}
 };
 const setAllCurrentToYourSplit=()=>{const next={};selected.forEach(item=>next[item.address.toLowerCase()]=item.weight*(100-cashReserve)/100);setCurrentWeights(next);setCurrentCashWeight(cashReserve);setHasImportedCurrentPortfolio(true);setImportedWalletAddress("");setSimulated(false);};
 const prepareIndexManifest=async()=>{
  try{
   if(registryStatus!=="live")throw new Error("Onchain manifests require assets from the complete verified Base registry; demo fixtures are not eligible.");
   if(!activeId)throw new Error("Save this basket first so the onchain definition has a stable versioned ID.");
   if(!walletAddress)throw new Error("Connect the publisher wallet before preparing an onchain definition.");
   if(!validation)throw new Error("Fix the basket allocation before preparing its onchain definition.");
   const result=await buildIndexDefinitionManifest({definition:validation,publisher:walletAddress,indexId:activeId});
   setIndexManifest(result);setIndexManifestError("");
  }catch(cause){setIndexManifest(null);setIndexManifestError(cause.message||"Could not prepare the index definition.");}
 };
 const runBacktestFromCsv=()=>{
  try{
   if(registryStatus!=="live")throw new Error("Historical backtests require assets from the complete verified Base registry; demo fixtures are not supported.");
   if(!validation)throw new Error("Fix the basket allocation before running a backtest.");
   const rows=backtestCsv.trim().split(/\\r?\\n/).filter(Boolean);
   if(rows.length<3)throw new Error("Paste a header and at least two dated price observations.");
   const headers=rows.shift().split(",").map(value=>value.trim().toLowerCase());
   const dateIndex=headers.indexOf("date"),addressIndex=headers.indexOf("address"),closeIndex=headers.indexOf("close");
   if(dateIndex<0||addressIndex<0||closeIndex<0)throw new Error("CSV headers must be date,address,close.");
   const grouped=new Map();
   rows.forEach((line,index)=>{
    const cells=line.split(",").map(value=>value.trim());
    const date=cells[dateIndex],address=String(cells[addressIndex]||"").toLowerCase(),close=Number(cells[closeIndex]);
    if(!date||!/^0x[a-f0-9]{40}$/.test(address)||!Number.isFinite(close)||close<=0)throw new Error("Invalid CSV row "+(index+2)+": use a date, exact Base contract address and positive close price.");
    const observation=grouped.get(date)||{date,prices:{}};
    if(Object.prototype.hasOwnProperty.call(observation.prices,address))throw new Error("Duplicate asset price for "+date+".");
    observation.prices[address]=close;grouped.set(date,observation);
   });
   const result=runHistoricalBacktest({constituents:validation.constituents.map(item=>({...item,weight:item.weight*(100-cashReserve)/100})),cashReserve,observations:[...grouped.values()],source:backtestSource,initialCapital:Number(backtestCapital),rebalance:backtestCadence,driftThreshold,feeBps:Number(backtestFeeBps),slippageBps:Number(backtestSlippageBps),benchmarkAddress:backtestBenchmarkAddress.trim()||null});
   setBacktestResult(result);setBacktestError("");
  }catch(cause){setBacktestResult(null);setBacktestError(cause.message||"Backtest could not be calculated.");}
 };
 const duplicate=()=>{if(!currentIndex)return;setName(currentIndex.name+" copy");setActiveId("");setNotice("Editing a copy. Save to create a new index.");};
 const deleteIndex=(id)=>{try{const next=removeSavedIndex(indexes,id);writeSavedIndexes(localStorage,next,PROGRAMMABLE_INDEX_STORAGE_KEY);setIndexes(next);if(activeId===id){setActiveId("");setName("My Base Stock Index");setSelected([]);setManuallyAdjusted(new Set());setCashReserve(0);setDriftThreshold(5);}setNotice("Saved index removed from this device.");setError("");}catch(cause){setError(cause.message||"Could not remove the saved basket.");}};

 return <main className={styles.page}>
  <header className={styles.header}><div><div className={styles.kicker}>BUILD A STOCK-LINKED BASKET · BASE</div><h1>Index Studio</h1><p>Build a Base stock index, inspect concentration and liquidity risk, and preview possible portfolio changes.</p></div><div className={styles.status}><span className={registryStatus==="live"?styles.liveDot:styles.demoDot}/>{registryStatus==="loading"?"Checking asset registry":registryStatus==="live"?"Verified Base registry":"Illustrative demo assets"}</div></header>
  <section className={styles.riskLab}><div className={styles.sectionHead}><div><span>RISK & LIQUIDITY LAB</span><h2>Index risk and liquidity diagnostics</h2></div><b className={styles.riskSource}>{marketSnapshot.status==="loading"?"Refreshing":marketSnapshot.status==="ready"?"DEX snapshot":marketSnapshot.status==="error"?"Unavailable":"Waiting"}</b></div>
   <p className={styles.riskIntro}>Concentration is calculated from your target weights. Liquidity figures use the deepest observed Base DEX pool per asset; they are not executable quotes or guaranteed exit capacity.</p>
   <div className={styles.riskMetrics}>
    <div><small>Largest holding</small><b>{riskAssessment?riskAssessment.largestConstituentWeight.toFixed(1)+"%":"—"}</b></div>
    <div><small>Effective holdings</small><b>{riskAssessment?riskAssessment.effectiveConstituentCount.toFixed(2):"—"}</b></div>
    <div><small>Market coverage</small><b>{riskAssessment?riskAssessment.marketCoverageWeight.toFixed(1)+"%":"—"}</b></div>
    <div><small>Liquidity coverage</small><b>{riskAssessment?riskAssessment.liquidityCoverageWeight.toFixed(1)+"%":"—"}</b></div>
   </div>
   <div className={styles.riskRows}>{(riskAssessment?.assets||[]).map(item=><div className={styles.riskRow} key={item.address}><span><b>{item.symbol||item.address.slice(0,8)}</b><small>{item.weight.toFixed(1)}% target weight</small></span><strong>{item.liquidityUsd==null?"No pool data":money(item.liquidityUsd)+" pool liquidity"}</strong></div>)}</div>
   <div className={styles.riskFoot}>{marketSnapshot.status==="loading"?"Fetching current Base DEX pool observations…":marketSnapshot.status==="error"?"Liquidity provider unavailable. No liquidity estimate is shown.":marketSnapshot.status==="ready"?riskAssessment?.snapshotFresh?"Market snapshot is recent. Pool liquidity is a screening signal only; price impact and executable depth require a live route quote.":"Market observations are stale or undated. Treat liquidity coverage as unavailable until refreshed.":"Select constituents to request market observations."}{riskAssessment?.sectorCoverageWeight>0?" Sector classification is available for "+riskAssessment.sectorCoverageWeight.toFixed(1)+"% of the target weight.":" Sector exposure is not scored because verified sector metadata is not available for these assets."}</div>
  </section>
  {registryStatus==="demo"&&<div className={styles.demoNotice}><b>DEMO ASSETS · NOT LIVE REGISTRY DATA</b><span>The verified token registry could not be loaded. Sample assets are shown to demonstrate index construction; their contract addresses are fixtures and cannot be traded.</span></div>}
  {error&&<div className={styles.error} role="alert">{error}</div>}{notice&&<div className={styles.notice} role="status">{notice}</div>}
  <div className={styles.layout}>
   <section className={styles.builder}>
    <div className={styles.sectionHead}><div><span>01 / CONSTRUCT</span><h2>Build your basket</h2></div><span className={styles.badge}>BASE · CHAIN 8453</span></div>
    <label className={styles.fieldLabel}>Basket name<input value={name} maxLength={48} onChange={event=>{setName(event.target.value);setError("");}} placeholder="e.g. Base Stock Leaders"/></label>
    <p className={styles.fieldLabel}>A basket is a group of company-linked tokens. Its allocations always add up to 100% of the money committed to the basket. Money left aside stays outside it.</p><div className={styles.rules}><label>Money left aside (of portfolio) <div className={styles.inlineInput}><input type="number" min="0" max="100" step="0.5" value={cashReserve} onFocus={event=>event.target.select()} onChange={event=>{const raw=event.target.value;if(raw==="")return;const reserve=Math.max(0,Math.min(100,Number(raw)));setCashReserve(reserve);setSimulated(false);}}/><span>%</span></div></label><label>Maximum share of basket per company <div className={styles.inlineInput}><input type="number" min="1" max="100" value={maxConcentration} onFocus={event=>event.target.select()} onChange={event=>{if(event.target.value!=="")setLimitConcentration(Math.max(1,Math.min(100,Number(event.target.value))));}}/><span>%</span></div></label><label>Rebalance alert threshold <div className={styles.inlineInput}><input type="number" min="0.5" max="50" step="0.5" value={driftThreshold} onFocus={event=>event.target.select()} onChange={event=>{if(event.target.value!=="")setDriftThreshold(Math.max(0.5,Math.min(50,Number(event.target.value))));}}/><span>points</span></div><small>Alert if a holding moves at least this many percentage points above or below its target basket allocation.</small></label></div>
    <div className={styles.allocationSummary}><div><small>Added to basket</small><b>{totalWeight.toFixed(2)}%</b></div><div><small>Still to assign</small><b className={Math.abs(remaining)<.01?styles.good:remaining<0?styles.negative:styles.warn}>{remaining.toFixed(2)}%</b></div><button type="button" onClick={equalWeight} disabled={!selected.length}>Split evenly</button></div>
    <div className={styles.assetList}><div className={styles.listHead}><b>Choose companies</b><small>{selected.length} selected · {visibleAssets.length} shown</small></div><input className={styles.assetSearch} aria-label="Search companies by name or ticker" value={assetSearch} onChange={event=>setAssetSearch(event.target.value)} placeholder="Search company or ticker…"/>{visibleAssets.length?visibleAssets.map(asset=><div className={styles.assetRow} key={asset.address}><div className={styles.assetInfo}><AssetIdentity name={asset.name||asset.symbol} symbol={asset.symbol} logoUrl={asset.icon} size={34}/><div><b>{asset.name}</b><small>{asset.symbol} · {String(asset.address).slice(0,6)}…{String(asset.address).slice(-4)}</small><small className={asset.keldrinIdentityState==="verified"?styles.verificationPass:asset.keldrinIdentityState==="mismatch"?styles.verificationFail:styles.verificationUnknown}>{asset.keldrinIdentityState==="verified"?"Keldrin identity verified":asset.keldrinIdentityState==="mismatch"?"Keldrin identity mismatch":asset.keldrinIdentityState==="incomplete"?"Keldrin identity incomplete":"Keldrin identity unknown"}</small></div></div><button type="button" onClick={()=>addAsset(asset)} disabled={selectedIds.has(String(asset.address).toLowerCase())}>{selectedIds.has(String(asset.address).toLowerCase())?"Added":"Add +"}</button></div>):<p className={styles.empty}>No supported companies match that search.</p>}</div>
    {selected.length>0&&<><div className={styles.constituents}><div className={styles.listHead}><b>Your basket</b><small>Share of basket (100% total)</small></div>{selected.map(item=><div className={styles.constituent} key={item.address}><div><b>{item.symbol}</b><small>{item.name}</small></div><label><small>% of basket</small><input aria-label={item.symbol+" target weight"} type="number" min="0" max="100" step="0.5" value={item.weight} onFocus={event=>event.target.select()} onChange={event=>{if(event.target.value!=="")updateAsset(item.address,"weight",Number(event.target.value));}}/><span>%</span></label><label><small>Maximum % of basket</small><input aria-label={item.symbol+" maximum weight"} type="number" min="1" max="100" step="0.5" value={item.maxWeight} onFocus={event=>event.target.select()} onChange={event=>{if(event.target.value!=="")updateAsset(item.address,"maxWeight",Math.max(1,Math.min(100,Number(event.target.value))));}}/><span>%</span></label><button type="button" aria-label={"Remove "+item.symbol} onClick={()=>removeAsset(item.address)}>×</button></div>)}</div><div className={styles.verificationPanel}><div className={styles.verificationHead}><b>Independent asset verification</b><span>{verificationSnapshot.status==="loading"?"Checking with Keldrin":verificationSnapshot.status==="ready"?"Keldrin · "+verificationSnapshot.results.length+" checks requested":verificationSnapshot.status==="error"?"Unavailable":"Awaiting selected assets"}</span></div><p>Identity, issuance, NAV freshness, DEX price and depth, corporate actions, and multiplier. These checks are informational; unknown never means passed.</p>{verificationSnapshot.status==="loading"&&<small>Checking each selected contract against Keldrin’s verified records…</small>}{verificationSnapshot.status==="error"&&<small className={styles.verificationUnknown}>{verificationSnapshot.error} Existing Coinbase and DexScreener data remain separate.</small>}{verificationSnapshot.status==="ready"&&selected.map(item=>{const result=verificationSnapshot.results.find(entry=>entry.address===item.address.toLowerCase());const status=result?.status||"insufficient_information";const label=status==="all_checks_passed"?"Checks passed":status==="review_required"?"Review required":status==="verification_failed"?"Verification failed":"Insufficient information";return <div className={styles.verificationAsset} key={item.address}><div className={styles.verificationAssetHead}><b>{item.symbol}</b><strong className={status==="all_checks_passed"?styles.verificationPass:status==="verification_failed"?styles.verificationFail:status==="review_required"?styles.verificationReview:styles.verificationUnknown}>{label}</strong><small>{result?Object.entries(result.counts||{}).filter(([,count])=>count>0).map(([name,count])=>count+" "+name).join(" · "):"No result"}</small></div>{result?.error&&<small className={styles.verificationUnknown}>{result.error}</small>}{result?.checks?.length>0&&<details><summary>View {result.checks.length} evidence checks</summary><ul>{result.checks.map(check=><li key={check.id}><b>{check.id.replaceAll("_"," ")}</b> · {check.result} — {check.detail}</li>)}</ul></details>}</div>})}</div></>}
    <div className={styles.actions}><button type="button" className={styles.secondary} onClick={()=>{setSelected([]);setManuallyAdjusted(new Set());setError("");setNotice("");setActiveId("");}}>Clear</button><button type="button" className={styles.primary} onClick={saveIndex} disabled={!validation}>Save index ↗</button></div>
    <p className={styles.footnote}>Your saved baskets stay in this browser on this device. They are not public, tradable products or stored on the blockchain.</p>
   </section>
   <aside className={styles.side}>
    <section className={styles.preview}><div className={styles.sectionHead}><div><span>02 / ALLOCATION</span><h2>Your split mix</h2></div><b>100% basket</b></div>
     <div className={styles.bar}>{selected.map((item,index)=><i key={item.address} style={{width:Math.max(0,Number(item.weight)||0)+"%"}} title={item.symbol+" "+item.weight+"% of basket"}/>)}</div>
     {selected.map(item=><div className={styles.legend} key={item.address}><span>{item.symbol}</span><b>{Number(item.weight).toFixed(2)}%</b></div>)}<div className={styles.legend}><span>Portfolio left outside basket</span><b>{Number(cashReserve).toFixed(2)}%</b></div>
     <div className={styles.ruleStatus}>{validation?<><b>Your choices add up</b><span>Basket allocations add up to 100% of committed basket money, and no company is above your chosen limit.</span></>:<><b>Needs attention</b><span>Resolve the allocation total or concentration limits to save and simulate.</span></>}</div>
    </section>


    <section className={styles.simulator}><p className={styles.fieldLabel}>This preview compares what you have now with the split you chose. It only shows a possible adjustment. It will not buy or sell anything.</p><div className={styles.sectionHead}><div><span>04 / REBALANCE</span><h2>Preview possible changes</h2></div></div>
     <label className={styles.fieldLabel}>Total portfolio value (USD)<input inputMode="decimal" value={totalValue} onChange={event=>{setTotalValue(event.target.value);setSimulated(false);}}/></label>
     <div className={styles.walletImport}><div className={styles.walletImportTitle}><b>Import current holdings from a Base wallet</b><small>Read-only scan. Requires a complete verified scan and usable prices for every holding.</small></div><form className={styles.walletImportForm} onSubmit={event=>{event.preventDefault();importWalletHoldings();}}><input aria-label="Base wallet address to import" value={walletAddress} onChange={event=>{setWalletAddress(event.target.value);setWalletImportError("");if(importedWalletAddress&&event.target.value.trim().toLowerCase()!==importedWalletAddress){setWalletImportNotice("Wallet address changed. Import the new wallet's holdings again before simulating.");setSimulated(false);}}} placeholder="0x wallet address" autoComplete="off"/><button type="submit" disabled={walletImporting}>{walletImporting?"Importing…":"Import current split"}</button></form>{walletImportError&&<p className={styles.walletImportError} role="alert">{walletImportError}</p>}{walletImportNotice&&<p className={styles.walletImportNotice} role="status">{walletImportNotice}</p>}</div>
     <div className={styles.currentHead}><b>Your current split</b><button type="button" onClick={setAllCurrentToYourSplit}>Match my chosen split</button></div>
     {selected.map(item=><label className={styles.currentRow} key={item.address}><span>{item.symbol}</span><div><input type="number" min="0" max="100" step="0.5" value={currentWeights[item.address.toLowerCase()]??(hasImportedCurrentPortfolio?0:item.weight)} onChange={event=>{setCurrentWeights(values=>({...values,[item.address.toLowerCase()]:event.target.value}));setSimulated(false);}}/><small>%</small></div></label>)}<label className={styles.currentRow}><span>Money left aside</span><div><input type="number" min="0" max="100" step="0.5" value={currentCashWeight??(hasImportedCurrentPortfolio?0:cashReserve)} onChange={event=>{setCurrentCashWeight(event.target.value);setSimulated(false);}}/><small>%</small></div></label>
     <div className={styles.currentHead}><b>Other current holdings</b><small>Include assets you plan to remove from this basket.</small></div>
     {assets.filter(asset=>!selectedIds.has(String(asset.address).toLowerCase())&&Object.prototype.hasOwnProperty.call(currentWeights,asset.address.toLowerCase())).map(asset=><div className={styles.currentRow} key={asset.address}><span>{asset.symbol} · outside basket</span><div><input aria-label={asset.symbol+" current weight outside basket"} type="number" min="0" max="100" step="0.5" value={currentWeights[asset.address.toLowerCase()]} onChange={event=>{setCurrentWeights(values=>({...values,[asset.address.toLowerCase()]:event.target.value}));setSimulated(false);}}/><small>%</small><button type="button" aria-label={"Remove "+asset.symbol+" from current holdings"} onClick={()=>{setCurrentWeights(values=>{const next={...values};delete next[asset.address.toLowerCase()];return next;});setSimulated(false);}}>×</button></div></div>)}
     <div className={styles.holdingPicker}><input className={styles.holdingSearch} type="search" aria-label="Search holdings to include" value={otherCurrentSearch} onChange={event=>{setOtherCurrentSearch(event.target.value);setOtherCurrentAddress("");}} placeholder="Search holdings by company or ticker…"/><div className={styles.holdingPickerControls}><select aria-label="Choose another current holding" value={otherCurrentAddress} onChange={event=>setOtherCurrentAddress(event.target.value)}><option value="">Choose a holding to include…</option>{filteredCurrentHoldings.map(asset=><option key={asset.address} value={asset.address}>{asset.name||asset.symbol} ({asset.symbol})</option>)}</select><button type="button" onClick={addOtherCurrentHolding} disabled={!otherCurrentAddress}>Add holding</button></div><small>{filteredCurrentHoldings.length} available holdings</small></div>
     <button type="button" className={styles.primary+" "+styles.full} onClick={simulate} disabled={!validation||!selected.length}>Show me the difference</button>
     {rebalance&&<div className={styles.results}><div className={styles.resultMetric}><small>Total value that may change</small><b>{money(rebalance.grossTurnoverUsd)}</b><small>{rebalance.rebalanceRequired?"Your alert level has been reached":"Changes are below your alert level"} · largest difference {rebalance.maxDrift.toFixed(1)} percentage points / {rebalance.driftThreshold.toFixed(1)}pp</small></div>{rebalance.trades.map(trade=><div className={styles.tradeRow} key={trade.address}><span className={trade.side==="BUY"?styles.buy:styles.sell}>{trade.side}</span><b>{trade.symbol}</b><strong>{money(Math.abs(trade.amountUsd))}</strong></div>)}<div className={styles.tradeRow}><span className={rebalance.cashAdjustmentUsd>=0?styles.buy:styles.sell}>CASH</span><b>Reserve adjustment</b><strong>{money(Math.abs(rebalance.cashAdjustmentUsd))}</strong></div><p>This is only a calculation showing how your current basket differs from your chosen split. No trade was made, no live offer was requested, and your wallet was not asked to approve anything.</p></div>}
    </section>
    <section className={styles.saved}><div className={styles.sectionHead}><div><span>04 / LIBRARY</span><h2>Saved baskets</h2></div><b>{indexes.length}</b></div>
     {!indexes.length?<p className={styles.empty}>Your saved indexes will appear here.</p>:indexes.map(item=><div key={item.id}><div className={styles.savedRow}><button type="button" onClick={()=>loadIndex(item)}><b>{item.name}</b><small>{item.constituents.length} assets · v{item.version} · Updated {new Date(item.updatedAt).toLocaleDateString()}</small></button><button type="button" aria-label={"Delete "+item.name} onClick={()=>deleteIndex(item.id)}>×</button></div><div className={styles.versionMeta}><span>{item.versions?.length||1} saved version{(item.versions?.length||1)===1?"":"s"} · {String(item.definitionFingerprint||"").slice(0,18)}</span><button type="button" onClick={()=>setHistoryOpen(open=>open===item.id?"":item.id)}>{historyOpen===item.id?"Hide history":"Version history"}</button></div>{historyOpen===item.id&&<div className={styles.versionHistory}>{(item.versions||[]).map(version=><div className={styles.versionItem} key={version.version}><div><b>Version {version.version}</b><small>{new Date(version.createdAt).toLocaleString()}</small><code>{version.fingerprint}</code></div>{version.version===1?<p>Initial saved definition.</p>:<ul>{compareIndexVersions(item,version.version-1,version.version).map((change,index)=><li key={index}>{change.field==="constituent"?(change.change==="added"?"Added ":"Removed ")+(change.after?.symbol||change.before?.symbol||change.address):change.field==="constituent.weight"?(change.address.slice(0,8)+"… weight "+change.before+"% → "+change.after+"%"):change.field+": "+change.before+" → "+change.after}</li>)}</ul>}</div>)}</div>}</div>)}
     {currentIndex&&<div className={styles.savedActions}><button type="button" onClick={duplicate}>Duplicate</button><button type="button" onClick={()=>setActiveId("")}>New index</button></div>}
    </section>
   </aside>
  </div>
  <section style={{marginTop:22,padding:20,border:"1px solid var(--line)",borderRadius:16,background:"var(--surface)"}} aria-label="Historical backtesting">
   <div className={styles.sectionHead}><div><span>05 / HISTORICAL ANALYSIS</span><h2>Backtest this basket</h2></div><b className={styles.badge}>SOURCE-AWARE</b></div>
   <p className={styles.riskIntro}>A backtest replays your basket against past prices to estimate how it might have behaved. To run one, you need dated closing prices for every selected token, its exact Base contract address, and the source of the data. PPC does not invent prices or fill gaps.</p>
   <details style={{margin:"10px 0 16px",padding:12,border:"1px solid var(--line)",borderRadius:9}}><summary style={{cursor:"pointer",fontWeight:750,fontSize:11}}>What do I need to run a backtest?</summary><p style={{fontSize:10,lineHeight:1.6,color:"var(--muted)"}}>You do not need to do this for normal basket creation. A backtest is an optional historical simulation. It requires a CSV containing one row per token per date, with these exact columns: date, address, close. Each date must have a closing price for every token in the basket. Use the full Base contract address, not a stock ticker. You must also identify the dataset provider and retrieval method. The four strategies are Buy and hold (no rebalancing), monthly, quarterly, and drift threshold.</p><pre style={{whiteSpace:"pre-wrap",fontSize:10,padding:10,background:"var(--surface2)",borderRadius:6}}>date,address,close\n2025-01-01,0xFULL_BASE_TOKEN_ADDRESS,100.00\n2025-02-01,0xFULL_BASE_TOKEN_ADDRESS,105.00</pre></details><label className={styles.fieldLabel}>Historical data source / provenance<input value={backtestSource} onChange={event=>setBacktestSource(event.target.value)} placeholder="e.g. Provider name, dataset URL, retrieval date and methodology"/></label>
   <label className={styles.fieldLabel}>Paste CSV observations <textarea value={backtestCsv} onChange={event=>setBacktestCsv(event.target.value)} rows={6} placeholder={"date,address,close\n2025-01-01,0x…exact-contract-address…,100.00\n2025-01-01,0x…second-contract-address…,50.00\n2025-02-01,0x…exact-contract-address…,105.00"} style={{width:"100%",marginTop:7,padding:12,border:"1px solid var(--line)",borderRadius:10,background:"var(--surface2)",color:"var(--text)",font:"12px/1.6 ui-monospace,monospace",resize:"vertical"}}/></label>
   <label className={styles.fieldLabel}>Optional benchmark Base contract address<input value={backtestBenchmarkAddress} onChange={event=>setBacktestBenchmarkAddress(event.target.value)} placeholder="0x… (must be present in every CSV date)"/></label>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10,margin:"12px 0"}}>
    <label className={styles.fieldLabel}>Initial capital (USD)<input type="number" min="1" step="100" value={backtestCapital} onChange={event=>setBacktestCapital(event.target.value)}/></label>
    <label className={styles.fieldLabel}>Rebalancing<select value={backtestCadence} onChange={event=>setBacktestCadence(event.target.value)}><option value="never">Buy and hold</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="drift">Drift threshold</option></select></label>
    <label className={styles.fieldLabel}>Fees (bps)<input type="number" min="0" max="1000" value={backtestFeeBps} onChange={event=>setBacktestFeeBps(event.target.value)}/></label>
    <label className={styles.fieldLabel}>Slippage (bps)<input type="number" min="0" max="1000" value={backtestSlippageBps} onChange={event=>setBacktestSlippageBps(event.target.value)}/></label>
   </div>
   <button type="button" className={styles.primary} onClick={runBacktestFromCsv} disabled={!validation||!selected.length||registryStatus!=="live"}>Run historical backtest</button>
   {backtestError&&<p className={styles.error} role="alert">{backtestError}</p>}
   {backtestResult&&<div style={{marginTop:16,padding:14,border:"1px solid var(--line)",borderRadius:12}}>
    <div className={styles.riskMetrics}>
     <div><small>Ending value</small><b>{money(backtestResult.finalValue)}</b></div>
     <div><small>Total return</small><b>{(backtestResult.totalReturn*100).toFixed(2)}%</b></div>
     <div><small>Maximum drawdown</small><b>{(backtestResult.maxDrawdown*100).toFixed(2)}%</b></div>
     <div><small>Estimated costs</small><b>{money(backtestResult.estimatedCosts)}</b></div>
     <div><small>Annualized return</small><b>{(backtestResult.annualizedReturn*100).toFixed(2)}%</b></div>
     {backtestResult.benchmark&&<div><small>Benchmark return</small><b>{(backtestResult.benchmark.totalReturn*100).toFixed(2)}%</b></div>}
    </div>
    <p className={styles.riskFoot}>{backtestResult.coverage.usedObservations} of {backtestResult.coverage.requestedObservations} observations used · {backtestResult.coverage.startDate} to {backtestResult.coverage.endDate} · {backtestResult.coverage.skippedDates.length} incomplete dates excluded · gross turnover {money(backtestResult.grossTurnover)}.</p>
    <p className={styles.riskFoot}>Source: {backtestResult.provenance}. Assumptions: {backtestResult.assumptions.rebalance} rebalancing, {backtestResult.assumptions.feeBps} bps fees, {backtestResult.assumptions.slippageBps} bps slippage, {backtestResult.assumptions.driftThreshold}pp drift threshold, cash earns 0%. Methodology excludes dividends, corporate actions and taxes unless already reflected in supplied prices.</p>
   </div>}
  </section>
  <section style={{marginTop:22,padding:20,border:"1px solid var(--line)",borderRadius:16,background:"var(--surface)"}} aria-label="Onchain index definition">
   <div className={styles.sectionHead}><div><span>06 / BASE TESTNET FOUNDATION</span><h2>Prepare onchain index definition</h2></div><b className={styles.badge}>NOT DEPLOYED</b></div>
   <p className={styles.riskIntro}>Prepare a deterministic definition manifest for the Base Sepolia registry. This anchors basket identity only; it does not issue a share token, hold underlying assets, establish issuer eligibility, promise NAV or enable redemption.</p>
   <button type="button" className={styles.secondary} onClick={prepareIndexManifest} disabled={!validation||!activeId||!walletAddress||registryStatus!=="live"}>Prepare Base Sepolia manifest</button>
   {indexManifestError&&<p className={styles.error} role="alert">{indexManifestError}</p>}
   {indexManifest&&<div style={{marginTop:12,padding:12,border:"1px solid var(--line)",borderRadius:10}}>
    <p className={styles.riskFoot}>Prepared only · Registry chain 84532 · Asset identity chain 8453 · SHA-256 manifest hash</p>
    <code style={{display:"block",overflowWrap:"anywhere",fontSize:11}}>{indexManifest.manifestHash}</code>
    <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:220,overflow:"auto",fontSize:10,lineHeight:1.5,background:"var(--surface2)",padding:10,borderRadius:8}}>{indexManifest.serialized}</pre>
    <p className={styles.riskFoot}>No wallet transaction was requested. Publication, contract deployment, token issuance, custody and redemption remain disabled pending separate review and approval.</p>
   </div>}
  </section>
  <footer className={styles.footer}>PPC Build your basket · Programmable portfolio rules and user-reviewed decision support. No custody, autonomous execution or guaranteed returns.</footer>
 </main>;
}
