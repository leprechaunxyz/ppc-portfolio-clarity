"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AssetIdentity from "../components/AssetIdentity";
import { calculateRebalance, validateProgrammableIndex } from "../../lib/programmable-index.js";
import styles from "./indexes.module.css";

const DEMO_ASSETS = [
 {address:"0x1111111111111111111111111111111111111111",symbol:"AAPLx",name:"Apple",decimals:18,icon:null},
 {address:"0x2222222222222222222222222222222222222222",symbol:"NVDAx",name:"NVIDIA",decimals:18,icon:null},
 {address:"0x3333333333333333333333333333333333333333",symbol:"TSLAx",name:"Tesla",decimals:18,icon:null},
 {address:"0x4444444444444444444444444444444444444444",symbol:"AMZNx",name:"Amazon",decimals:18,icon:null}
];
const STORAGE_KEY="ppc:programmable-indexes:v1";
const money=(value)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(Number(value)||0);

export default function IndexStudioPage(){
 const [assets,setAssets]=useState([]);
 const [registryStatus,setRegistryStatus]=useState("loading");
 const [indexes,setIndexes]=useState([]);
 const [name,setName]=useState("My Base Stock Index");
 const [selected,setSelected]=useState([]);
 const [cashReserve,setCashReserve]=useState(0);
 const [maxConcentration,setMaxConcentration]=useState(40);
 const [driftThreshold,setDriftThreshold]=useState(5);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [activeId,setActiveId]=useState("");
 const [totalValue,setTotalValue]=useState("10000");
 const [currentWeights,setCurrentWeights]=useState({});
 const [currentCashWeight,setCurrentCashWeight]=useState(null);
 const [simulated,setSimulated]=useState(false);

 useEffect(()=>{
  try{const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||"[]");if(Array.isArray(saved))setIndexes(saved);}
  catch{setIndexes([]);}
  let active=true;
  fetch("/api/assets",{cache:"no-store"}).then(async response=>{if(!response.ok)throw new Error("Registry unavailable");const payload=await response.json();if(!payload.paginationComplete||!Array.isArray(payload.tokens)||!payload.tokens.length)throw new Error("Registry could not be fully verified");if(active){setAssets(payload.tokens.map(token=>({address:token.address||token.contract_address,symbol:token.symbol,name:token.name,icon:token.icon,decimals:token.decimals})).filter(token=>/^0x[a-f0-9]{40}$/i.test(token.address||"")));setRegistryStatus("live");}}).catch(()=>{if(active){setAssets(DEMO_ASSETS);setRegistryStatus("demo");}});
  return()=>{active=false;};
 },[]);

 const totalWeight=selected.reduce((sum,item)=>sum+Number(item.weight||0),0)+Number(cashReserve||0);
 const remaining=100-totalWeight;
 const currentIndex=indexes.find(item=>item.id===activeId)||null;
 const validation=useMemo(()=>{try{return validateProgrammableIndex({name,constituents:selected,cashReserve,maxConcentration,driftThreshold});}catch{return null;}},[name,selected,cashReserve,maxConcentration,driftThreshold]);
 const selectedIds=new Set(selected.map(item=>item.address.toLowerCase()));

 const addAsset=(asset)=>{
  setError("");setNotice("");setSimulated(false);
  if(selectedIds.has(asset.address.toLowerCase()))return;
  setSelected(items=>{const count=items.length+1;const weight=Number(((100-Number(cashReserve||0))/count).toFixed(2));return [...items.map(item=>({...item,weight})),{...asset,weight,maxWeight:100}];});
 };
 const updateAsset=(address,field,value)=>{setSelected(items=>items.map(item=>item.address===address?{...item,[field]:value}:item));setSimulated(false);};
 const removeAsset=(address)=>{setSelected(items=>items.filter(item=>item.address!==address));setSimulated(false);};
 const equalWeight=()=>{if(!selected.length)return;const weight=Number(((100-Number(cashReserve||0))/selected.length).toFixed(2));setSelected(items=>items.map(item=>({...item,weight})));setError("");setSimulated(false);};
 const saveIndex=()=>{
  try{const valid=validateProgrammableIndex({name,constituents:selected,cashReserve,maxConcentration,driftThreshold});const id=currentIndex?.id||(globalThis.crypto?.randomUUID?.()||("idx-"+Date.now()+"-"+Math.random().toString(36).slice(2,8)));const record={...valid,id,updatedAt:new Date().toISOString(),version:1};const next=[record,...indexes.filter(item=>item.id!==id)];localStorage.setItem(STORAGE_KEY,JSON.stringify(next));setIndexes(next);setActiveId(id);setNotice("Index saved on this device. It is not an onchain index token.");setError("");}
  catch(cause){setError(cause.message);}
 };
 const loadIndex=(item)=>{setActiveId(item.id);setName(item.name);setSelected(item.constituents);setCashReserve(item.cashReserve);setCurrentCashWeight(item.cashReserve);setMaxConcentration(item.maxConcentration);setDriftThreshold(item.driftThreshold??5);setError("");setNotice("Loaded saved index.");setSimulated(false);};
 const simulate=()=>{
  try{
   if(!validation)throw new Error("Fix the index allocation rules before simulating.");
   const current=selected.map(item=>({address:item.address,symbol:item.symbol,name:item.name,weight:Number(currentWeights[item.address]??item.weight)}));current.push({address:"cash-reserve",weight:Number(currentCashWeight??cashReserve)});
   const result=calculateRebalance({totalValue:Number(totalValue),targetWeights:validation.constituents,currentWeights:current,targetCashReserve:cashReserve,driftThreshold});
   setSimulated(true);setNotice(result.trades.length||Math.abs(result.cashAdjustmentUsd)>0.01?("Simulation ready · "+result.trades.length+" proposed asset actions · "+(result.rebalanceRequired?"drift trigger reached":"within drift tolerance")+" · no transactions sent."):"Your current allocation already matches this index.");setError("");
  }catch(cause){setError(cause.message);setSimulated(false);}
 };
 const rebalance=useMemo(()=>{if(!simulated||!validation)return null;try{return calculateRebalance({totalValue:Number(totalValue),targetWeights:validation.constituents,currentWeights:[...selected.map(item=>({address:item.address,weight:Number(currentWeights[item.address]??item.weight)})),{address:"cash-reserve",weight:Number(currentCashWeight??cashReserve)}],targetCashReserve:cashReserve,driftThreshold});}catch{return null;}},[simulated,validation,totalValue,currentWeights,selected,cashReserve,currentCashWeight,driftThreshold]);
 const setAllCurrentToTarget=()=>{const next={};selected.forEach(item=>next[item.address]=item.weight);setCurrentWeights(next);setCurrentCashWeight(cashReserve);setSimulated(false);};
 const duplicate=()=>{if(!currentIndex)return;setName(currentIndex.name+" copy");setActiveId("");setNotice("Editing a copy. Save to create a new index.");};
 const deleteIndex=(id)=>{const next=indexes.filter(item=>item.id!==id);localStorage.setItem(STORAGE_KEY,JSON.stringify(next));setIndexes(next);if(activeId===id){setActiveId("");setName("My Base Stock Index");setSelected([]);setCashReserve(0);setDriftThreshold(5);}setNotice("Saved index removed from this device.");};

 return <main className={styles.page}>
  <header className={styles.header}><div><div className={styles.kicker}>PROGRAMMABLE STOCK MARKETS · BASE</div><h1>Index Studio</h1><p>Build a custom basket of supported stock-linked tokens, define allocation rules and model portfolio rebalancing before taking any action.</p></div><div className={styles.status}><span className={registryStatus==="live"?styles.liveDot:styles.demoDot}/>{registryStatus==="loading"?"Checking asset registry":registryStatus==="live"?"Verified Base registry":"Illustrative demo assets"}</div></header>
  {registryStatus==="demo"&&<div className={styles.demoNotice}><b>DEMO ASSETS · NOT LIVE REGISTRY DATA</b><span>The verified token registry could not be loaded. Sample assets are shown to demonstrate index construction; their contract addresses are fixtures and cannot be traded.</span></div>}
  {error&&<div className={styles.error} role="alert">{error}</div>}{notice&&<div className={styles.notice} role="status">{notice}</div>}
  <div className={styles.layout}>
   <section className={styles.builder}>
    <div className={styles.sectionHead}><div><span>01 / CONSTRUCT</span><h2>Build your index</h2></div><span className={styles.badge}>BASE · CHAIN 8453</span></div>
    <label className={styles.fieldLabel}>Index name<input value={name} maxLength={48} onChange={event=>{setName(event.target.value);setError("");}} placeholder="e.g. Base AI Leaders"/></label>
    <div className={styles.rules}><label>Cash reserve <div className={styles.inlineInput}><input type="number" min="0" max="100" step="0.5" value={cashReserve} onChange={event=>setCashReserve(Number(event.target.value))}/><span>%</span></div></label><label>Max single asset <div className={styles.inlineInput}><input type="number" min="1" max="100" value={maxConcentration} onChange={event=>setMaxConcentration(Number(event.target.value))}/><span>%</span></div></label><label>Rebalance drift trigger <div className={styles.inlineInput}><input type="number" min="0.5" max="50" step="0.5" value={driftThreshold} onChange={event=>setDriftThreshold(Number(event.target.value))}/><span>pp</span></div></label></div>
    <div className={styles.allocationSummary}><div><small>Allocated</small><b>{totalWeight.toFixed(1)}%</b></div><div><small>Unallocated</small><b className={Math.abs(remaining)<.01?styles.good:styles.warn}>{remaining.toFixed(1)}%</b></div><button type="button" onClick={equalWeight} disabled={!selected.length}>Equal weight</button></div>
    <div className={styles.assetList}><div className={styles.listHead}><b>Choose constituents</b><small>{selected.length} selected</small></div>{assets.map(asset=><div className={styles.assetRow} key={asset.address}><div className={styles.assetInfo}><AssetIdentity name={asset.name||asset.symbol} symbol={asset.symbol} logoUrl={asset.icon} size={34}/><div><b>{asset.name}</b><small>{asset.symbol} · {String(asset.address).slice(0,6)}…{String(asset.address).slice(-4)}</small></div></div><button type="button" onClick={()=>addAsset(asset)} disabled={selectedIds.has(String(asset.address).toLowerCase())}>{selectedIds.has(String(asset.address).toLowerCase())?"Added":"Add +"}</button></div>)}</div>
    {selected.length>0&&<div className={styles.constituents}><div className={styles.listHead}><b>Index constituents</b><small>Target allocation</small></div>{selected.map(item=><div className={styles.constituent} key={item.address}><div><b>{item.symbol}</b><small>{item.name}</small></div><label><small>Target</small><input aria-label={item.symbol+" target weight"} type="number" min="0" max="100" step="0.5" value={item.weight} onChange={event=>updateAsset(item.address,"weight",Number(event.target.value))}/><span>%</span></label><label><small>Max</small><input aria-label={item.symbol+" maximum weight"} type="number" min="1" max="100" step="0.5" value={item.maxWeight} onChange={event=>updateAsset(item.address,"maxWeight",Number(event.target.value))}/><span>%</span></label><button type="button" aria-label={"Remove "+item.symbol} onClick={()=>removeAsset(item.address)}>×</button></div>)}</div>}
    <div className={styles.actions}><button type="button" className={styles.secondary} onClick={()=>{setSelected([]);setError("");setNotice("");setActiveId("");}}>Clear</button><button type="button" className={styles.primary} onClick={saveIndex} disabled={!validation}>Save index ↗</button></div>
    <p className={styles.footnote}>Saved indexes are stored locally in this browser. They are not published, tokenized or synchronized onchain.</p>
   </section>
   <aside className={styles.side}>
    <section className={styles.preview}><div className={styles.sectionHead}><div><span>02 / ALLOCATION</span><h2>Target mix</h2></div><b>{Math.max(0,100-Number(cashReserve||0)).toFixed(0)}%</b></div>
     <div className={styles.bar}>{selected.map((item,index)=><i key={item.address} style={{width:Math.max(0,Number(item.weight)||0)+"%"}} title={item.symbol+" "+item.weight+"%"}/>) }<i className={styles.cash} style={{width:Math.max(0,Number(cashReserve)||0)+"%"}} title={"Cash "+cashReserve+"%"}/></div>
     {selected.map(item=><div className={styles.legend} key={item.address}><span>{item.symbol}</span><b>{Number(item.weight).toFixed(1)}%</b></div>)}<div className={styles.legend}><span>Cash reserve</span><b>{Number(cashReserve).toFixed(1)}%</b></div>
     <div className={styles.ruleStatus}>{validation?<><b>Rules valid</b><span>Weights total 100% and concentration limits are respected.</span></>:<><b>Needs attention</b><span>Resolve the allocation total or concentration limits to save and simulate.</span></>}</div>
    </section>
    <section className={styles.simulator}><div className={styles.sectionHead}><div><span>03 / REBALANCE</span><h2>Simulate changes</h2></div></div>
     <label className={styles.fieldLabel}>Portfolio value (USD)<input inputMode="decimal" value={totalValue} onChange={event=>{setTotalValue(event.target.value);setSimulated(false);}}/></label>
     <div className={styles.currentHead}><b>Current weights</b><button type="button" onClick={setAllCurrentToTarget}>Match target</button></div>
     {selected.map(item=><label className={styles.currentRow} key={item.address}><span>{item.symbol}</span><div><input type="number" min="0" max="100" step="0.5" value={currentWeights[item.address]??item.weight} onChange={event=>{setCurrentWeights(values=>({...values,[item.address]:event.target.value}));setSimulated(false);}}/><small>%</small></div></label>)}<label className={styles.currentRow}><span>Cash reserve</span><div><input type="number" min="0" max="100" step="0.5" value={currentCashWeight??cashReserve} onChange={event=>{setCurrentCashWeight(event.target.value);setSimulated(false);}}/><small>%</small></div></label>
     <button type="button" className={styles.primary+" "+styles.full} onClick={simulate} disabled={!validation||!selected.length}>Calculate rebalance</button>
     {rebalance&&<div className={styles.results}><div className={styles.resultMetric}><small>Gross turnover</small><b>{money(rebalance.grossTurnoverUsd)}</b><small>{rebalance.rebalanceRequired?"Rebalance trigger reached":"Within drift tolerance"} · max drift {rebalance.maxDrift.toFixed(1)}pp / {rebalance.driftThreshold.toFixed(1)}pp</small></div>{rebalance.trades.map(trade=><div className={styles.tradeRow} key={trade.address}><span className={trade.side==="BUY"?styles.buy:styles.sell}>{trade.side}</span><b>{trade.symbol}</b><strong>{money(Math.abs(trade.amountUsd))}</strong></div>)}<div className={styles.tradeRow}><span className={rebalance.cashAdjustmentUsd>=0?styles.buy:styles.sell}>CASH</span><b>Reserve adjustment</b><strong>{money(Math.abs(rebalance.cashAdjustmentUsd))}</strong></div><p>Simulation only. These are target-value differences, not executable quotes. No order was placed and no wallet was asked to sign.</p></div>}
    </section>
    <section className={styles.saved}><div className={styles.sectionHead}><div><span>04 / LIBRARY</span><h2>Your indexes</h2></div><b>{indexes.length}</b></div>
     {!indexes.length?<p className={styles.empty}>Your saved indexes will appear here.</p>:indexes.map(item=><div className={styles.savedRow} key={item.id}><button type="button" onClick={()=>loadIndex(item)}><b>{item.name}</b><small>{item.constituents.length} assets · Updated {new Date(item.updatedAt).toLocaleDateString()}</small></button><button type="button" aria-label={"Delete "+item.name} onClick={()=>deleteIndex(item.id)}>×</button></div>)}
     {currentIndex&&<div className={styles.savedActions}><button type="button" onClick={duplicate}>Duplicate</button><button type="button" onClick={()=>setActiveId("")}>New index</button></div>}
    </section>
   </aside>
  </div>
  <footer className={styles.footer}>PPC Index Studio · Programmable portfolio rules and user-reviewed decision support. No custody, autonomous execution or guaranteed returns.</footer>
 </main>;
}
