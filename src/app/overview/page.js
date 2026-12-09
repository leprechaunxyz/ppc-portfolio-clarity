"use client";

import { useEffect, useState } from "react";
import Pagination from "../components/Pagination";
import AssetIdentity from "../components/AssetIdentity";
import { mergeMarketBatchResults } from "../../lib/market-batch-utils.js";
import { readSavedIndexes, PROGRAMMABLE_INDEX_STORAGE_KEY } from "../../lib/programmable-index-storage.js";

const KEY = "ppc-watchlist";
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
  const [savedBaskets,setSavedBaskets]=useState([]);
  const [assetRegistry,setAssetRegistry]=useState([]);
  const [registryCount, setRegistryCount] = useState(null);
  const [news, setNews] = useState([]);
  const [status, setStatus] = useState("Loading live data…");
  const [newsPage,setNewsPage] = useState(1);
  const [trackingPage,setTrackingPage] = useState(1);
  const [marketQuotes,setMarketQuotes] = useState({});
  const [marketStatus,setMarketStatus] = useState("Waiting for tracked market data");

  useEffect(() => {
    const sync = () => setSaved(readSaved());
    const syncBaskets = () => setSavedBaskets(readSavedIndexes(localStorage,PROGRAMMABLE_INDEX_STORAGE_KEY));
    sync();
    syncBaskets();
    window.addEventListener("storage", sync);
    window.addEventListener("ppc:watchlist-updated", sync);
    let active = true;

    Promise.all([
      fetch("/api/assets", { cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error("Supported token list is unavailable");
        return response.json();
      }),
      fetch("/api/news", { cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error("Company updates are unavailable");
        return response.json();
      }).catch(() => ({ items: [] }))
    ]).then(([assets, headlines]) => {
      if (!active) return;
      const tokens = Array.isArray(assets.tokens) ? assets.tokens : Array.isArray(assets.assets) ? assets.assets : [];
      setRegistryCount(tokens.length);
      setAssetRegistry(tokens);
      setNews((headlines.items || []).filter(item => item?.title && item?.url).slice(0, 8));
      setStatus("Data sources checked just now");
    }).catch(error => {
      if (active) setStatus(error.message || "Some data sources are unavailable.");
    });


  return () => {
      active = false;
      window.removeEventListener("storage", sync);
      window.removeEventListener("ppc:watchlist-updated", sync);
      window.removeEventListener("storage", syncBaskets);
      window.removeEventListener("ppc:baskets-updated", syncBaskets);
    };
    window.addEventListener("storage", syncBaskets);
    window.addEventListener("ppc:baskets-updated", syncBaskets);
  }, []);

