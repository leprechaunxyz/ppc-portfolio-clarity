"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildPortfolioMonitoringPlan } from "../../lib/portfolio-monitoring.js";
import styles from "./portfolio.module.css";
import AssetIdentity from "../components/AssetIdentity";
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const DEMO_WALLET = "0x1111111111111111111111111111111111111111";
const DEMO_RESULT = {
  scanComplete: true,
  failures: [],
  scanStats: { failedReads: 0 },
  holdings: [
    { name: "Apple", symbol: "AAPLx", balance: 12.5, navPrice: 198.4, referenceValue: 2480 },
    { name: "NVIDIA", symbol: "NVDAx", balance: 8, navPrice: 142.75, referenceValue: 1142 },
    { name: "Tesla", symbol: "TSLAx", balance: 5.25, navPrice: 338.2, referenceValue: 1775.55 },
    { name: "Coinbase", symbol: "COINx", balance: 3, navPrice: 312.6, referenceValue: 937.8 }
  ]
};
function quantity(value, fallback) {
  const exact = typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) ? value : String(fallback ?? 0);
  const [whole, fraction = ""] = exact.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const visibleFraction = fraction.slice(0, 8).replace(/0+$/, "");
  return visibleFraction ? grouped + "." + visibleFraction : grouped;
}
function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n) : "—";
}
function holdingKey(item) {
  return String(item?.address || item?.tokenAddress || item?.symbol || item?.name || "").toLowerCase();
}
function logoForHolding(holding, assetIcons, registryAssets) {
  const address = String(holding?.address || holding?.tokenAddress || "").toLowerCase();
  const symbol = String(holding?.symbol || "").trim().toUpperCase();
  const direct = holding?.icon || assetIcons[address] || assetIcons[symbol];
  if (direct) return direct;
  // Demo fixtures use synthetic *x tickers (AAPLx, NVDAx, etc.).
  // Resolve those to the actual Coinbase Base registry symbol (AAPLc, NVDAc, etc.)
  // and use the registry-provided icon URL rather than guessing a CDN URL.
  const baseSymbol = symbol.endsWith("X") ? symbol.slice(0, -1) : symbol;
  if (!baseSymbol || baseSymbol === symbol) return "";
  const registryMatch = registryAssets.find(token =>
    String(token?.symbol || "").trim().toUpperCase() === baseSymbol + "C"
  );
  return registryMatch?.icon || registryMatch?.icon_url || "";
}
export default function PortfolioPage() {
  const [address,setAddress]=useState("");
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [holdingSearch,setHoldingSearch]=useState("");
  const [holdingSort,setHoldingSort]=useState({key:"name",direction:"asc"});
  const [inspectToken,setInspectToken]=useState(null);
  const [activeHoldingAddress,setActiveHoldingAddress]=useState("");
  const [demoMode,setDemoMode]=useState(true);
  const [marketQuotes,setMarketQuotes]=useState({});
  const [marketLoading,setMarketLoading]=useState(false);
  const [marketError,setMarketError]=useState("");
  const [assetIcons,setAssetIcons]=useState({});
  const [registryAssets,setRegistryAssets]=useState([]);
  const [registryComplete,setRegistryComplete]=useState(false);
  const [monitoringEnrollment,setMonitoringEnrollment]=useState(null);
  const [monitoringRetry,setMonitoringRetry]=useState(0);
  const monitoringAttemptRef=useRef("");
  useEffect(()=>{
    let active=true;
    fetch("/api/assets",{cache:"no-store"})
      .then(response=>response.ok?response.json():Promise.reject(new Error("Asset logos unavailable")))
      .then(payload=>{
        if(!active)return;
        const next={};
        const tokens=Array.isArray(payload.tokens)?payload.tokens:Array.isArray(payload.assets)?payload.assets:[];
        setRegistryComplete(payload.paginationComplete===true);
        setRegistryAssets(payload.paginationComplete===true?tokens:[]);
        for(const token of tokens){
          const icon=token?.icon||token?.icon_url;
          if(!icon)continue;
          if(token?.address)next[String(token.address).toLowerCase()]=icon;
          if(token?.symbol)next[String(token.symbol).toUpperCase()]=icon;
        }
        setAssetIcons(next);
      }).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  async function runScan(wallet) {
    setError(""); setData(null);
    try { localStorage.removeItem("ppc:agent-portfolio-context"); window.dispatchEvent(new Event("ppc:portfolio-context-updated")); } catch {}
    if(demoMode){
      setAddress(wallet || DEMO_WALLET);
      setData(DEMO_RESULT);
      return;
    }
    if(!ADDRESS.test(wallet)){setError("Enter a valid 0x wallet address (42 characters).");return;}
    setLoading(true);
    try {
      const response=await fetch("/api/portfolio?address="+encodeURIComponent(wallet),{cache:"no-store"});
      const payload=await response.json();
      if(!response.ok) throw new Error(payload.error || payload.message || "Portfolio scan failed.");
      setData(payload);
      if(payload.scanComplete===true && payload.registryComplete===true && Array.isArray(payload.holdings)) {
        const positions=[...new Map(payload.holdings.filter(item=>/^[A-Z0-9.]{1,12}$/i.test(String(item.symbol||"").trim())&&/^0x[0-9a-f]{40}$/i.test(String(item.address||item.tokenAddress||""))).map(item=>{const contractAddress=String(item.address||item.tokenAddress||"").toLowerCase();return [contractAddress,{symbol:String(item.symbol).trim().toUpperCase(),name:String(item.name||item.symbol).trim().slice(0,100),contractAddress,chainId:8453}];})).values()].slice(0,20);
        try { localStorage.setItem("ppc:agent-portfolio-context",JSON.stringify({chainId:8453,scanComplete:true,registryComplete:true,fetchedAt:payload.fetchedAt||new Date().toISOString(),positions})); window.dispatchEvent(new Event("ppc:portfolio-context-updated")); } catch {}
      }
    } catch(cause){setError(cause.message || "Could not read this wallet.");}
    finally{setLoading(false);}
  }
  async function scan(event) {
    event.preventDefault();
    await runScan(address.trim());
  }
  useEffect(() => {
    const syncDemoMode = () => {
      let enabled = true;
      try { enabled = localStorage.getItem("ppc:demo-mode") !== "off"; } catch {}
      setDemoMode(enabled);
      if (enabled) {
        try { localStorage.removeItem("ppc:agent-portfolio-context"); window.dispatchEvent(new Event("ppc:portfolio-context-updated")); } catch {}
        setAddress(DEMO_WALLET);
        setData(DEMO_RESULT);
        setError("");
      } else {
        setData(null);
        setAddress("");
      }
    };
    syncDemoMode();
    window.addEventListener("ppc:demo-mode-changed", syncDemoMode);
    const refreshAfterTrade = event => {
      const wallet = String(event?.detail?.walletAddress || "").toLowerCase();
      let demoEnabled = true; try { demoEnabled = localStorage.getItem("ppc:demo-mode") !== "off"; } catch {}
      if (!demoEnabled && ADDRESS.test(wallet)) {
        setAddress(wallet);
        runScan(wallet);
      }
    };
    window.addEventListener("ppc:portfolio-refresh", refreshAfterTrade);
    const params = new URLSearchParams(window.location.search);
    const tokenAddress = params.get("tokenAddress") || "";
    const symbol = params.get("symbol") || "";
    if (/^0x[a-fA-F0-9]{40}$/.test(tokenAddress)) setInspectToken({address:tokenAddress.toLowerCase(),symbol});
    const wallet = params.get("address") || "";
    let demoEnabled = true; try { demoEnabled = localStorage.getItem("ppc:demo-mode") !== "off"; } catch {}
    if (ADDRESS.test(wallet) && !demoEnabled) { setAddress(wallet); runScan(wallet); }
    return () => {
      window.removeEventListener("ppc:demo-mode-changed", syncDemoMode);
      window.removeEventListener("ppc:portfolio-refresh", refreshAfterTrade);
    };
  }, []);
  const holdings=Array.isArray(data?.holdings)?data.holdings:[];
  useEffect(()=>{
    if(!data||demoMode)return;
    const wallet=String(address||"").trim().toLowerCase();
    const fingerprint=wallet+"|registry:"+registryAssets.map(item=>String(item.address||item.contract_address||"").toLowerCase()+":"+String(item.symbol||"").toUpperCase()).sort().join(",")+"|"+holdings.map(item=>String(item.address||item.tokenAddress||"").toLowerCase()+":"+String(item.symbol||"").toUpperCase()).sort().join(",");
    if(monitoringAttemptRef.current===fingerprint+"|"+monitoringRetry)return;
    monitoringAttemptRef.current=fingerprint+"|"+monitoringRetry;
    let active=true;
    if(data.scanComplete!==true){
      setMonitoringEnrollment({status:"blocked",message:"Automatic checks were not turned on because the wallet check is incomplete. Finish the scan first."});
      return ()=>{active=false;};
    }
    if(!holdings.length){
      setMonitoringEnrollment({status:"empty",message:"No supported holdings were found to turn on automatic checks."});
      return ()=>{active=false;};
    }
    setMonitoringEnrollment({status:"checking",message:"Checking that the wallet connected to Cloud Sync is the same one being scanned…"});
    (async()=>{
      try{
        const sessionResponse=await fetch("/api/reviews?action=session",{credentials:"include",cache:"no-store"});
        const session=await sessionResponse.json().catch(()=>({}));
        if(!sessionResponse.ok)throw new Error(session.error||"Cloud Sync session is unavailable.");
        const plan=buildPortfolioMonitoringPlan({walletAddress:wallet,session,holdings,registryAssets,registryComplete,scanComplete:data.scanComplete,demoMode:false});
        if(!plan.eligible){
          const messages={
            "cloud-sync-not-authenticated":"Connect this wallet to Cloud Sync to turn on automatic checks for its holdings.",
            "wallet-session-mismatch":"The wallet address being checked does not match the wallet connected to Cloud Sync. No automatic checks were turned on.",
            "no-verified-registry-holdings":"PPC could not match a holding to one exact verified token address. No automatic checks were turned on.",
            "registry-incomplete":"PPC could not confirm the supported-token list is complete. No automatic checks were turned on."
          };
          if(active)setMonitoringEnrollment({status:"waiting",message:messages[plan.reason]||"These holdings cannot be added to automatic checks."});
          return;
        }
        const results=await Promise.allSettled(plan.assets.map(async asset=>{
          const response=await fetch("/api/reviews?action=alerts",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol:asset.symbol,tokenAddress:asset.address,enabled:true,minPriority:"all"})});
          const payload=await response.json().catch(()=>({}));
          if(!response.ok)throw new Error(payload.error||"Could not enroll "+asset.symbol);
          return asset.symbol;
        }));
        const enrolled=results.filter(item=>item.status==="fulfilled").map(item=>item.value);
        const failed=results.filter(item=>item.status==="rejected").length;
        if(active)setMonitoringEnrollment({
          status:failed?"partial":"success",
          enrolled:enrolled.length,
          total:plan.symbols.length,
          message:failed
            ? enrolled.length+" of "+plan.symbols.length+" portfolio assets enrolled. "+failed+" subscription(s) failed; retry after Cloud Sync is healthy."
            : enrolled.length+" portfolio holding(s) are now included in automatic checks for this wallet."
        });
      }catch(error){
        if(active)setMonitoringEnrollment({status:"unavailable",message:error?.message||"Cloud Sync could not turn on automatic checks for these holdings."});
      }
    })();
    return ()=>{active=false;};
  },[data,demoMode,address,holdings,registryAssets,registryComplete,monitoringRetry]);
  useEffect(() => {
    let active = true;
    let firstLoad = true;
    if (!data || demoMode) {
      setMarketQuotes({});
      setMarketError("");
      setMarketLoading(false);
      return () => { active = false; };
    }
    const addresses = [...new Set(holdings.map(item => String(item.address || item.tokenAddress || "").toLowerCase()).filter(value => ADDRESS.test(value)))];
    if (!addresses.length) {
      setMarketQuotes({});
      setMarketLoading(false);
      return () => { active = false; };
    }
    const batches = [];
    for (let index = 0; index < addresses.length; index += 30) batches.push(addresses.slice(index, index + 30));
    const loadQuotes = async () => {
      if (firstLoad) setMarketLoading(true);
      setMarketError("");
      try {
        const groups = await Promise.all(batches.map(async batch => {
          const response = await fetch("/api/market?addresses=" + encodeURIComponent(batch.join(",")), { cache: "no-store" });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || "Recent prices are unavailable.");
          return Array.isArray(payload.pairs) ? payload.pairs : [];
        }));
        if (!active) return;
        const next = {};
        for (const pair of groups.flat()) {
          const key = String(pair.address || "").toLowerCase();
          if (!key) continue;
          if (!next[key] || Number(pair.liquidityUsd || 0) > Number(next[key].liquidityUsd || 0)) next[key] = pair;
        }
        setMarketQuotes(next);
      } catch (cause) {
        if (active) setMarketError(cause.message || "Recent prices could not be loaded.");
      } finally {
        if (active && firstLoad) setMarketLoading(false);
        firstLoad = false;
      }
    };
    loadQuotes();
    const timer = window.setInterval(loadQuotes, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [data, demoMode]);

  const displayedHoldings = useMemo(() => {
    const term = holdingSearch.trim().toLowerCase();
    const filtered = holdings.filter(h => !term || [h.name,h.symbol,h.address,h.tokenAddress].some(v => String(v || "").toLowerCase().includes(term)));
    const getValue = (h,key) => {
      const quote = marketQuotes[String(h.address || h.tokenAddress || "").toLowerCase()];
      if (key === "name") return h.name || h.symbol || "";
      if (key === "balance") return Number(h.balance ?? 0);
      if (key === "shares") return Number(h.shares ?? h.balance ?? 0);
      if (key === "priceUsd") return Number(quote?.priceUsd);
      if (key === "priceChange24h") return Number(quote?.priceChange24h);
      if (key === "marketValue") { const price = Number(quote?.priceUsd); return price > 0 ? Number(h.balance || 0) * price : null; }
      if (key === "navPrice") return h.navPrice;
      return "";
    };
    const numeric = new Set(["balance","shares","priceUsd","priceChange24h","marketValue","navPrice"]);
    return [...filtered].sort((a,b) => {
      const av = getValue(a,holdingSort.key), bv = getValue(b,holdingSort.key);
      const am = av == null || av === "" || (numeric.has(holdingSort.key) && !Number.isFinite(Number(av)));
      const bm = bv == null || bv === "" || (numeric.has(holdingSort.key) && !Number.isFinite(Number(bv)));
      if (am !== bm) return am ? 1 : -1;
      if (am) return String(a.name || a.symbol || "").localeCompare(String(b.name || b.symbol || ""));
      const cmp = numeric.has(holdingSort.key) ? Number(av)-Number(bv) : String(av).localeCompare(String(bv),undefined,{sensitivity:"base"});
      return cmp * (holdingSort.direction === "asc" ? 1 : -1);
    });
  },[holdings,marketQuotes,holdingSearch,holdingSort]);
  useEffect(() => {
    if (!displayedHoldings.some(item => holdingKey(item) === activeHoldingAddress)) {
      setActiveHoldingAddress(holdingKey(displayedHoldings[0]));
    }
  }, [displayedHoldings, activeHoldingAddress]);
  const pricedTotal=holdings.reduce((sum,h)=>sum+(Number.isFinite(Number(h.referenceValue))?Number(h.referenceValue):0),0);
  const hasPricedHolding=holdings.some(h=>h.referenceValue!==null&&h.referenceValue!==undefined);
  const navPricedHoldings=holdings.filter(h=>h.referenceValue!==null&&h.referenceValue!==undefined);
  const marketPricedHoldings=holdings.filter(h=>Number(marketQuotes[String(h.address||h.tokenAddress||"").toLowerCase()]?.priceUsd)>0);
  const marketValueTotal=marketPricedHoldings.reduce((sum,h)=>sum+(Number(h.balance||0)*Number(marketQuotes[String(h.address||h.tokenAddress||"").toLowerCase()]?.priceUsd)),0);
  const marketCoverage=holdings.length?marketPricedHoldings.length+"/"+holdings.length+" holdings with pool prices":"No holdings";
  const portfolioValueLabel=marketPricedHoldings.length===holdings.length&&holdings.length?money(marketValueTotal):marketPricedHoldings.length?"Partial · "+money(marketValueTotal):navPricedHoldings.length?(navPricedHoldings.length===holdings.length?"Company reference value · ":"Partial company reference value · ")+money(pricedTotal):"Unavailable";
  const portfolioValueNote=marketLoading?"Updating recent trading-pool prices…":marketPricedHoldings.length===holdings.length&&holdings.length?"Recent trading-pool prices · all holdings":marketPricedHoldings.length?"Partial trading-pool prices · "+marketCoverage:navPricedHoldings.length===holdings.length&&holdings.length?"Company reference price only":navPricedHoldings.length?"Partial company reference price":"No trading-pool prices found";
  const activeHolding=displayedHoldings.find(item=>holdingKey(item)===activeHoldingAddress)||displayedHoldings[0]||null;
  const activeHoldingAddressValue=String(activeHolding?.address||activeHolding?.tokenAddress||"");
  const activeHoldingQuote=activeHolding?marketQuotes[activeHoldingAddressValue.toLowerCase()]:null;
  const activeHoldingPrice=Number(activeHoldingQuote?.priceUsd);
  const activeHoldingValue=activeHoldingPrice>0?Number(activeHolding?.balance||0)*activeHoldingPrice:null;
  const activeHoldingChange=activeHoldingQuote?.priceChange24h==null?NaN:Number(activeHoldingQuote.priceChange24h);
  const allocationRows=holdings.map(h=>{const quote=marketQuotes[String(h.address||h.tokenAddress||"").toLowerCase()];const live=Number(quote?.priceUsd);const value=live>0?Number(h.balance||0)*live:Number(h.referenceValue||0);return {...h,chartValue:Number.isFinite(value)&&value>0?value:0,chartSource:live>0?"Trading pool":"Company-reported price"};}).filter(h=>h.chartValue>0).sort((a,b)=>b.chartValue-a.chartValue);
  const allocationTotal=allocationRows.reduce((sum,h)=>sum+h.chartValue,0);
  const scanLabel=data ? (data.scanComplete ? "Complete wallet check" : "Incomplete wallet check — review warnings") : "Wallet snapshot";
  const inspectedHolding=inspectToken&&holdings.find(h=>String(h.address||h.tokenAddress||"").toLowerCase()===inspectToken.address);
  const inspectMessage=inspectToken&&!data?"Inspecting "+(inspectToken.symbol||"this saved token")+". Enter the Base wallet address you want to check, then run the scan.":inspectToken&&data?(inspectedHolding?"This wallet contains "+(inspectToken.symbol||"the selected token")+".":(!data.scanComplete||data.failures?.length>0)?"We could not finish checking this wallet, so we cannot confirm whether it holds "+(inspectToken.symbol||"the selected token")+". Review the scan warnings before drawing a conclusion.":"We did not find this token in the supported holdings for this wallet. It may be in another wallet or may not be on the supported list."):"";
  return <>

    <section className={styles.heading}><div className={styles.kicker}>YOUR STOCK TOKENS</div><h1>Portfolio</h1><p>See which supported stock-linked tokens are in a Base wallet. Research a company or prepare a trade from a holding. Checking a wallet only reads public blockchain records; any trade still needs your approval.</p></section>
    {monitoringEnrollment&&<div role="status" style={{border:"1px solid "+(monitoringEnrollment.status==="success"?"var(--line2)":monitoringEnrollment.status==="unavailable"||monitoringEnrollment.status==="partial"?"var(--line2)":"var(--line)"),background:monitoringEnrollment.status==="success"?"color-mix(in srgb,var(--positive) 10%,var(--surface))":monitoringEnrollment.status==="unavailable"||monitoringEnrollment.status==="partial"?"color-mix(in srgb,var(--amber) 10%,var(--surface))":"var(--surface2)",color:"var(--text)",borderRadius:9,padding:"10px 12px",margin:"0 0 14px",fontSize:11,lineHeight:1.55}}>
      <b>Automatic checks · Portfolio setup</b>
      <div>{monitoringEnrollment.message}</div>
      {(monitoringEnrollment.status==="unavailable"||monitoringEnrollment.status==="partial")&&<button type="button" onClick={()=>setMonitoringRetry(value=>value+1)} style={{marginTop:7,border:"1px solid var(--line2)",borderRadius:6,padding:"6px 9px",background:"var(--surface)",color:"var(--text)",fontSize:10,fontWeight:700}}>Retry enrollment</button>}
    </div>}
    {demoMode && <div role="status" style={{border:"1px solid var(--line2)",background:"color-mix(in srgb,var(--brand) 10%,var(--surface))",color:"var(--brand)",borderRadius:10,padding:"12px 14px",margin:"0 0 16px",fontSize:12,lineHeight:1.55}}><b>DEMO MODE · SIMULATED DATA</b><br/>These sample holdings and values are fictional examples for interface testing. No wallet is connected, no funds are used and no blockchain transaction is performed.</div>}
    {inspectMessage&&<p className={styles.notice||styles.empty} role="status">{inspectMessage}</p>}
    <form className={styles.form} onSubmit={scan}><label htmlFor="wallet-address">{demoMode?"Demo wallet address":"Public wallet address to scan (optional)"}</label><div><input id="wallet-address" value={address} onChange={e=>setAddress(e.target.value)} placeholder="0x…" spellCheck="false" autoComplete="off" readOnly={demoMode}/><button disabled={loading}>{loading?"Scanning…":demoMode?"Reload sample →":"Scan wallet →"}</button></div><small>{demoMode?"A placeholder address is shown for demonstration only. Switch Demo Mode off in the top bar to scan a real public address.":"Paste a public wallet address. No private key or signature required."}</small></form>
    {error&&<p className={styles.error} role="alert">{error}</p>}
    {data&&<section className={styles.panel}><div className={styles.panelHead}><h2>Scan results</h2><span>{demoMode?"SIMULATED SAMPLE":scanLabel}</span></div>
      <div className={styles.summary}><div><small>Supported holdings</small><b>{holdings.length}</b></div><div><small>Wallet</small><b className={styles.address}>{address.slice(0,8)}…{address.slice(-6)}</b></div><div><small>Portfolio value</small><b>{portfolioValueLabel}</b><span className={styles.metricNote}>{portfolioValueNote}</span></div></div>
      
      {holdings.length? <><div className={styles.tableTools}><label className={styles.searchBox}><span aria-hidden="true">⌕</span><input type="search" value={holdingSearch} onChange={e=>setHoldingSearch(e.target.value)} placeholder="Search holdings…" aria-label="Search portfolio holdings"/></label><span className={styles.resultCount}>{displayedHoldings.length} of {holdings.length} holdings</span></div>
      {activeHolding?<section className={styles.assetDetail} aria-label="Selected portfolio asset">
        <div className={styles.assetDetailHeader}>
          <div className={styles.assetDetailIdentity}><AssetIdentity name={activeHolding.name||activeHolding.symbol||"Unknown asset"} symbol={activeHolding.symbol||"—"} logoUrl={logoForHolding(activeHolding,assetIcons,registryAssets)} size={48}/><div><h3>{activeHolding.name||activeHolding.symbol||"Unknown asset"}</h3><small>{activeHolding.symbol||"—"}</small></div></div>
          <div className={styles.assetDetailValue}><small>Estimated holding value</small><b>{activeHoldingValue!==null?money(activeHoldingValue):activeHolding.referenceValue!==null&&activeHolding.referenceValue!==undefined?money(activeHolding.referenceValue):"Unavailable"}</b><span>{activeHoldingValue!==null?"Recent trading-pool price":activeHolding.referenceValue!==null&&activeHolding.referenceValue!==undefined?"Company reference value":"No usable valuation"}</span></div>
        </div>
        <div className={styles.assetTabs} role="tablist" aria-label="Portfolio assets">
          {displayedHoldings.map(item=>{const key=holdingKey(item);const active=key===String(activeHoldingAddress||holdingKey(activeHolding));return <button type="button" role="tab" aria-selected={active} key={key||item.symbol} className={active?styles.assetTabActive:styles.assetTab} onClick={()=>setActiveHoldingAddress(key)}><AssetIdentity name={item.name||item.symbol||"Unknown asset"} symbol={item.symbol||"—"} logoUrl={logoForHolding(item,assetIcons,registryAssets)} size={25}/><span>{item.name||item.symbol||"Unknown asset"}</span></button>;})}
        </div>
        <div className={styles.assetMetrics}>
          <div><small>Tokens held</small><b>{quantity(activeHolding.balanceExact,activeHolding.balance)}</b></div>
          <div><small>Shares represented</small><b>{activeHolding.sharesExact!=null||activeHolding.shares!=null?quantity(activeHolding.sharesExact,activeHolding.shares):"Unavailable"}</b></div>
          <div><small>Recent token price</small><b>{activeHoldingPrice>0?money(activeHoldingPrice):"Unavailable"}</b></div>
          <div><small>24h change</small><b className={Number.isFinite(activeHoldingChange)?activeHoldingChange>0?styles.positive:activeHoldingChange<0?styles.negative:"":""}>{Number.isFinite(activeHoldingChange)?(activeHoldingChange>0?"+":"")+activeHoldingChange.toFixed(2)+"%":"Unavailable"}</b></div>
          <div><small>7D change</small><b>{activeHoldingQuote?.priceChange7d!=null&&Number.isFinite(Number(activeHoldingQuote.priceChange7d))?((Number(activeHoldingQuote.priceChange7d)>0?"+":"")+Number(activeHoldingQuote.priceChange7d).toFixed(2)+"%"):"Unavailable"}</b></div>
          <div><small>Company reference price</small><b>{activeHolding.navPrice!==null&&activeHolding.navPrice!==undefined?money(activeHolding.navPrice):"Unavailable"}</b></div>
          <div><small>Reference holding value</small><b>{activeHolding.referenceValue!==null&&activeHolding.referenceValue!==undefined?money(activeHolding.referenceValue):"Unavailable"}</b></div>
          <div><small>Market data</small><b>{activeHoldingPrice>0?"Trading pool observed":marketLoading?"Updating":"No pool observation"}</b></div>
        </div>
        <div className={styles.assetDetailActions}><a href={"/intelligence?tab=research&q="+encodeURIComponent(demoMode?(activeHolding.name||activeHolding.symbol||""):(activeHolding.symbol||activeHolding.name||""))}>Research company ↗</a>{ADDRESS.test(activeHoldingAddressValue)&&<><a href={"/trade?assetAddress="+encodeURIComponent(activeHoldingAddressValue)+"&side=buy"}>Buy ↗</a><a href={"/trade?assetAddress="+encodeURIComponent(activeHoldingAddressValue)+"&side=sell"}>Sell ↗</a></>}</div>
      </section>:<p className={styles.empty}>No holdings match your search.</p>}
      {holdings.length>0&&<section className={styles.allocation} aria-label="How your holdings are divided visualization"><div className={styles.allocationHead}><div><b>How your holdings are divided</b><small>Your largest holdings by available price</small></div><span>{allocationRows.length} holdings with a price</span></div>{allocationRows.length?<div className={styles.allocationBody}><div className={styles.allocationBars}>{allocationRows.slice(0,8).map((h,i)=><div className={styles.allocationRow} key={h.address||h.symbol||i}><div className={styles.allocationLabel}><AssetIdentity name={h.name||h.symbol} symbol={h.symbol} logoUrl={logoForHolding(h,assetIcons,registryAssets)} size={30}/><span>{allocationTotal>0?(h.chartValue/allocationTotal*100).toFixed(1):"0.0"}%</span></div><div className={styles.allocationTrack}><i style={{width:(h.chartValue/allocationTotal*100)+"%"}}/></div><small>{money(h.chartValue)} · {h.chartSource}</small></div>)}</div><div className={styles.allocationTotal}><small>Total shown</small><b>{money(allocationTotal)}</b><span>Uses recent trading-pool prices when available, otherwise company-reported prices. These mixed values do not show profit or loss.</span></div></div>:<p className={styles.empty}>There are no prices available to show this chart yet.</p>}</section>}</>:<p className={styles.empty}>No supported stock-linked tokens were found in this wallet. This does not imply the wallet contains no other assets.</p>}
      {(!data.scanComplete || data.failures?.length>0) && <p className={styles.warning}>We could not check everything in this wallet. {data.scanStats?.failedReads ?? data.failures?.length ?? 0} tokens could not be checked. A missing token may still be in the wallet. Review the scan details before relying on these results.</p>}{marketError&&<p className={styles.warning}>Live trading-pool prices could not be loaded: {marketError}. Company reference prices are shown separately from trading prices and are not guaranteed trade offers.</p>}<p className={styles.empty}>{demoMode?"The demo portfolio uses made-up examples. These are not real wallet holdings or live tokens.":"Estimated value is the number of tokens multiplied by the latest trading-pool price we found. The share amount is shown separately because some tokens represent more or fewer than one share. The company reference price is separate from the trading price. Trading-pool prices may be unavailable and are not guaranteed sale prices."}</p>
    </section>}
    <footer>Portfolio data is read-only and may be incomplete when Base connection or supported-token list are unavailable. Not investment advice.</footer>
  </>;
}