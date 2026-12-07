"use client";

import { useEffect, useState } from "react";
import styles from "./portfolio.module.css";
import Pagination from "../components/Pagination";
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
function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n) : "—";
}
export default function PortfolioPage() {
  const [address,setAddress]=useState("");
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [holdingsPage,setHoldingsPage]=useState(1);
  const [inspectToken,setInspectToken]=useState(null);\n  const [demoMode,setDemoMode]=useState(true);
  async function runScan(wallet) {
    setError(""); setData(null);
    if(demoMode){
      setAddress(wallet || DEMO_WALLET);
      setData(DEMO_RESULT);
      setHoldingsPage(1);
      return;
    }
    if(!ADDRESS.test(wallet)){setError("Enter a valid 0x wallet address (42 characters).");return;}
    setLoading(true);
    try {
      const response=await fetch("/api/portfolio?address="+encodeURIComponent(wallet),{cache:"no-store"});
      const payload=await response.json();
      if(!response.ok) throw new Error(payload.error || payload.message || "Portfolio scan failed.");
      setData(payload);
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
    const params = new URLSearchParams(window.location.search);
    const tokenAddress = params.get("tokenAddress") || "";
    const symbol = params.get("symbol") || "";
    if (/^0x[a-fA-F0-9]{40}$/.test(tokenAddress)) setInspectToken({address:tokenAddress.toLowerCase(),symbol});
    const wallet = params.get("address") || "";
    let demoEnabled = true; try { demoEnabled = localStorage.getItem("ppc:demo-mode") !== "off"; } catch {}\n    if (ADDRESS.test(wallet) && !demoEnabled) { setAddress(wallet); runScan(wallet); }
    return () => window.removeEventListener("ppc:demo-mode-changed", syncDemoMode);
  }, []);
  const holdings=Array.isArray(data?.holdings)?data.holdings:[];
  const pricedTotal=holdings.reduce((sum,h)=>sum+(Number.isFinite(Number(h.referenceValue))?Number(h.referenceValue):0),0);
  const hasPricedHolding=holdings.some(h=>h.referenceValue!==null&&h.referenceValue!==undefined);
  const scanLabel=data ? (data.scanComplete ? "Complete scan" : "Partial scan — review warnings") : "Read-only result";
  const inspectedHolding=inspectToken&&holdings.find(h=>String(h.address||h.tokenAddress||"").toLowerCase()===inspectToken.address);
  const inspectMessage=inspectToken&&!data?"Inspecting "+(inspectToken.symbol||"this saved token")+". Enter the Base wallet address you want to check, then run the scan.":inspectToken&&data?(inspectedHolding?"This wallet contains "+(inspectToken.symbol||"the selected token")+".":(!data.scanComplete||data.failures?.length>0)?"This scan was incomplete, so we cannot confirm whether this wallet holds "+(inspectToken.symbol||"the selected token")+". Review the scan warnings before drawing a conclusion.":"This token was not found among the supported holdings returned for this wallet. It may be held by a different address or may not be included in the supported holdings registry."):"";
  return <>

    <section className={styles.heading}><div className={styles.kicker}>READ-ONLY WALLET INTELLIGENCE</div><h1>Portfolio</h1><p>Inspect supported tokenized-stock holdings on Base. This scan is read-only; it does not request a wallet connection or authorize transactions.</p></section>
    {demoMode && <div role="status" style={{border:"1px solid #b9cff7",background:"#edf4ff",color:"#174bbd",borderRadius:10,padding:"12px 14px",margin:"0 0 16px",fontSize:12,lineHeight:1.55}}><b>DEMO MODE · SIMULATED DATA</b><br/>These sample holdings and values are fictional examples for interface testing. No wallet is connected, no funds are used and no blockchain transaction is performed.</div>}
    {inspectMessage&&<p className={styles.notice||styles.empty} role="status">{inspectMessage}</p>}
    <form className={styles.form} onSubmit={scan}><label htmlFor="wallet-address">{demoMode?"Sample wallet address":"Base wallet address"}</label><div><input id="wallet-address" value={address} onChange={e=>setAddress(e.target.value)} placeholder="0x…" spellCheck="false" autoComplete="off" readOnly={demoMode}/><button disabled={loading}>{loading?"Scanning…":demoMode?"Reload sample →":"Scan wallet →"}</button></div><small>{demoMode?"A placeholder address is shown for demonstration only. Switch Demo Mode off in the top bar to scan a real public address.":"Paste a public wallet address. No private key or signature required."}</small></form>
    {error&&<p className={styles.error} role="alert">{error}</p>}
    {data&&<section className={styles.panel}><div className={styles.panelHead}><h2>Scan results</h2><span>{demoMode?"SIMULATED SAMPLE":scanLabel}</span></div>
      <div className={styles.summary}><div><small>Supported holdings</small><b>{holdings.length}</b></div><div><small>Wallet</small><b className={styles.address}>{address.slice(0,8)}…{address.slice(-6)}</b></div><div><small>Portfolio value</small><b>{hasPricedHolding?money(pricedTotal):"Unavailable"}</b></div></div>
      {holdings.length? <><div className={styles.tableWrap}><table><thead><tr><th>Asset</th><th>Balance</th><th>Price</th><th>Value</th></tr></thead><tbody>{holdings.slice((holdingsPage-1)*5,holdingsPage*5).map((h,i)=><tr key={h.address||h.symbol||i}><td><b>{h.name||h.symbol||"Unknown asset"}</b><small>{h.symbol||"—"}</small></td><td>{Number(h.balance ?? 0).toLocaleString("en-US",{maximumFractionDigits:8})}</td><td>{h.navPrice!==null&&h.navPrice!==undefined?money(h.navPrice):"Unavailable"}</td><td>{h.referenceValue!==null&&h.referenceValue!==undefined?money(h.referenceValue):"Unavailable"}</td></tr>)}</tbody></table></div><Pagination total={holdings.length} page={holdingsPage} pageSize={5} onChange={setHoldingsPage}/></>:<p className={styles.empty}>No supported tokenized-stock holdings were returned for this address. This does not imply the wallet contains no other assets.</p>}
      {(!data.scanComplete || data.failures?.length>0) && <p className={styles.warning}>This scan is incomplete. {data.scanStats?.failedReads ?? data.failures?.length ?? 0} token reads failed; do not interpret missing holdings as zero exposure. Review the scan diagnostics before relying on this result.</p>}{<p className={styles.empty}>Reference values use issuer NAV only when its timestamp is no older than 24 hours. They are not executable market quotes.</p>}
    </section>}
    <footer>Portfolio data is read-only and may be incomplete when RPC or registry sources are unavailable. Not investment advice.</footer>
  </>;
}