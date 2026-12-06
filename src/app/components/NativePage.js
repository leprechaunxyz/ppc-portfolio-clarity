"use client";

import { useEffect, useState } from "react";
import WalletConnect from "./WalletConnect";

const NAV = [
  ["Overview","/overview"],["Portfolio","/portfolio"],["Signals","/signals"],["Research","/research"],
  ["Investigations","/investigations"],["Dossiers","/dossiers"],["Connections","/connections"],
  ["Evidence","/evidence"],["Watchlist","/watchlist"],["Saved Companies","/saved-companies"],
  ["Money Train","/money-train"],["Settings","/settings"]
];
const KEY = "ppc-watchlist";

export default function NativePage({ title, eyebrow, description, mode = "saved" }) {
  const [saved,setSaved] = useState([]);
  const [items,setItems] = useState([]);
  const [status,setStatus] = useState("Ready");
  useEffect(() => {
    const syncSaved = () => {
      try { const value=JSON.parse(localStorage.getItem(KEY)||"[]"); setSaved(Array.isArray(value)?value:[]); } catch { setSaved([]); }
    };
    syncSaved();
    window.addEventListener("storage", syncSaved);
    window.addEventListener("ppc:watchlist-updated", syncSaved);
    if(mode==="signals" || mode==="research"){
      const tracked = (() => { try { return JSON.parse(localStorage.getItem(KEY)||"[]"); } catch { return []; } })();
      const symbols = tracked.map(x=>x.symbol).filter(Boolean).slice(0,8).join(",");
      fetch(symbols ? "/api/news?symbols="+encodeURIComponent(symbols) : "/api/news").then(r=>r.ok?r.json():Promise.reject(new Error("Feed unavailable")))
        .then(p=>setItems(Array.isArray(p.items)?p.items.slice(0,8):[]))
        .catch(()=>setStatus("Live publisher feed is currently unavailable."));
    }
    return () => { window.removeEventListener("storage", syncSaved); window.removeEventListener("ppc:watchlist-updated", syncSaved); };
  },[mode]);
  function remove(address){
    const next=saved.filter(x=>String(x.address).toLowerCase()!==String(address).toLowerCase());
    setSaved(next); localStorage.setItem(KEY,JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("ppc:watchlist-updated",{detail:next}));
  }
  const shell={minHeight:"100vh",background:"#0b0e0d",color:"#eef2ec",font:"13px/1.55 Inter,ui-sans-serif,system-ui,sans-serif"};
  const sidebar={position:"fixed",inset:"0 auto 0 0",width:220,background:"#0d110f",borderRight:"1px solid #27312b",padding:"22px 14px",overflowY:"auto"};
  const link={display:"block",padding:"8px 10px",color:"#9ba79d",textDecoration:"none",fontSize:11,borderRadius:3};
  const main={marginLeft:220,padding:"30px clamp(18px,4vw,52px)",maxWidth:1500};
  const panel={background:"#111614",border:"1px solid #27312b",padding:18,marginTop:14};
  return <div style={shell}>
    <aside style={sidebar}><a href="/overview" style={{display:"block",color:"#c5f27b",textDecoration:"none",fontWeight:850,letterSpacing:".1em",padding:"0 10px 18px"}}>PPC <small style={{display:"block",color:"#87948a",fontSize:8,letterSpacing:".16em"}}>PORTFOLIO CLARITY</small></a>
      <div style={{color:"#657168",fontSize:9,letterSpacing:".16em",padding:"8px 10px"}}>WORKSPACE</div>
      {NAV.map(([label,href])=><a key={href} href={href} aria-current={href===({Overview:"/overview"}[title]||"")?"page":undefined} style={{...link,color:href===({Signals:"/signals",Investigations:"/investigations",Dossiers:"/dossiers",Connections:"/connections",Evidence:"/evidence","Saved Companies":"/saved-companies","Money Train":"/money-train",Settings:"/settings"}[title])?"#c5f27b":link.color,background:href===({Signals:"/signals",Investigations:"/investigations",Dossiers:"/dossiers",Connections:"/connections",Evidence:"/evidence","Saved Companies":"/saved-companies","Money Train":"/money-train",Settings:"/settings"}[title])?"#1a241b":"transparent"}}>{label}</a>)}
      <div style={{borderTop:"1px solid #27312b",marginTop:20,padding:"16px 10px",fontSize:10,color:"#87948a"}}>BASE MAINNET · READ-ONLY</div>
    </aside>
    <main style={main}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",borderBottom:"1px solid #27312b",paddingBottom:15,color:"#87948a",fontSize:10}}><span>PPC / {title.toUpperCase()}</span><WalletConnect /></div>
      <header style={{padding:"38px 0 20px"}}><div style={{fontSize:9,letterSpacing:".18em",color:"#c5f27b",fontWeight:750}}>{eyebrow}</div><h1 style={{fontSize:34,letterSpacing:"-.04em",fontWeight:600,margin:"8px 0"}}>{title}</h1><p style={{maxWidth:720,color:"#929d94",margin:0}}>{description}</p></header>
      {mode==="signals"||mode==="research" ? <section style={panel}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Latest issuer developments</h2>{items.length?items.map((item,i)=><article key={item.url||i} style={{padding:"13px 0",borderTop:"1px solid #27312b"}}><b>{item.title}</b><p style={{color:"#929d94",fontSize:11}}>{item.source||item.publisher||"External source"} · {item.publishedAt||"Date unavailable"}</p>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"#c5f27b"}}>Review source ↗</a>}</article>):<p style={{color:"#929d94"}}>{status==="Ready"?"No publisher items returned yet.":"Publisher feed unavailable; retry later."}</p>}</section> :
      <section style={panel}><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0}}>{mode==="saved"?"Saved Companies":title+" workspace"}</h2><span style={{color:"#c5f27b",fontSize:10}}>{saved.length} tracked</span></div>
        {saved.length?saved.map(company=><div key={company.address} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"13px 0",borderTop:"1px solid #27312b",marginTop:10}}><div><b>{company.name||company.symbol}</b><div style={{color:"#929d94",fontSize:10}}>{company.symbol} · {company.address}</div></div><div style={{display:"flex",gap:8,alignItems:"center"}}><a href={"/portfolio?address="+encodeURIComponent(company.address)} style={{color:"#c5f27b",fontSize:10}}>Inspect ↗</a>{mode==="saved"&&<button onClick={()=>remove(company.address)} style={{background:"transparent",border:"1px solid #344039",color:"#aeb8ae",padding:"6px 9px",fontSize:10}}>Remove</button>}</div></div>):<p style={{color:"#929d94",fontSize:11}}>No companies tracked yet. Open Watchlist to search the verified Base registry and add a company. Additions automatically appear in Saved Companies and Money Train.</p>}
        <p style={{fontSize:10,color:"#657168",marginTop:18}}>This view uses the same browser-persisted company list as Watchlist and Money Train.</p>
      </section>}
      <footer style={{borderTop:"1px solid #27312b",marginTop:34,paddingTop:16,color:"#657168",fontSize:10}}>Independent portfolio research context. Read-only. Informational only; not investment advice.</footer>
    </main>
  </div>;
}
