"use client";

import { useEffect, useState } from "react";
import WalletConnect from "../components/WalletConnect";
import CloudSync from "../components/CloudSync";

const KEY = "ppc-watchlist";
const NAV = [
  ["Overview","/overview","⌂"],["Portfolio","/portfolio","◫"],["Signals","/signals","⌁"],
  ["Research","/research","⌕"],["Investigations","/investigations","◎"],["Dossiers","/dossiers","▤"],
  ["Connections","/connections","⌘"],["Evidence","/evidence","◇"],["Watchlist","/watchlist","＋"],
  ["Saved Companies","/saved-companies","▣"],["Money Train","/money-train","↗"],["Settings","/settings","⚙"]
];

function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export default function OverviewPage() {
  const [saved, setSaved] = useState([]);
  const [registryCount, setRegistryCount] = useState(null);
  const [news, setNews] = useState([]);
  const [status, setStatus] = useState("Loading live data…");
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const sync = () => setSaved(readSaved());
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("ppc:watchlist-updated", sync);
    let active = true;

    Promise.all([
      fetch("/api/assets", { cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error("Asset registry unavailable");
        return response.json();
      }),
      fetch("/api/news", { cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error("News feed unavailable");
        return response.json();
      }).catch(() => ({ items: [] }))
    ]).then(([assets, headlines]) => {
      if (!active) return;
      const tokens = Array.isArray(assets.tokens) ? assets.tokens : Array.isArray(assets.assets) ? assets.assets : [];
      setRegistryCount(tokens.length);
      setNews((headlines.items || []).filter(item => item?.title && item?.url).slice(0, 8));
      setStatus("Data sources checked just now");
    }).catch(error => {
      if (active) setStatus(error.message || "Some data sources are unavailable.");
    });

    return () => {
      active = false;
      window.removeEventListener("storage", sync);
      window.removeEventListener("ppc:watchlist-updated", sync);
    };
  }, []);

  return (
    <div className="app">
      <aside className={`sidebar${menuOpen ? " open" : ""}`}>
        <a className="brand home-link" href="/overview">
          <span className="mark">P</span>
          <span><span className="brandname">PPC</span><span className="brandtag">Portfolio Clarity</span></span>
        </a>
        <div className="navgroup">
          <div className="navlabel">Workspace</div>
          {NAV.map(([label, href, glyph]) => (
            <a key={href} className={`navitem${href === "/overview" ? " active" : ""}`} href={href} onClick={() => setMenuOpen(false)}>
              <span className="navicon">{glyph}</span>{label}
            </a>
          ))}
        </div>
        <div className="sidebarbottom">
          <div className="networktag"><i className="networkdot" /> BASE MAINNET · READ-ONLY</div>
          <div className="sidehint">Independent portfolio intelligence. No transaction execution.</div>
        </div>
      </aside>
      <button aria-label="Close navigation" className={`mobileoverlay${menuOpen ? " show" : ""}`} onClick={() => setMenuOpen(false)} />
      <main className="main">
        <div className="topbar">
          <button className="mobilemenu" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>☰</button>
          <div className="crumb">PPC / <strong>Overview</strong></div>
          <div className="topactions"><WalletConnect /></div>
        </div>
        <div className="content">
          <div className="pagehead">
            <div>
              <div className="overline">Portfolio intelligence · Built on Base</div>
              <h1>Overview</h1>
              <p>A consolidated view of supported assets, tracked companies and issuer developments across your research workspace.</p>
            </div>
            <div className="headmeta">BASE MAINNET<br/>READ-ONLY INTELLIGENCE</div>
          </div>

          <CloudSync />

          <section className="metricgrid" aria-label="Portfolio summary">
            <article className="metric"><div className="metriclabel">Saved companies</div><div className="metricvalue">{saved.length}</div><div className="metricnote">Stored in this browser</div></article>
            <article className="metric"><div className="metriclabel">Money Train</div><div className="metricvalue">{saved.length}</div><div className="metricnote">Mirrors Saved Companies</div></article>
            <article className="metric"><div className="metriclabel">Supported assets</div><div className="metricvalue">{registryCount === null ? "—" : registryCount.toLocaleString()}</div><div className="metricnote">Verified registry records</div></article>
            <article className="metric"><div className="metriclabel">Issuer updates</div><div className="metricvalue">{news.length}</div><div className="metricnote">Latest discovery feed items</div></article>
          </section>

          <div className="status" role="status"><i className="networkdot" /> {status}</div>

          <section className="overviewgrid">
            <article className="panel chartpanel">
              <div className="panelhead"><div><div className="sectiontitle">Portfolio context</div><div className="sectionmeta">Supported holdings overview</div></div><a className="btn ghost" href="/portfolio">Open portfolio ↗</a></div>
              <div className="chartempty"><span>{saved.length ? "Connect a wallet to inspect supported on-chain balances." : "Add companies to your watchlist to begin building portfolio context."}</span></div>
              <div className="intelfoot">Read-only Base Mainnet data · No trades or transfers are executed</div>
            </article>
            <article className="panel">
              <div className="panelhead"><div><div className="sectiontitle">Issuer intelligence</div><div className="sectionmeta">Latest discovery feed</div></div><a href="/research" className="btn ghost">Research ↗</a></div>
              {news.length ? news.slice(0,5).map((item,index) => (
                <div className="intelitem" key={item.url || index}>
                  <i className="priority" />
                  <div><a href={item.url} target="_blank" rel="noreferrer" style={{color:"var(--text)",textDecoration:"none"}}><b>{item.title}</b></a><p>{item.source || item.publisher || "External source"} · {item.publishedAt || "Date unavailable"}</p></div>
                </div>
              )) : <div className="emptybox"><b>No issuer headlines returned.</b>Publisher availability varies. Add companies to Watchlist to focus research on tracked issuers.</div>}
              <div className="intelfoot">{status}</div>
            </article>
          </section>

          <section className="panel tablepanel">
            <div className="tablehead"><div><div className="sectiontitle">Your tracking</div><div className="sectionmeta">Saved companies and Money Train universe</div></div><a href="/watchlist" className="btn lime">Explore companies ↗</a></div>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Company</th><th>Ticker</th><th>Network</th><th>Tracking status</th><th>Action</th></tr></thead>
                <tbody>
                  {saved.length ? saved.map(company => <tr key={company.address}><td>{company.name || company.symbol}</td><td>{company.symbol || "—"}</td><td>Base Mainnet</td><td><span className="badge">Tracked</span></td><td><a href={"/portfolio?address="+encodeURIComponent(company.address)} style={{color:"var(--lime)"}}>Inspect ↗</a></td></tr>) : <tr><td colSpan="5" className="emptyrow"><div className="emptytitle">Your tracking workspace is empty.</div>Add a supported company from Watchlist. It will appear here and in Money Train automatically.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <footer style={{marginTop:30,color:"var(--dim)",fontSize:10}}>Independent research context. Informational only; not investment advice.</footer>
        </div>
      </main>
    </div>
  );
}
