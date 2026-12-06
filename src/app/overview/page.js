"use client";

import { useEffect, useState } from "react";
import styles from "./overview.module.css";
import WalletConnect from "../components/WalletConnect";
import CloudSync from "../components/CloudSync";

const KEY = "ppc-watchlist";
function savedCompanies() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; }
  catch { return []; }
}
export default function OverviewPage() {
  const [saved, setSaved] = useState([]);
  const [registryCount, setRegistryCount] = useState(null);
  const [news, setNews] = useState([]);
  const [status, setStatus] = useState("Loading live data…");
  useEffect(() => {
    const initialSaved = savedCompanies();
    setSaved(initialSaved);
    const sync = () => setSaved(savedCompanies());
    window.addEventListener("storage", sync);
    window.addEventListener("ppc:watchlist-updated", sync);
    let active = true;
    Promise.all([
      fetch("/api/assets").then(async r => { if (!r.ok) throw new Error("Asset registry unavailable"); return r.json(); }),
      fetch(initialSaved.length ? "/api/news?symbols=" + encodeURIComponent(initialSaved.map(item => item.symbol).filter(Boolean).slice(0, 8).join(",")) : "/api/news").then(async r => { if (!r.ok) throw new Error("News feed unavailable"); return r.json(); }).catch(() => ({items: []}))
    ]).then(([assets, headlines]) => {
      if (!active) return;
      const tokens = Array.isArray(assets.tokens) ? assets.tokens : Array.isArray(assets.assets) ? assets.assets : [];
      setRegistryCount(tokens.length);
      setNews((headlines.items || []).filter(item => item?.title && item?.url).slice(0, 5));
      setStatus("Data sources checked just now");
    }).catch(error => active && setStatus(error.message || "Some data sources are unavailable."));
    return () => { active = false; window.removeEventListener("storage", sync); window.removeEventListener("ppc:watchlist-updated", sync); };
  }, []);
  return <main className={styles.page}>
    <header className={styles.top}><a className={styles.brand} href="/">PPC <span>PORTFOLIO CLARITY</span></a><nav style={{flexWrap:"wrap",justifyContent:"flex-end"}}><a className={styles.active} href="/overview">Overview</a><a href="/watchlist">Watchlist</a><a href="/portfolio">Portfolio</a><a href="/research">Research</a><a href="/signals">Signals</a><a href="/investigations">Investigations</a><a href="/dossiers">Dossiers</a><a href="/connections">Connections</a><a href="/evidence">Evidence</a><a href="/saved-companies">Saved</a><a href="/money-train">Money Train</a><a href="/settings">Settings</a></nav><WalletConnect /></header><CloudSync />
    <section className={styles.hero}><div className={styles.kicker}>PORTFOLIO INTELLIGENCE · BUILT ON BASE</div><h1>Know what you hold.<br/><em>See the full picture.</em></h1><p>One place to follow supported tokenized companies, review issuer developments and understand your portfolio context.</p><div className={styles.actions}><a href="/watchlist">Explore companies <span>↗</span></a><a className={styles.secondary} href="/portfolio">Open portfolio</a></div></section>
    <section className={styles.stats}>
      <article><span>Saved companies</span><strong>{saved.length}</strong><small>Stored in this browser</small></article>
      <article><span>Money Train</span><strong>{saved.length}</strong><small>Automatically mirrors Saved Companies</small></article>
      <article><span>Supported assets</span><strong>{registryCount === null ? "—" : registryCount.toLocaleString()}</strong><small>Verified registry records</small></article>
    </section>
    <div className={styles.status} role="status"><i/> {status}</div>
    <section className={styles.columns}>
      <article className={styles.panel}><div className={styles.panelHead}><div><span className={styles.kicker}>YOUR TRACKING</span><h2>Saved Companies</h2></div><a href="/watchlist">Manage ↗</a></div>
        {saved.length ? saved.slice(0,6).map(c=><div className={styles.company} key={c.address}><div><b>{c.name || c.symbol}</b><small>{c.symbol} · Base Mainnet</small></div><span>● Tracked</span></div>) : <div className={styles.empty}><b>Your watchlist starts here.</b><p>Search the verified registry and add a company. It will appear in Saved Companies and Money Train together.</p><a href="/watchlist">Find a company →</a></div>}
      </article>
      <article className={styles.panel}><div className={styles.panelHead}><div><span className={styles.kicker}>ISSUER DEVELOPMENTS</span><h2>Latest news</h2></div><span className={styles.muted}>Discovery feed</span></div>
        {news.length ? news.map((item,i)=><a className={styles.news} key={item.url+i} href={item.url} target="_blank" rel="noreferrer"><b>{item.title}</b><small>{item.source || item.publisher || "External source"} · {item.publishedAt || "Recent"}</small><span>Read source ↗</span></a>) : <div className={styles.empty}><b>No headlines returned.</b><p>News availability depends on external publisher feeds. Search for a company to find issuer-specific coverage.</p><a href="/watchlist">Browse companies →</a></div>}
      </article>
    </section>
    <footer>Independent research context. Informational only; not investment advice.</footer>
  </main>;
}