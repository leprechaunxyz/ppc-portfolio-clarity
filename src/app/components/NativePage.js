"use client";

import { useEffect, useState } from "react";
import WalletConnect from "./WalletConnect";
import CloudSync from "./CloudSync";

const NAV = [
  ["Overview","/overview"],["Portfolio","/portfolio"],["Signals","/signals"],["Research","/research"],
  ["Investigations","/investigations"],["Dossiers","/dossiers"],["Connections","/connections"],
  ["Evidence","/evidence"],["Watchlist","/watchlist"],["Saved Companies","/saved-companies"],
  ["Money Train","/money-train"],["Settings","/settings"]
];
const KEY = "ppc-watchlist";
const NOTES_KEY = "ppc-investigations";

function readJSON(key, fallback) {
  try { const value=JSON.parse(localStorage.getItem(key)||"null"); return value ?? fallback; }
  catch { return fallback; }
}

export default function NativePage({ title, eyebrow, description, mode = "saved" }) {
  const [saved,setSaved] = useState([]);
  const [items,setItems] = useState([]);
  const [filings,setFilings] = useState([]);
  const [status,setStatus] = useState("Ready");
  const [notes,setNotes] = useState([]);
  const [noteDraft,setNoteDraft] = useState("");
  const [selectedAddress,setSelectedAddress] = useState("");
  const [selectedSymbol,setSelectedSymbol] = useState("");
  const [settingsMessage,setSettingsMessage] = useState("");
  const [targetWallet,setTargetWallet] = useState("");
  const [cloudReviews,setCloudReviews] = useState([]);
  const [reviewSource,setReviewSource] = useState(null);
  const [reviewStatus,setReviewStatus] = useState("unresolved");
  const [reviewRationale,setReviewRationale] = useState("");
  const [reviewBusy,setReviewBusy] = useState(false);
  const [reviewLoading,setReviewLoading] = useState(false);
  const [reviewMessage,setReviewMessage] = useState("");

  useEffect(() => {
    const syncSaved = () => {
      const value=readJSON(KEY,[]);
      const next=Array.isArray(value)?value:[];
      setSaved(next);
      setSelectedAddress(current=>next.some(item=>item.address===current)?current:(next[0]?.address||""));
      setSelectedSymbol(current=>next.some(item=>item.symbol===current)?current:(next[0]?.symbol||""));
    };
    const syncNotes = () => {
      const value=readJSON(NOTES_KEY,[]);
      setNotes(Array.isArray(value)?value:[]);
    };
    syncSaved(); syncNotes();
    window.addEventListener("storage", syncSaved);
    window.addEventListener("ppc:watchlist-updated", syncSaved);
    window.addEventListener("ppc:watchlist-reconciled", syncSaved);
    window.addEventListener("storage", syncNotes);
    if(["signals","research","dossiers","evidence"].includes(mode)) {
      const tracked=readJSON(KEY,[]);
      const symbols=(mode==="dossiers" && selectedSymbol ? [selectedSymbol] : tracked.map(x=>x.symbol).filter(Boolean).slice(0,8)).join(",");
      if(symbols) {
        fetch("/api/news?symbols="+encodeURIComponent(symbols),{cache:"no-store"})
          .then(r=>r.ok?r.json():Promise.reject(new Error("Research feed unavailable")))
          .then(p=>{setItems(Array.isArray(p.items)?p.items.slice(0,20):[]);setFilings(Array.isArray(p.filings)?p.filings.slice(0,30):[]);setStatus(p.partial?"Some sources returned partial results.":"Sources checked successfully.");})
          .catch(()=>setStatus("Live issuer sources are temporarily unavailable."));
      } else setStatus("Add a company to Watchlist to load issuer-specific intelligence.");
    }
    return () => {
      window.removeEventListener("storage",syncSaved);
      window.removeEventListener("ppc:watchlist-updated",syncSaved);
      window.removeEventListener("ppc:watchlist-reconciled",syncSaved);
      window.removeEventListener("storage",syncNotes);
    };
  },[mode]);

  useEffect(() => {
    if(mode!=="evidence")return;
    let active=true;
    setReviewLoading(true);
    fetch("/api/reviews",{credentials:"include",cache:"no-store"})
      .then(async response=>{const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error||"Enable Cloud Sync to load private evidence reviews.");return payload;})
      .then(payload=>{if(active)setCloudReviews(Array.isArray(payload.reviews)?payload.reviews:[]);})
      .catch(error=>{if(active)setReviewMessage(error.message||"Private evidence reviews are unavailable.");})
      .finally(()=>{if(active)setReviewLoading(false);});
    return ()=>{active=false;};
  },[mode]);

  function openEvidenceReview(source) {
    const existing=cloudReviews.find(item=>item.source_url===source.url&&item.symbol===selectedSymbol&&(!!targetWallet&&String(item.wallet_address||"").toLowerCase()===targetWallet.trim().toLowerCase()));
    setReviewSource(source);
    setReviewStatus(existing?.status||"unresolved");
    setReviewRationale(existing?.rationale||"");
    setReviewMessage("");
  }

  async function saveEvidenceReview(event) {
    event.preventDefault();
    const company=saved.find(item=>item.address===selectedAddress);
    const symbol=selectedSymbol||company?.symbol;
    const wallet=targetWallet.trim();
    if(!/^0x[a-fA-F0-9]{40}$/.test(wallet)){setReviewMessage("Enter the Base wallet address this evidence relates to.");return;}
    if(!symbol||!reviewSource?.url){setReviewMessage("Select a tracked company and a source before saving.");return;}
    setReviewBusy(true);setReviewMessage("Saving private evidence review…");
    const reviewKey="source-"+String(reviewSource.url).toLowerCase().replace(/[^a-z0-9_-]/g,"-").slice(0,150);
    const body={walletAddress:wallet,symbol,issuerName:company?.name||symbol,reviewKey,sourceUrl:reviewSource.url,sourceTitle:reviewSource.title||"Issuer source",claimText:reviewSource.description||"",status:reviewStatus,rationale:reviewRationale.trim()};
    try{
      const response=await fetch("/api/reviews",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||"Could not save this evidence review. Enable Cloud Sync and retry.");
      const reviewedAt=payload.reviewedAt||new Date().toISOString();
      setCloudReviews(current=>{const next=current.filter(item=>item.review_key!==reviewKey||item.wallet_address?.toLowerCase()!==wallet.toLowerCase());return [{review_key:reviewKey,source_url:reviewSource.url,source_title:body.sourceTitle,claim_text:body.claimText,status:reviewStatus,rationale:body.rationale,reviewed_at:reviewedAt,wallet_address:wallet.toLowerCase(),symbol,issuer_name:body.issuerName,history:[]},...next];});
      setReviewMessage("Evidence review saved to this wallet’s private Cloud Sync account.");
    }catch(error){setReviewMessage(error.message||"Could not save this evidence review.");}
    finally{setReviewBusy(false);}
  }
  function persistSaved(next) {
    setSaved(next); localStorage.setItem(KEY,JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("ppc:watchlist-updated",{detail:next}));
  }
  function remove(address) {
    persistSaved(saved.filter(x=>String(x.address).toLowerCase()!==String(address).toLowerCase()));
  }
  function saveNote(event) {
    event.preventDefault();
    const company=saved.find(x=>x.address===selectedAddress);
    const body=noteDraft.trim();
    if(!company || !body) return;
    const next=[{id:Date.now(),address:company.address,symbol:company.symbol,name:company.name,body,createdAt:new Date().toISOString()},...notes];
    setNotes(next);localStorage.setItem(NOTES_KEY,JSON.stringify(next));setNoteDraft("");
  }
  function deleteNote(id) {
    const next=notes.filter(x=>x.id!==id);setNotes(next);localStorage.setItem(NOTES_KEY,JSON.stringify(next));
  }
  function clearLocalData() {
    if(!window.confirm("Clear this browser's saved companies and investigation notes? This cannot be undone.")) return;
    persistSaved([]);setNotes([]);localStorage.removeItem(NOTES_KEY);setSettingsMessage("Browser workspace data cleared.");
  }
  async function selectCompany(company) {
    setSelectedAddress(company.address);setSelectedSymbol(company.symbol);setItems([]);setFilings([]);setStatus("Loading issuer sources…");
    try {
      const r=await fetch("/api/news?symbols="+encodeURIComponent(company.symbol),{cache:"no-store"});
      if(!r.ok)throw new Error("Issuer sources unavailable");
      const p=await r.json();setItems(Array.isArray(p.items)?p.items.slice(0,20):[]);setFilings(Array.isArray(p.filings)?p.filings.slice(0,30):[]);
      setStatus(p.partial?"Some sources returned partial results.":"Issuer sources checked successfully.");
    } catch {setStatus("Issuer sources are temporarily unavailable.");}
  }

  const shell={minHeight:"100vh",background:"#0b0e0d",color:"#eef2ec",font:"13px/1.55 Inter,ui-sans-serif,system-ui,sans-serif"};
  const sidebar={position:"fixed",inset:"0 auto 0 0",width:220,background:"#0d110f",borderRight:"1px solid #27312b",padding:"22px 14px",overflowY:"auto"};
  const link={display:"block",padding:"8px 10px",color:"#9ba79d",textDecoration:"none",fontSize:11,borderRadius:3};
  const main={marginLeft:220,padding:"30px clamp(18px,4vw,52px)",maxWidth:1500};
  const panel={background:"#111614",border:"1px solid #27312b",padding:18,marginTop:14};
  const field={width:"100%",background:"#0b100d",border:"1px solid #344039",color:"#eef2ec",padding:11,borderRadius:3,font:"inherit"};
  const btn={background:"#c5f27b",border:"1px solid #536244",color:"#10160b",padding:"9px 13px",fontWeight:750,fontSize:10,borderRadius:3,cursor:"pointer"};
  const selected=saved.find(x=>x.address===selectedAddress);

  const companyRows = saved.map(company => <div key={company.address} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"13px 0",borderTop:"1px solid #27312b"}}>
    <div><b>{company.name||company.symbol}</b><div style={{color:"#929d94",fontSize:10}}>{company.symbol} · {company.address}</div></div>
    <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
      <a href={"/portfolio?address="+encodeURIComponent(company.address)} style={{color:"#c5f27b",fontSize:10}}>Inspect portfolio ↗</a>
      {mode==="saved"&&<button onClick={()=>remove(company.address)} style={{background:"transparent",border:"1px solid #344039",color:"#aeb8ae",padding:"6px 9px",fontSize:10}}>Remove</button>}
      {mode==="dossiers"&&<button onClick={()=>selectCompany(company)} style={{background:"transparent",border:"1px solid #536244",color:"#c5f27b",padding:"6px 9px",fontSize:10}}>Open dossier</button>}
    </div>
  </div>);

  return <div style={shell}>
    <style>{`@media(max-width:720px){[data-native-sidebar]{position:fixed!important;inset:auto 0 0 0!important;width:100%!important;height:auto!important;max-height:78px!important;padding:7px 8px!important;display:flex!important;flex-direction:row!important;align-items:center!important;gap:4px!important;overflow-x:auto!important;overflow-y:hidden!important;white-space:nowrap!important;z-index:25!important;background:rgba(13,17,15,.98)!important;border-right:0!important;border-top:1px solid #27312b!important}[data-native-sidebar]>a:first-of-type,[data-native-sidebar]>div:first-of-type,[data-native-sidebar]>div:last-of-type{display:none!important}[data-native-sidebar]>a[aria-current="page"]{background:#1a241b!important;color:#c5f27b!important}[data-native-sidebar]>a:not(:first-child){flex:0 0 auto!important;padding:8px 9px!important;font-size:9px!important;min-width:max-content!important}[data-native-main]{margin-left:0!important;padding:18px 13px 96px!important}}@media(max-width:380px){[data-native-sidebar]{max-height:72px!important;padding-inline:5px!important}[data-native-sidebar]>a:not(:first-child){padding:7px 7px!important;font-size:8px!important}}`}</style>
    <aside data-native-sidebar style={sidebar}>
      <a href="/overview" style={{display:"block",color:"#c5f27b",textDecoration:"none",fontWeight:850,letterSpacing:".1em",padding:"0 10px 18px"}}>PPC <small style={{display:"block",color:"#87948a",fontSize:8,letterSpacing:".16em"}}>PORTFOLIO CLARITY</small></a>
      <div style={{color:"#657168",fontSize:9,letterSpacing:".16em",padding:"8px 10px"}}>WORKSPACE</div>
      {NAV.map(([label,href])=><a key={href} href={href} aria-current={href===({Signals:"/signals",Investigations:"/investigations",Dossiers:"/dossiers",Connections:"/connections",Evidence:"/evidence","Saved Companies":"/saved-companies","Money Train":"/money-train",Settings:"/settings",Research:"/research"}[title])?"page":undefined} style={{...link,color:href===({Signals:"/signals",Investigations:"/investigations",Dossiers:"/dossiers",Connections:"/connections",Evidence:"/evidence","Saved Companies":"/saved-companies","Money Train":"/money-train",Settings:"/settings",Research:"/research"}[title])?"#c5f27b":link.color,background:href===({Signals:"/signals",Investigations:"/investigations",Dossiers:"/dossiers",Connections:"/connections",Evidence:"/evidence","Saved Companies":"/saved-companies","Money Train":"/money-train",Settings:"/settings",Research:"/research"}[title])?"#1a241b":"transparent"}}>{label}</a>)}
      <div style={{borderTop:"1px solid #27312b",marginTop:20,padding:"16px 10px",fontSize:10,color:"#87948a"}}>BASE MAINNET · READ-ONLY</div>
    </aside>
    <main data-native-main style={main}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",borderBottom:"1px solid #27312b",paddingBottom:15,color:"#87948a",fontSize:10}}><span>PPC / {title.toUpperCase()}</span><WalletConnect /></div>
      <header style={{padding:"38px 0 20px"}}><div style={{fontSize:9,letterSpacing:".18em",color:"#c5f27b",fontWeight:750}}>{eyebrow}</div><h1 style={{fontSize:34,letterSpacing:"-.04em",fontWeight:600,margin:"8px 0"}}>{title}</h1><p style={{maxWidth:720,color:"#929d94",margin:0}}>{description}</p></header>
      <CloudSync />

      {(mode==="signals"||mode==="research")&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Latest issuer developments</h2><span style={{color:"#c5f27b",fontSize:10}}>{items.length} source items</span></div>
        <p style={{color:"#657168",fontSize:10}}>{status}</p>
        {items.length?items.map((item,i)=><article key={item.url||i} style={{padding:"13px 0",borderTop:"1px solid #27312b"}}><b>{item.title}</b><p style={{color:"#929d94",fontSize:11}}>{item.symbol||""} · {item.source||item.publisher||"External source"} · {item.publishedAt||"Date unavailable"}</p>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"#c5f27b"}}>Review source ↗</a>}</article>):<p style={{color:"#929d94"}}>{saved.length?"No publisher items were returned for the tracked companies.":"Add companies in Watchlist to activate issuer-specific signals."}</p>}
      </section>}

      {mode==="saved"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0}}>Saved Companies</h2><span style={{color:"#c5f27b",fontSize:10}}>{saved.length} tracked</span></div>
        {saved.length?companyRows:<p style={{color:"#929d94",fontSize:11}}>No companies tracked yet. Open Watchlist to search the verified Base registry. Additions appear here and in Money Train automatically.</p>}
        <p style={{fontSize:10,color:"#657168",marginTop:18}}>The canonical saved-company list is shared with Watchlist and Money Train in this browser.</p>
      </section>}

      {mode==="money-train"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0}}>Money Train · tracked universe</h2><span style={{color:"#c5f27b",fontSize:10}}>{saved.length} companies</span></div>
        <p style={{color:"#929d94",fontSize:11}}>Every company added from Watchlist is mirrored here. This is a tracking queue, not a trade execution or performance ledger.</p>
        {saved.length?companyRows:<p style={{color:"#929d94",fontSize:11}}>Your Money Train is empty. Add a supported company in Watchlist to begin tracking.</p>}
        <a href="/watchlist" style={{display:"inline-block",marginTop:16,color:"#c5f27b",fontSize:11}}>Add companies ↗</a>
      </section>}

      {mode==="investigations"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Investigation notebook</h2>
        {saved.length?<form onSubmit={saveNote} style={{display:"grid",gap:10,margin:"14px 0 20px"}}>
          <label style={{color:"#929d94",fontSize:10}}>Company</label>
          <select value={selectedAddress||saved[0].address} onChange={e=>setSelectedAddress(e.target.value)} style={field}>{saved.map(x=><option key={x.address} value={x.address}>{x.name} ({x.symbol})</option>)}</select>
          <label style={{color:"#929d94",fontSize:10}}>Research note / open question</label>
          <textarea value={noteDraft} onChange={e=>setNoteDraft(e.target.value)} required rows={4} maxLength={2000} placeholder="Record a thesis question, risk to verify, or follow-up task…" style={{...field,resize:"vertical"}}/>
          <button type="submit" disabled={!noteDraft.trim()} style={{...btn,justifySelf:"start",opacity:noteDraft.trim()?1:.5}}>Save investigation note</button>
        </form>:<p style={{color:"#929d94",fontSize:11}}>Add a company in Watchlist before opening an investigation.</p>}
        {notes.length?notes.map(note=><article key={note.id} style={{padding:"14px 0",borderTop:"1px solid #27312b"}}><div style={{display:"flex",justifyContent:"space-between",gap:10}}><b>{note.name} · {note.symbol}</b><button onClick={()=>deleteNote(note.id)} style={{background:"transparent",border:0,color:"#ed8d86",fontSize:10}}>Delete</button></div><p style={{whiteSpace:"pre-wrap",color:"#c7d0c8",fontSize:12}}>{note.body}</p><small style={{color:"#657168"}}>{new Date(note.createdAt).toLocaleString()}</small></article>):<p style={{color:"#929d94",fontSize:11}}>No investigation notes yet.</p>}
        <p style={{color:"#657168",fontSize:10}}>Notes are stored locally in this browser. They are not uploaded to Cloud Sync.</p>
      </section>}

      {mode==="dossiers"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Tracked company dossiers</h2>
        {saved.length?companyRows:<p style={{color:"#929d94",fontSize:11}}>Add a company to Watchlist to create its dossier.</p>}
        {selected&&<div style={{marginTop:22,paddingTop:18,borderTop:"1px solid #27312b"}}>
          <div style={{color:"#c5f27b",fontSize:10,letterSpacing:".12em"}}>SELECTED DOSSIER</div><h3 style={{fontSize:20,margin:"7px 0"}}>{selected.name} <span style={{color:"#929d94",fontSize:12}}>{selected.symbol}</span></h3><div style={{color:"#929d94",fontSize:10,overflowWrap:"anywhere"}}>{selected.address}</div><p style={{color:"#929d94",fontSize:10}}>{status}</p>
          <h4 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",marginTop:20}}>Issuer developments</h4>
          {items.length?items.map((item,i)=><article key={item.url||i} style={{padding:"10px 0",borderTop:"1px solid #27312b"}}><b>{item.title}</b><p style={{color:"#929d94",fontSize:10}}>{item.source} · {item.publishedAt}</p>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"#c5f27b",fontSize:10}}>Original source ↗</a>}</article>):<p style={{color:"#929d94",fontSize:11}}>No issuer news returned for this company.</p>}
        </div>}
      </section>}

      {mode==="evidence"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Primary-source evidence register</h2><p style={{color:"#929d94",fontSize:10}}>{status}</p>
        <p style={{color:"#929d94",fontSize:11}}>Review an SEC filing or publisher source and save your assessment privately to the connected Cloud Sync account.</p>
        <label style={{display:"grid",gap:6,maxWidth:520,color:"#929d94",fontSize:10,marginTop:14}}>Tracked company<select value={selectedAddress} onChange={event=>{const company=saved.find(item=>item.address===event.target.value);if(company)selectCompany(company);}} style={{background:"#0b100d",border:"1px solid #344039",color:"#eef2ec",padding:10}}>{saved.map(company=><option key={company.address} value={company.address}>{company.name} ({company.symbol})</option>)}</select></label>
        <label style={{display:"grid",gap:6,maxWidth:520,color:"#929d94",fontSize:10,marginTop:14}}>Wallet address this evidence relates to<input value={targetWallet} onChange={event=>setTargetWallet(event.target.value)} placeholder="0x…" spellCheck="false" style={{background:"#0b100d",border:"1px solid #344039",color:"#eef2ec",padding:10,font:"inherit"}} /></label>
        <h3 style={{fontSize:11,marginTop:22}}>SEC filings</h3>
        {filings.length?filings.map((filing,i)=><article key={filing.url||i} style={{padding:"11px 0",borderTop:"1px solid #27312b"}}><b>{filing.company||filing.name||filing.ticker||"Issuer filing"} · {filing.form||"SEC filing"}</b><p style={{color:"#929d94",fontSize:10}}>{filing.filedAt||filing.filingDate||"Filing date unavailable"}</p><div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>{filing.url&&<a href={filing.url} target="_blank" rel="noreferrer" style={{color:"#c5f27b",fontSize:10}}>Open SEC filing ↗</a>}{filing.url&&<button type="button" onClick={()=>openEvidenceReview({url:filing.url,title:(filing.company||filing.name||filing.ticker||"Issuer filing")+" · "+(filing.form||"SEC filing"),source:"SEC"})} style={{background:"transparent",border:"1px solid #536244",color:"#c5f27b",padding:"5px 8px",fontSize:10}}>Review evidence</button>}</div></article>):<p style={{color:"#929d94",fontSize:11}}>No SEC filings returned. Add tracked companies to load issuer filings.</p>}
        <h3 style={{fontSize:11,marginTop:20}}>News discovery leads</h3>
        {items.length?items.map((item,i)=><article key={item.url||i} style={{padding:"11px 0",borderTop:"1px solid #27312b"}}><b>{item.title}</b><p style={{color:"#929d94",fontSize:10}}>{item.source} · {item.publishedAt}</p><div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"#c5f27b",fontSize:10}}>Review publisher ↗</a>}{item.url&&<button type="button" onClick={()=>openEvidenceReview({url:item.url,title:item.title,description:item.description,source:item.source})} style={{background:"transparent",border:"1px solid #536244",color:"#c5f27b",padding:"5px 8px",fontSize:10}}>Review evidence</button>}</div></article>):<p style={{color:"#929d94",fontSize:11}}>No news discovery items returned.</p>}
        {reviewSource&&<form onSubmit={saveEvidenceReview} style={{display:"grid",gap:10,border:"1px solid #536244",padding:14,marginTop:18,background:"#0d120f"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center"}}><b style={{fontSize:11}}>Evidence assessment</b><button type="button" onClick={()=>setReviewSource(null)} style={{background:"transparent",border:0,color:"#929d94"}}>Close</button></div>
          <b style={{fontSize:12}}>{reviewSource.title}</b><a href={reviewSource.url} target="_blank" rel="noreferrer" style={{color:"#c5f27b",fontSize:10,overflowWrap:"anywhere"}}>Open original source ↗</a>
          <label style={{display:"grid",gap:5,color:"#929d94",fontSize:10}}>Assessment<select value={reviewStatus} onChange={event=>setReviewStatus(event.target.value)} style={{background:"#0b100d",border:"1px solid #344039",color:"#eef2ec",padding:9}}><option value="confirmed">Confirmed</option><option value="challenged">Challenged</option><option value="unresolved">Unresolved</option></select></label>
          <label style={{display:"grid",gap:5,color:"#929d94",fontSize:10}}>Rationale / research notes<textarea value={reviewRationale} onChange={event=>setReviewRationale(event.target.value)} rows={3} maxLength={2000} placeholder="Explain what the source supports, contradicts or leaves unresolved…" style={{background:"#0b100d",border:"1px solid #344039",color:"#eef2ec",padding:9,font:"inherit",resize:"vertical"}} /></label>
          <button type="submit" disabled={reviewBusy||reviewLoading||!targetWallet.trim()} style={{justifySelf:"start",background:"#c5f27b",border:"1px solid #536244",color:"#10160b",padding:"8px 12px",fontWeight:750,fontSize:10,opacity:reviewBusy?0.6:1}}>{reviewBusy?"Saving…":"Save private review"}</button>
        </form>}
        {reviewMessage&&<p role="status" style={{color:"#c5f27b",fontSize:10}}>{reviewMessage}</p>}
        <section style={{borderTop:"1px solid #27312b",marginTop:20,paddingTop:16}}><div style={{display:"flex",justifyContent:"space-between",gap:10}}><b style={{fontSize:11}}>Saved private reviews</b><span style={{color:"#929d94",fontSize:10}}>{reviewLoading?"Loading…":cloudReviews.length+" reviews"}</span></div>
          {cloudReviews.length?cloudReviews.map(review=><article key={review.review_key+review.wallet_address} style={{padding:"10px 0",borderTop:"1px solid #27312b"}}><b style={{fontSize:11}}>{review.symbol} · {review.source_title}</b><p style={{color:"#929d94",fontSize:10}}>{review.status} · {review.reviewed_at||"Review saved"} · {review.wallet_address}</p>{review.rationale&&<p style={{color:"#c7d0c8",fontSize:11,whiteSpace:"pre-wrap"}}>{review.rationale}</p>}{review.source_url&&<a href={review.source_url} target="_blank" rel="noreferrer" style={{color:"#c5f27b",fontSize:10}}>Original source ↗</a>}</article>):<p style={{color:"#929d94",fontSize:11}}>No private evidence reviews are saved for this account yet. Enable Cloud Sync to begin.</p>}
        </section>
        <p style={{color:"#657168",fontSize:10,marginTop:18}}>SEC filings are primary-source records. News items are discovery leads and must be verified against the original publisher. Evidence reviews are private to the authenticated Cloud Sync wallet.</p>
      </section>}
      {mode==="connections"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Tracked company network</h2><span style={{color:"#c5f27b",fontSize:10}}>{saved.length} nodes</span></div>
        <p style={{color:"#929d94",fontSize:11}}>A registry-backed map of companies in your tracking universe. Each node is a verified Base token contract; no off-chain ownership or corporate relationship is inferred.</p>
        {saved.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,marginTop:18}}>{saved.map(company=><article key={company.address} style={{border:"1px solid #344039",padding:14,background:"#0d120f"}}><div style={{color:"#c5f27b",fontSize:9,letterSpacing:".1em"}}>BASE MAINNET NODE</div><b style={{display:"block",marginTop:8}}>{company.name}</b><div style={{color:"#929d94",fontSize:10}}>{company.symbol}</div><div style={{color:"#657168",fontSize:9,overflowWrap:"anywhere",marginTop:9}}>{company.address}</div><a href={"/portfolio?address="+encodeURIComponent(company.address)} style={{display:"inline-block",color:"#c5f27b",fontSize:10,marginTop:12}}>Inspect holdings ↗</a></article>)}</div>:<p style={{color:"#929d94",fontSize:11}}>Add companies in Watchlist to populate your tracked network.</p>}
      </section>}

      {mode==="settings"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Workspace data controls</h2>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,margin:"16px 0"}}>
          <article style={{border:"1px solid #344039",padding:14}}><small style={{color:"#929d94"}}>Saved companies</small><div style={{fontSize:24,marginTop:6}}>{saved.length}</div></article>
          <article style={{border:"1px solid #344039",padding:14}}><small style={{color:"#929d94"}}>Investigation notes</small><div style={{fontSize:24,marginTop:6}}>{notes.length}</div></article>
          <article style={{border:"1px solid #344039",padding:14}}><small style={{color:"#929d94"}}>Network</small><div style={{fontSize:14,marginTop:11}}>Base Mainnet · Read-only</div></article>
        </div>
        <p style={{color:"#929d94",fontSize:11}}>Saved companies and investigation notes are stored in this browser. Wallet connection is optional for public portfolio scans. Cloud Sync remains a separate authenticated feature.</p>
        <button onClick={clearLocalData} style={{...btn,background:"#2a1716",color:"#ed8d86",borderColor:"#7d3e39"}}>Clear browser workspace data</button>
        {settingsMessage&&<p role="status" style={{color:"#c5f27b",fontSize:11}}>{settingsMessage}</p>}
      </section>}

      <footer style={{borderTop:"1px solid #27312b",marginTop:34,paddingTop:16,color:"#657168",fontSize:10}}>Independent research context. Read-only. Informational only; not investment advice.</footer>
    </main>
  </div>;
}