useEffect(() => {
    let active = true;
    const addresses = [...new Set(saved.map(item => String(item.address || "").toLowerCase()).filter(value => /^0x[a-f0-9]{40}$/.test(value)))];
    if (!addresses.length) { setMarketQuotes({}); setMarketStatus("Follow companies to see their recent trading-pool prices"); return () => { active = false; }; }
    const batches = [];
    for (let i=0;i<addresses.length;i+=30) batches.push(addresses.slice(i,i+30));
    Promise.allSettled(batches.map(async batch => {
      const response = await fetch("/api/market?addresses="+encodeURIComponent(batch.join(",")),{cache:"no-store"});
      const payload = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(payload.error || "Recent trading-pool prices are unavailable");
      return payload;
    })).then(results => {
      if (!active) return;
      const merged=mergeMarketBatchResults(results);
      if(!merged.successfulCount)throw new Error("Recent trading-pool prices are unavailable right now.");
      setMarketQuotes(merged.market);
      setMarketStatus(merged.failedCount
        ? "Some trading-pool prices are missing · "+merged.failedCount+" batch request(s) failed"
        : "Recent trading-pool prices · refresh when you return here");
    }).catch(error => { if(active) setMarketStatus(error.message || "Recent trading-pool prices are unavailable"); });
    return () => { active = false; };
  }, [saved]);
  function assetForSymbol(symbol) {
    const matches=assetRegistry.filter(token=>String(token.symbol||"").toUpperCase()===String(symbol||"").toUpperCase());
    return matches.length===1?matches[0]:null;
  }
  function logoFor(asset) {
    const address=String(asset?.address||"").toLowerCase();
    const symbol=String(asset?.symbol||"").toUpperCase();
    const byAddress=assetRegistry.find(token=>address&&String(token.address||token.contract_address||"").toLowerCase()===address);
    const match=byAddress||(symbol?assetForSymbol(symbol):null);
    return asset?.icon||asset?.icon_url||match?.icon||match?.icon_url||null;
  }
  const marketCoverage = saved.filter(item => Number(marketQuotes[String(item.address||"").toLowerCase()]?.priceUsd)>0).length;
  const marketCoveragePct = saved.length ? marketCoverage/saved.length*100 : 0;
  const trackedQuotes = saved.map(item=>({ ...item, quote:marketQuotes[String(item.address||"").toLowerCase()] })).filter(item=>Number(item.quote?.priceUsd)>0).slice(0,5);


  return (
    <>

          <div className="pagehead">
            <div>
              <div className="overline">Your portfolio · Built on Base</div>
              <h1>Overview</h1>
              <p>A quick look at supported tokens, companies you follow and the latest company updates.</p>
            </div>
            <div className="headmeta">BASE NETWORK<br/>RECENT PRICES</div>
          </div>

          <section className="basket-overview panel" aria-label="Your programmable basket">
            <div className="basket-overview-header"><div><div className="sectiontitle">Your basket</div><div className="sectionmeta">The portfolio rules you choose in Basket Builder</div></div><a className="btn ghost" href="/indexes">Open Basket Builder ↗</a></div>
            {savedBaskets.length ? <><div className="basket-overview-main"><div><small>Most recently saved basket</small><h2>{savedBaskets[0].name}</h2><span>{savedBaskets.length} saved {savedBaskets.length===1?"basket":"baskets"} · stored in this browser</span></div><div className="basket-overview-stats"><div><small>Companies</small><b>{savedBaskets[0].constituents.length}</b></div><div><small>Cash reserve</small><b>{Number(savedBaskets[0].cashReserve||0).toFixed(1)}%</b></div><div><small>Max concentration</small><b>{Number(savedBaskets[0].maxConcentration||0).toFixed(1)}%</b></div><div><small>Drift alert</small><b>{Number(savedBaskets[0].driftThreshold||0).toFixed(1)}pp</b></div></div></div><div className="basket-overview-constituents">{savedBaskets[0].constituents.slice(0,8).map(item=><div className="basket-overview-item" key={item.address}><span><b>{item.name||item.symbol}</b><small>{item.symbol}</small></span><strong>{Number(item.weight||0).toFixed(1)}%</strong></div>)}</div></> : <div className="basket-overview-empty"><div><b>No basket saved yet</b><p>Choose the companies you want to include, set their target weights and save your basket. Your Overview will show its allocation rules here.</p></div><a className="btn primary" href="/indexes">Build your first basket ↗</a></div>}
          </section>

          <section className="metricgrid overview-summary-metrics" aria-label="Portfolio summary">
            <article className="metric"><div className="metriclabel">Companies you follow</div><div className="metricvalue">{saved.length}</div><div className="metricnote">Stored in this browser</div></article>
            <article className="metric"><div className="metriclabel">Price coverage</div><div className="metricvalue">{marketCoverage}</div><div className="metricnote">{marketCoveragePct.toFixed(0)}% of tracked assets</div></article>
            <article className="metric"><div className="metriclabel">Supported stock-linked tokens</div><div className="metricvalue">{registryCount === null ? "—" : registryCount.toLocaleString()}</div><div className="metricnote">Company and token records</div></article>
            <article className="metric"><div className="metriclabel">Company updates</div><div className="metricvalue">{news.length}</div><div className="metricnote">Latest company and news updates</div></article>
          </section>

          <div className="status" role="status"><i className="networkdot" /> {status}</div>

          <section className="overviewgrid">
            <article className="panel chartpanel">
              <div className="panelhead"><div><div className="sectiontitle">Prices for companies you follow</div><div className="sectionmeta">Companies you follow with a recent trading-pool price</div></div><a className="btn ghost" href="/portfolio">View portfolio ↗</a></div>
              <div style={{display:"grid",gridTemplateColumns:"minmax(150px,.65fr) minmax(0,1.35fr)",gap:22,alignItems:"center",padding:"14px 0 20px"}}>
                <div style={{display:"grid",justifyItems:"center",gap:10}}>
                  <div role="img" aria-label={marketCoverage+" of "+saved.length+" Companies you follow have recent trading-pool prices"} style={{width:142,height:142,borderRadius:"50%",background:"conic-gradient(var(--brand) "+marketCoveragePct+"%,var(--line) 0)",display:"grid",placeItems:"center",position:"relative"}}>
                    <div style={{width:104,height:104,borderRadius:"50%",background:"var(--surface)",display:"grid",placeItems:"center",alignContent:"center"}}><b style={{fontSize:25,lineHeight:1.1}}>{marketCoverage}/{saved.length}</b><small style={{fontSize:9,color:"var(--dim)"}}>with a price</small></div>
                  </div>
                  <small style={{color:"var(--dim)",fontSize:9,textAlign:"center"}}>Price found in trading pools · not your wallet balance</small>
                </div>
                <div>
                  {trackedQuotes.length ? trackedQuotes.map(item=><div key={item.address} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:10,alignItems:"center",padding:"9px 0",borderBottom:"1px solid var(--line)"}}><div><AssetIdentity name={item.name||item.symbol} symbol={item.symbol} logoUrl={logoFor(item)} size={30}/><small style={{display:"block",fontSize:9,color:"var(--dim)"}}>{item.symbol} · {item.quote.dexId||"Base trading pool"}</small></div><div style={{textAlign:"right"}}><b style={{fontSize:11}}>{Number(item.quote.priceUsd).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:4})}</b><small style={{display:"block",fontSize:9,color:Number(item.quote.priceChange24h)>0?"var(--positive, #16834a)":Number(item.quote.priceChange24h)<0?"var(--negative, #c34b58)":"var(--dim)"}}>{Number.isFinite(Number(item.quote.priceChange24h))?(Number(item.quote.priceChange24h)>0?"+":"")+Number(item.quote.priceChange24h).toFixed(2)+"% · 24h":"24h change n/a"}</small></div></div>):<div className="emptybox">Follow companies to build a view of their recent prices. This does not imply wallet ownership.</div>}
                  <p style={{fontSize:9,color:"var(--dim)",margin:"10px 0 0"}}>{marketStatus}</p>
                </div>
              </div>
              <div className="intelfoot">Recent prices for followed companies · These are not wallet balances</div>
            </article>
            <article className="panel">
              <div className="panelhead"><div><div className="sectiontitle">Company updates</div><div className="sectionmeta">Latest news and company announcements</div></div><a href="/research" className="btn ghost">Research ↗</a></div>
              {news.length ? news.slice((newsPage-1)*5,newsPage*5).map((item,index) => (
                <div className="intelitem" key={item.url || index}>
                  <i className="priority" />
                  <div>{item.symbol&&<AssetIdentity name={assetForSymbol(item.symbol)?.name||item.symbol} symbol={item.symbol} logoUrl={logoFor({symbol:item.symbol})} size={26}/>}<a href={item.url} target="_blank" rel="noreferrer" style={{color:"var(--text)",textDecoration:"none"}}><b>{item.title}</b></a><p>{item.source || item.publisher || "External source"} · {item.publishedAt || "Date unavailable"}</p></div>
                </div>
              )) : <div className="emptybox"><b>No company updates found.</b>News sources vary. Add companies to your Following list to focus on those you care about.</div>}
              <Pagination total={news.length} page={newsPage} pageSize={5} onChange={setNewsPage}/>
              <div className="intelfoot">{status}</div>
            </article>
          </section>

          <section className="panel tablepanel">
            <div className="tablehead"><div><div className="sectiontitle">Your tracking</div><div className="sectionmeta">Companies you follow</div></div><a href="/watchlist" className="btn primary">Explore companies ↗</a></div>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Company</th><th>Stock code</th><th>Network</th><th>Following status</th><th>Action</th></tr></thead>
                <tbody>
                  {saved.length ? saved.slice((trackingPage-1)*5,trackingPage*5).map(company => <tr key={company.address}><td><AssetIdentity name={company.name||company.symbol} symbol={company.symbol} logoUrl={logoFor(company)} size={28}/></td><td>{company.symbol || "—"}</td><td>Base network</td><td><span className="badge">Following</span></td><td><a href={"/portfolio?tokenAddress="+encodeURIComponent(company.address)+"&symbol="+encodeURIComponent(company.symbol||"")} style={{color:"var(--brand)"}}>View holding ↗</a></td></tr>) : <tr><td colSpan="5" className="emptyrow"><div className="emptytitle">You are not following any companies yet.</div>Follow a supported company to see it here and include it in automatic updates.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <footer style={{marginTop:30,color:"var(--dim)",fontSize:10}}>Independent research context. Informational only; not investment advice.</footer>
    </>
  );
}