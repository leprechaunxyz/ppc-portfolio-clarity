"use client";

import { useState } from "react";
import styles from "./portfolio.module.css";
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n) : "—";
}
export default function PortfolioPage() {
  const [address,setAddress]=useState("");
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  async function scan(event) {
    event.preventDefault(); setError(""); setData(null);
    const wallet=address.trim();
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
  const holdings=Array.isArray(data?.holdings)?data.holdings:[];
  return <main className={styles.page}>
    <header className={styles.top}><a className={styles.brand} href="/overview">PPC <span>PORTFOLIO CLARITY</span></a><nav><a href="/overview">Overview</a><a href="/watchlist">Watchlist</a><a className={styles.active} href="/portfolio">Portfolio</a><a href="/#/">Full app</a></nav></header>
    <section className={styles.heading}><div className={styles.kicker}>READ-ONLY WALLET INTELLIGENCE</div><h1>Portfolio</h1><p>Inspect supported tokenized-stock holdings on Base. This scan is read-only; it does not request a wallet connection or authorize transactions.</p></section>
    <form className={styles.form} onSubmit={scan}><label htmlFor="wallet-address">Base wallet address</label><div><input id="wallet-address" value={address} onChange={e=>setAddress(e.target.value)} placeholder="0x…" spellCheck="false" autoComplete="off"/><button disabled={loading}>{loading?"Scanning…":"Scan wallet →"}</button></div><small>Paste a public wallet address. No private key or signature required.</small></form>
    {error&&<p className={styles.error} role="alert">{error}</p>}
    {data&&<section className={styles.panel}><div className={styles.panelHead}><h2>Scan results</h2><span>{data.scanStatus || data.status || "Read-only result"}</span></div>
      <div className={styles.summary}><div><small>Supported holdings</small><b>{holdings.length}</b></div><div><small>Wallet</small><b className={styles.address}>{address.slice(0,8)}…{address.slice(-6)}</b></div><div><small>Portfolio value</small><b>{money(data.totalValueUsd ?? data.totalUsdValue ?? data.totalValue)}</b></div></div>
      {holdings.length? <div className={styles.tableWrap}><table><thead><tr><th>Asset</th><th>Balance</th><th>Price</th><th>Value</th></tr></thead><tbody>{holdings.map((h,i)=><tr key={h.address||h.symbol||i}><td><b>{h.name||h.symbol||"Unknown asset"}</b><small>{h.symbol||"—"}</small></td><td>{h.balance ?? h.amount ?? "—"}</td><td>{money(h.priceUsd ?? h.price)}</td><td>{money(h.valueUsd ?? h.usdValue ?? h.value)}</td></tr>)}</tbody></table></div>:<p className={styles.empty}>No supported tokenized-stock holdings were returned for this address. This does not imply the wallet contains no other assets.</p>}
      {data.warnings?.length>0&&<p className={styles.warning}>{data.warnings.join(" ")}</p>}
    </section>}
    <footer>Portfolio data is read-only and may be incomplete when RPC or registry sources are unavailable. Not investment advice.</footer>
  </main>;
}