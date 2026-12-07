"use client";

import { useEffect, useState } from "react";
import BaseMark from "./BaseMark";
import Pagination from "./Pagination";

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
  const [theme,setTheme] = useState(() => { try { return localStorage.getItem("ppc:theme")==="dark"?"dark":"light"; } catch { return "light"; } });
  const [investigationPrompt,setInvestigationPrompt] = useState("Collate recent news and filings. Explain the likely business and equity implications, possible transmission to the token, counter-evidence, and what I should verify next.");
  const [investigationReport,setInvestigationReport] = useState(null);
  const [investigationBusy,setInvestigationBusy] = useState(false);
  const [investigationError,setInvestigationError] = useState("");
  const [targetWallet,setTargetWallet] = useState("");
  const [cloudReviews,setCloudReviews] = useState([]);
  const [reviewSource,setReviewSource] = useState(null);
  const [reviewStatus,setReviewStatus] = useState("unresolved");
  const [reviewRationale,setReviewRationale] = useState("");
  const [reviewBusy,setReviewBusy] = useState(false);
  const [reviewLoading,setReviewLoading] = useState(false);
  const [reviewMessage,setReviewMessage] = useState("");
  const [companiesPage,setCompaniesPage]=useState(1),[notesPage,setNotesPage]=useState(1),[issuerPage,setIssuerPage]=useState(1),[filingsPage,setFilingsPage]=useState(1),[reviewsPage,setReviewsPage]=useState(1);

  useEffect(() => {
    document.documentElement.dataset.theme=theme;
    try { localStorage.setItem("ppc:theme",theme); } catch {}\n    window.dispatchEvent(new Event("ppc:theme-changed"));
  },[theme]);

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

  async function runInvestigation(event) {
    event.preventDefault();
    const company=saved.find(item=>item.address===selectedAddress)||saved[0];
    if(!company){setInvestigationError("Add a company to Watchlist before starting an investigation.");return;}
    setInvestigationBusy(true);setInvestigationError("");setInvestigationReport(null);
    try{
      const response=await fetch("/api/investigations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({company:company.name||company.symbol,symbol:company.symbol,tokenAddress:company.address,question:investigationPrompt})});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||"The investigation agent could not complete this run.");
      setInvestigationReport(payload);
    }catch(error){setInvestigationError(error.message||"The investigation agent is unavailable.");}
    finally{setInvestigationBusy(false);}
  }

  const panel={background:"#ffffff",border:"1px solid #e3e8ef",padding:18,marginTop:14};
  const field={width:"100%",background:"#f5f7fa",border:"1px solid #d2dbe6",color:"#172235",padding:11,borderRadius:3,font:"inherit"};
  const btn={background:"#245bd6",border:"1px solid #c9d8f5",color:"#ffffff",padding:"9px 13px",fontWeight:750,fontSize:10,borderRadius:3,cursor:"pointer"};
  const selected=saved.find(x=>x.address===selectedAddress);

  const companyRows = saved.slice((companiesPage-1)*5,companiesPage*5).map(company => <div key={company.address} style={{display:"flex",flexDirection:"column",alignItems:"flex-start",gap:9,padding:"15px 0",borderTop:"1px solid #e3e8ef"}}>
    <div><b>{company.name||company.symbol}</b><div style={{color:"#64748b",fontSize:10}}>{company.symbol} · {company.address}</div></div>
    <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
      <a href={"/portfolio?tokenAddress="+encodeURIComponent(company.address)+"&symbol="+encodeURIComponent(company.symbol||"")} style={{display:"inline-flex",alignItems:"center",background:"#245bd6",border:"1px solid #245bd6",borderRadius:6,color:"#fff",padding:"7px 10px",fontSize:10,fontWeight:700,textDecoration:"none"}}>Open portfolio scanner ↗</a>
      {mode==="saved"&&<button onClick={()=>remove(company.address)} style={{background:"#fff",border:"1px solid #d2dbe6",borderRadius:6,color:"#526174",padding:"7px 10px",fontSize:10}}>Remove</button>}
      {mode==="dossiers"&&<button onClick={()=>selectCompany(company)} style={{background:"#edf3ff",border:"1px solid #c9d8f5",borderRadius:6,color:"#245bd6",padding:"7px 10px",fontSize:10}}>Open dossier</button>}
    </div>
  </div>);

  return <>

      <header style={{padding:"38px 0 20px"}}><div style={{fontSize:9,letterSpacing:".18em",color:"#245bd6",fontWeight:750,display:"flex",alignItems:"center",gap:6}}>{eyebrow}{/base/i.test(eyebrow||"")&&<BaseMark />}</div><h1 style={{fontSize:34,letterSpacing:"-.04em",fontWeight:600,margin:"8px 0"}}>{title}</h1><p style={{maxWidth:720,color:"#64748b",margin:0}}>{description}</p></header>
      {(mode==="signals"||mode==="research")&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Latest issuer developments</h2><span style={{color:"#245bd6",fontSize:10}}>{items.length} source items</span></div>
        <p style={{color:"#8794a6",fontSize:10}}>{status}</p>
        {<div className="signals-results-list" aria-live="polite">{items.length?items.slice((issuerPage-1)*5,issuerPage*5).map((item,i)=><article key={item.url||i} className="signals-result-row" style={{padding:"13px 0",borderTop:"1px solid #e3e8ef"}}><b>{item.title}</b><p style={{color:"#64748b",fontSize:11}}>{item.symbol||""} · {item.source||item.publisher||"External source"} · {item.publishedAt||"Date unavailable"}</p>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"#245bd6"}}>Review source ↗</a>}</article>):<p style={{color:"#64748b"}}>{saved.length?"No publisher items were returned for the tracked companies.":"Add companies in Watchlist to activate issuer-specific signals."}</p>}</div>}<Pagination total={items.length} page={issuerPage} pageSize={5} onChange={setIssuerPage}/>
      </section>}

      {mode==="saved"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0,color:"#245bd6"}}>Saved Companies</h2><span style={{color:"#245bd6",fontSize:10}}>{saved.length} tracked</span></div>
        {saved.length?companyRows:<p style={{color:"#64748b",fontSize:11}}>No companies tracked yet. Open Watchlist to search the verified Base registry. Additions appear here and in Money Train automatically.</p>}<Pagination total={saved.length} page={companiesPage} pageSize={5} onChange={setCompaniesPage}/>
        <p style={{fontSize:10,color:"#8794a6",marginTop:18}}>The canonical saved-company list is shared with Watchlist and Money Train in this browser.</p>
      </section>}

      {mode==="money-train"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0,color:"#245bd6"}}>Money Train · tracked universe</h2><span style={{color:"#245bd6",fontSize:10}}>{saved.length} companies</span></div>
        <p style={{color:"#64748b",fontSize:11}}>Every company added from Watchlist is mirrored here. This is a tracking queue, not a trade execution or performance ledger.</p>
        {saved.length?companyRows:<p style={{color:"#64748b",fontSize:11}}>Your Money Train is empty. Add a supported company in Watchlist to begin tracking.</p>}<Pagination total={saved.length} page={companiesPage} pageSize={5} onChange={setCompaniesPage}/>
        <a href="/watchlist" style={{display:"inline-block",marginTop:16,color:"#245bd6",fontSize:11}}>Add companies ↗</a>
      </section>}

      {mode==="investigations"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Investigation notebook</h2>
        {saved.length?<form onSubmit={saveNote} style={{display:"grid",gap:10,margin:"14px 0 20px"}}>
          <label style={{color:"#64748b",fontSize:10}}>Company</label>
          <select value={selectedAddress||saved[0].address} onChange={e=>setSelectedAddress(e.target.value)} style={field}>{saved.map(x=><option key={x.address} value={x.address}>{x.name} ({x.symbol})</option>)}</select>
          <label style={{color:"#64748b",fontSize:10}}>Research note / open question</label>
          <textarea value={noteDraft} onChange={e=>setNoteDraft(e.target.value)} required rows={4} maxLength={2000} placeholder="Record a thesis question, risk to verify, or follow-up task…" style={{...field,resize:"vertical"}}/>
          <button type="submit" disabled={!noteDraft.trim()} style={{...btn,justifySelf:"start",opacity:noteDraft.trim()?1:.5}}>Save investigation note</button>
        </form>:<p style={{color:"#64748b",fontSize:11}}>Add a company in Watchlist before opening an investigation.</p>}
        {notes.length?notes.slice((notesPage-1)*5,notesPage*5).map(note=><article key={note.id} style={{padding:"14px 0",borderTop:"1px solid #e3e8ef"}}><div style={{display:"flex",justifyContent:"space-between",gap:10}}><b>{note.name} · {note.symbol}</b><button onClick={()=>deleteNote(note.id)} style={{background:"transparent",border:0,color:"#ed8d86",fontSize:10}}>Delete</button></div><p style={{whiteSpace:"pre-wrap",color:"#34445c",fontSize:12}}>{note.body}</p><small style={{color:"#8794a6"}}>{new Date(note.createdAt).toLocaleString()}</small></article>):<p style={{color:"#64748b",fontSize:11}}>No investigation notes yet.</p>}<Pagination total={notes.length} page={notesPage} pageSize={5} onChange={setNotesPage}/>
        <p style={{color:"#8794a6",fontSize:10}}>Notes are stored locally in this browser. They are not uploaded to Cloud Sync.</p>
      </section>}

      {mode==="investigations"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",color:"#245bd6",margin:0}}>AI research agent</h2><span style={{color:"#64748b",fontSize:10}}>Source-grounded · Human verification required</span></div>
        <p style={{color:"#64748b",fontSize:11,lineHeight:1.7}}>Ask the agent to collate recent publisher coverage and SEC filings, assess potential issuer and token implications, surface counter-evidence, and prepare the next verification steps. It must distinguish evidence from interpretation.</p>
        {saved.length?<form onSubmit={runInvestigation} style={{display:"grid",gap:10,marginTop:14}}>
          <label style={{display:"grid",gap:6,color:"#64748b",fontSize:10}}>Tracked company
            <select value={selectedAddress||saved[0].address} onChange={event=>{setSelectedAddress(event.target.value);setInvestigationReport(null);}} style={field}>{saved.map(company=><option key={company.address} value={company.address}>{company.name} ({company.symbol})</option>)}</select>
          </label>
          <label style={{display:"grid",gap:6,color:"#64748b",fontSize:10}}>Investigation prompt
            <textarea value={investigationPrompt} onChange={event=>setInvestigationPrompt(event.target.value)} rows={4} maxLength={2000} style={{...field,resize:"vertical"}}/>
          </label>
          <button type="submit" disabled={investigationBusy||!investigationPrompt.trim()} style={{...btn,justifySelf:"start",opacity:investigationBusy?0.6:1}}>{investigationBusy?"Researching sources…":"Run AI investigation →"}</button>
        </form>:<p style={{color:"#64748b",fontSize:11}}>Add a company in Watchlist to activate the research agent.</p>}
        {investigationError&&<p role="alert" style={{background:"#fff5f5",border:"1px solid #f0c5c8",color:"#b93845",padding:10,fontSize:11}}>{investigationError}</p>}
        {investigationReport&&<article style={{marginTop:18,border:"1px solid #d2dbe6",borderRadius:8,padding:15,background:"#fbfcff"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",color:"#64748b",fontSize:10}}><b style={{color:"#245bd6"}}>INVESTIGATION BRIEF</b><span>{investigationReport.generatedAt?new Date(investigationReport.generatedAt).toLocaleString():"Just generated"} · {investigationReport.model||"AI analyst"}</span></div>
          <div style={{whiteSpace:"pre-wrap",fontSize:12,lineHeight:1.8,color:"#26364c",marginTop:12}}>{investigationReport.analysis}</div>
          <h3 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",color:"#245bd6",marginTop:18}}>Publisher sources</h3>
          {investigationReport.sources?.length?investigationReport.sources.map((source,index)=><div key={source.url||index} style={{padding:"9px 0",borderTop:"1px solid #e3e8ef"}}><a href={source.url} target="_blank" rel="noreferrer" style={{color:"#245bd6",fontSize:11,fontWeight:650}}>{source.title} ↗</a><div style={{fontSize:10,color:"#64748b",marginTop:3}}>{source.publisher} · {source.publishedAt||"Date unavailable"}</div></div>):<p style={{fontSize:11,color:"#64748b"}}>No publisher articles were included in this run.</p>}
          {investigationReport.filings?.length>0&&<><h3 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",color:"#245bd6",marginTop:16}}>SEC filings</h3>{investigationReport.filings.map((filing,index)=><div key={filing.url||index} style={{padding:"8px 0",borderTop:"1px solid #e3e8ef"}}><a href={filing.url} target="_blank" rel="noreferrer" style={{color:"#245bd6",fontSize:11}}>{filing.title} ↗</a><div style={{fontSize:10,color:"#64748b"}}>{filing.form} · {filing.filedAt||"Date unavailable"}</div></div>)}</>}
          <p style={{fontSize:10,color:"#8794a6",marginTop:14}}>Research is a starting point, not a verified conclusion. Review the linked originals. No historical event-study data is currently supplied, so historical stock/token impact must not be inferred.</p>
        </article>}
      </section>}
      {mode==="dossiers"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Tracked company dossiers</h2>
        {saved.length?companyRows:<p style={{color:"#64748b",fontSize:11}}>Add a company to Watchlist to create its dossier.</p>}<Pagination total={saved.length} page={companiesPage} pageSize={5} onChange={setCompaniesPage}/>
        {selected&&<div style={{marginTop:22,paddingTop:18,borderTop:"1px solid #e3e8ef"}}>
          <div style={{color:"#245bd6",fontSize:10,letterSpacing:".12em"}}>SELECTED DOSSIER</div><h3 style={{fontSize:20,margin:"7px 0"}}>{selected.name} <span style={{color:"#64748b",fontSize:12}}>{selected.symbol}</span></h3><div style={{color:"#64748b",fontSize:10,overflowWrap:"anywhere"}}>{selected.address}</div><p style={{color:"#64748b",fontSize:10}}>{status}</p>
          <h4 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",marginTop:20}}>Issuer developments</h4>
          {items.length?items.slice((issuerPage-1)*5,issuerPage*5).map((item,i)=><article key={item.url||i} style={{padding:"10px 0",borderTop:"1px solid #e3e8ef"}}><b>{item.title}</b><p style={{color:"#64748b",fontSize:10}}>{item.source} · {item.publishedAt}</p>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"#245bd6",fontSize:10}}>Original source ↗</a>}</article>):<p style={{color:"#64748b",fontSize:11}}>No issuer news returned for this company.</p>}<Pagination total={items.length} page={issuerPage} pageSize={5} onChange={setIssuerPage}/>
        </div>}
      </section>}

      {mode==="evidence"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Primary-source evidence register</h2><p style={{color:"#64748b",fontSize:10}}>{status}</p>
        <p style={{color:"#64748b",fontSize:11}}>Review an SEC filing or publisher source and save your assessment privately to the connected Cloud Sync account.</p>
        <label style={{display:"grid",gap:6,maxWidth:520,color:"#64748b",fontSize:10,marginTop:14}}>Tracked company<select value={selectedAddress} onChange={event=>{const company=saved.find(item=>item.address===event.target.value);if(company)selectCompany(company);}} style={{background:"#f5f7fa",border:"1px solid #d2dbe6",color:"#172235",padding:10}}>{saved.map(company=><option key={company.address} value={company.address}>{company.name} ({company.symbol})</option>)}</select></label>
        <label style={{display:"grid",gap:6,maxWidth:520,color:"#64748b",fontSize:10,marginTop:14}}>Wallet address this evidence relates to<input value={targetWallet} onChange={event=>setTargetWallet(event.target.value)} placeholder="0x…" spellCheck="false" style={{background:"#f5f7fa",border:"1px solid #d2dbe6",color:"#172235",padding:10,font:"inherit"}} /></label>
        <h3 style={{fontSize:11,marginTop:22}}>SEC filings</h3>
        {filings.length?filings.slice((filingsPage-1)*5,filingsPage*5).map((filing,i)=><article key={filing.url||i} style={{padding:"11px 0",borderTop:"1px solid #e3e8ef"}}><b>{filing.company||filing.name||filing.ticker||"Issuer filing"} · {filing.form||"SEC filing"}</b><p style={{color:"#64748b",fontSize:10}}>{filing.filedAt||filing.filingDate||"Filing date unavailable"}</p><div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>{filing.url&&<a href={filing.url} target="_blank" rel="noreferrer" style={{color:"#245bd6",fontSize:10}}>Open SEC filing ↗</a>}{filing.url&&<button type="button" onClick={()=>openEvidenceReview({url:filing.url,title:(filing.company||filing.name||filing.ticker||"Issuer filing")+" · "+(filing.form||"SEC filing"),source:"SEC"})} style={{background:"transparent",border:"1px solid #c9d8f5",color:"#245bd6",padding:"5px 8px",fontSize:10}}>Review evidence</button>}</div></article>):<p style={{color:"#64748b",fontSize:11}}>No SEC filings returned. Add tracked companies to load issuer filings.</p>}<Pagination total={filings.length} page={filingsPage} pageSize={5} onChange={setFilingsPage}/>
        <h3 style={{fontSize:11,marginTop:20}}>News discovery leads</h3>
        {items.length?items.slice((issuerPage-1)*5,issuerPage*5).map((item,i)=><article key={item.url||i} style={{padding:"11px 0",borderTop:"1px solid #e3e8ef"}}><b>{item.title}</b><p style={{color:"#64748b",fontSize:10}}>{item.source} · {item.publishedAt}</p><div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"#245bd6",fontSize:10}}>Review publisher ↗</a>}{item.url&&<button type="button" onClick={()=>openEvidenceReview({url:item.url,title:item.title,description:item.description,source:item.source})} style={{background:"transparent",border:"1px solid #c9d8f5",color:"#245bd6",padding:"5px 8px",fontSize:10}}>Review evidence</button>}</div></article>):<p style={{color:"#64748b",fontSize:11}}>No news discovery items returned.</p>}<Pagination total={items.length} page={issuerPage} pageSize={5} onChange={setIssuerPage}/>
        {reviewSource&&<form onSubmit={saveEvidenceReview} style={{display:"grid",gap:10,border:"1px solid #c9d8f5",padding:14,marginTop:18,background:"#f7f9fc"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center"}}><b style={{fontSize:11}}>Evidence assessment</b><button type="button" onClick={()=>setReviewSource(null)} style={{background:"transparent",border:0,color:"#64748b"}}>Close</button></div>
          <b style={{fontSize:12}}>{reviewSource.title}</b><a href={reviewSource.url} target="_blank" rel="noreferrer" style={{color:"#245bd6",fontSize:10,overflowWrap:"anywhere"}}>Open original source ↗</a>
          <label style={{display:"grid",gap:5,color:"#64748b",fontSize:10}}>Assessment<select value={reviewStatus} onChange={event=>setReviewStatus(event.target.value)} style={{background:"#f5f7fa",border:"1px solid #d2dbe6",color:"#172235",padding:9}}><option value="confirmed">Confirmed</option><option value="challenged">Challenged</option><option value="unresolved">Unresolved</option></select></label>
          <label style={{display:"grid",gap:5,color:"#64748b",fontSize:10}}>Rationale / research notes<textarea value={reviewRationale} onChange={event=>setReviewRationale(event.target.value)} rows={3} maxLength={2000} placeholder="Explain what the source supports, contradicts or leaves unresolved…" style={{background:"#f5f7fa",border:"1px solid #d2dbe6",color:"#172235",padding:9,font:"inherit",resize:"vertical"}} /></label>
          <button type="submit" disabled={reviewBusy||reviewLoading||!targetWallet.trim()} style={{justifySelf:"start",background:"#245bd6",border:"1px solid #c9d8f5",color:"#ffffff",padding:"8px 12px",fontWeight:750,fontSize:10,opacity:reviewBusy?0.6:1}}>{reviewBusy?"Saving…":"Save private review"}</button>
        </form>}
        {reviewMessage&&<p role="status" style={{color:"#245bd6",fontSize:10}}>{reviewMessage}</p>}
        <section style={{borderTop:"1px solid #e3e8ef",marginTop:20,paddingTop:16}}><div style={{display:"flex",justifyContent:"space-between",gap:10}}><b style={{fontSize:11}}>Saved private reviews</b><span style={{color:"#64748b",fontSize:10}}>{reviewLoading?"Loading…":cloudReviews.length+" reviews"}</span></div>
          {cloudReviews.length?cloudReviews.slice((reviewsPage-1)*5,reviewsPage*5).map(review=><article key={review.review_key+review.wallet_address} style={{padding:"10px 0",borderTop:"1px solid #e3e8ef"}}><b style={{fontSize:11}}>{review.symbol} · {review.source_title}</b><p style={{color:"#64748b",fontSize:10}}>{review.status} · {review.reviewed_at||"Review saved"} · {review.wallet_address}</p>{review.rationale&&<p style={{color:"#34445c",fontSize:11,whiteSpace:"pre-wrap"}}>{review.rationale}</p>}{review.source_url&&<a href={review.source_url} target="_blank" rel="noreferrer" style={{color:"#245bd6",fontSize:10}}>Original source ↗</a>}</article>):<p style={{color:"#64748b",fontSize:11}}>No private evidence reviews are saved for this account yet. Enable Cloud Sync to begin.</p>}<Pagination total={cloudReviews.length} page={reviewsPage} pageSize={5} onChange={setReviewsPage}/>
        </section>
        <p style={{color:"#8794a6",fontSize:10,marginTop:18}}>SEC filings are primary-source records. News items are discovery leads and must be verified against the original publisher. Evidence reviews are private to the authenticated Cloud Sync wallet.</p>
      </section>}
      {mode==="connections"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",color:"#245bd6"}}>Token contract registry</h2><span style={{color:"#245bd6",fontSize:10}}>{saved.length} nodes</span></div>
        <p style={{color:"#64748b",fontSize:11}}>This section currently lists verified Base token contracts saved to your workspace. It does not yet map wallet-holder addresses or on-chain ownership relationships. A holder graph requires indexed transfer and balance data; none is being inferred here.</p>
        {saved.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,marginTop:18}}>{saved.slice((companiesPage-1)*5,companiesPage*5).map(company=><article key={company.address} style={{border:"1px solid #d2dbe6",padding:14,background:"#f7f9fc"}}><div style={{color:"#245bd6",fontSize:9,letterSpacing:".1em"}}>VERIFIED TOKEN CONTRACT</div><b style={{display:"block",marginTop:8}}>{company.name}</b><div style={{color:"#64748b",fontSize:10}}>{company.symbol}</div><div style={{color:"#8794a6",fontSize:9,overflowWrap:"anywhere",marginTop:9}}>{company.address}</div><a href={"/portfolio"} style={{display:"inline-block",color:"#245bd6",fontSize:10,marginTop:12}}>Inspect contract in portfolio ↗</a></article>)}</div>:<p style={{color:"#64748b",fontSize:11}}>Add companies in Watchlist to populate this token registry.</p>}<Pagination total={saved.length} page={companiesPage} pageSize={5} onChange={setCompaniesPage}/>
      </section>}

      {mode==="settings"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Workspace data controls</h2>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,margin:"16px 0"}}>
          <article style={{border:"1px solid #d2dbe6",padding:14}}><small style={{color:"#64748b"}}>Saved companies</small><div style={{fontSize:24,marginTop:6}}>{saved.length}</div></article>
          <article style={{border:"1px solid #d2dbe6",padding:14}}><small style={{color:"#64748b"}}>Investigation notes</small><div style={{fontSize:24,marginTop:6}}>{notes.length}</div></article>
          <article style={{border:"1px solid #d2dbe6",padding:14}}><small style={{color:"#64748b"}}>Network</small><div style={{fontSize:14,marginTop:11,display:"flex",alignItems:"center",gap:6}}><BaseMark/> Base Mainnet · Read-only</div></article>
        </div>
        <p style={{color:"#64748b",fontSize:11,lineHeight:1.7}}>Saved companies and investigation notes are stored in this browser. Wallet connection is optional for public portfolio scans. Cloud Sync remains a separate authenticated feature.</p>
        <h3 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",color:"#245bd6",margin:"22px 0 10px"}}>Workspace configuration</h3>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10}}>
          <article className="settings-config-card" style={{border:"1px solid #e3e8ef",borderRadius:7,padding:13,background:"#fff"}}><b style={{fontSize:11}}>Appearance</b><p style={{fontSize:10,color:"#64748b",margin:"6px 0 10px"}}>Choose the interface theme for this browser.</p><div className="theme-switch" role="group" aria-label="Appearance theme"><button type="button" aria-pressed={theme==="light"} className={theme==="light"?"selected":""} onClick={()=>setTheme("light")}>Light</button><button type="button" aria-pressed={theme==="dark"} className={theme==="dark"?"selected":""} onClick={()=>setTheme("dark")}>Dark</button></div></article>
          <article style={{border:"1px solid #e3e8ef",borderRadius:7,padding:13,background:"#fff"}}><b style={{fontSize:11}}>Network access</b><p style={{fontSize:10,color:"#64748b",margin:"6px 0 0",display:"flex",alignItems:"center",gap:6}}><BaseMark/> Base Mainnet · read-only contract and balance reads</p></article>
          <article style={{border:"1px solid #e3e8ef",borderRadius:7,padding:13,background:"#fff"}}><b style={{fontSize:11}}>Research sources</b><p style={{fontSize:10,color:"#64748b",margin:"6px 0 0"}}>SEC EDGAR filings and external publisher discovery feeds</p></article>
          <article style={{border:"1px solid #e3e8ef",borderRadius:7,padding:13,background:"#fff"}}><b style={{fontSize:11}}>Private sync</b><p style={{fontSize:10,color:"#64748b",margin:"6px 0 0"}}>Optional wallet-authenticated Cloud Sync. Manage sign-in from the top bar.</p></article>
          <article style={{border:"1px solid #e3e8ef",borderRadius:7,padding:13,background:"#fff"}}><b style={{fontSize:11}}>Local workspace data</b><p style={{fontSize:10,color:"#64748b",margin:"6px 0 0"}}>{saved.length} saved companies and {notes.length} investigation notes in this browser</p></article>
        </div>
        <button onClick={clearLocalData} style={{...btn,background:"#fff1f1",color:"#b93845",borderColor:"#efc5ca",marginTop:16}}>Clear browser workspace data</button>
        {settingsMessage&&<p role="status" style={{color:"#245bd6",fontSize:11}}>{settingsMessage}</p>}
      </section>}

      <footer style={{borderTop:"1px solid #e3e8ef",marginTop:34,paddingTop:16,color:"#8794a6",fontSize:10}}>Independent research context. Read-only. Informational only; not investment advice.</footer>
  </>;
}
