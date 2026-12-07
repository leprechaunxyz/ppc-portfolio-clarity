"use client";

import { useEffect, useState } from "react";

const field = { width:"100%", background:"#f5f7fa", border:"1px solid #d2dbe6", color:"#172235", padding:11, borderRadius:8, font:"inherit" };
const button = { background:"#245bd6", border:"1px solid #245bd6", color:"#fff", padding:"10px 15px", fontWeight:750, fontSize:10, borderRadius:7 };

export default function InvestigationChat({ companies = [], initialAddress = "" }) {
  const [address,setAddress] = useState(initialAddress || companies[0]?.address || "");
  const [draft,setDraft] = useState("");
  const [messages,setMessages] = useState([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [agentConfigured,setAgentConfigured] = useState(null);
  const [agentModel,setAgentModel] = useState("");
  const [loadedAddress,setLoadedAddress] = useState("");
  useEffect(()=>{ if(!companies.some(company=>company.address===address)) setAddress(companies[0]?.address||""); },[companies,address]);
  useEffect(()=>{
    let active=true;
    fetch("/api/investigations",{cache:"no-store"}).then(response=>response.json()).then(payload=>{
      if(!active)return;
      setAgentConfigured(payload.configured===true);
      setAgentModel(payload.model||"");
    }).catch(()=>{if(active)setAgentConfigured(false);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!address){setMessages([]);setLoadedAddress("");return;}
    setLoadedAddress("");
    try{
      const stored=JSON.parse(localStorage.getItem("ppc:investigation-chat:"+address.toLowerCase())||"[]");
      setMessages(Array.isArray(stored)?stored.slice(-50):[]);
    }catch{setMessages([]);}
    setLoadedAddress(address);
  },[address]);
  useEffect(()=>{
    if(!address||loadedAddress!==address)return;
    try{localStorage.setItem("ppc:investigation-chat:"+address.toLowerCase(),JSON.stringify(messages.slice(-50)));}catch{}
  },[address,messages,loadedAddress]);
  function changeCompany(value){setAddress(value);setLoadedAddress("");setMessages([]);setError("");}
  async function send(event){
    event.preventDefault();
    const company=companies.find(item=>item.address===address);
    const question=draft.trim();
    if(!company||!question||busy)return;
    const history=messages.slice(-10);
    setMessages(current=>[...current,{role:"user",content:question}]);
    setDraft("");setBusy(true);setError("");
    try{
      const response=await fetch("/api/investigations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({company:company.name||company.symbol,symbol:company.symbol,tokenAddress:company.address,question,history})});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||"The investigation agent could not complete this response.");
      setMessages(current=>[...current,{role:"assistant",content:payload.analysis||"No analysis was returned.",sources:payload.sources||[],filings:payload.filings||[],generatedAt:payload.generatedAt,model:payload.model}]);
    }catch(cause){setError(cause.message||"The research assistant is unavailable.");}
    finally{setBusy(false);}
  }
  return <section style={{background:"#fff",border:"1px solid #e3e8ef",marginTop:14,overflow:"hidden"}}>
    <header style={{padding:"18px 20px",borderBottom:"1px solid #e3e8ef",display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
      <div><div style={{fontSize:9,letterSpacing:".15em",color:"#245bd6",fontWeight:800}}>PPC RESEARCH ASSISTANT</div><h2 style={{fontSize:17,margin:"5px 0 2px"}}>Investigate a company</h2><p style={{fontSize:10,color:"#64748b",margin:0}}>Ask follow-up questions grounded in issuer news and SEC filings</p></div>
      <span style={{fontSize:9,color:agentConfigured===false?"#a64b36":"#64748b",border:"1px solid "+(agentConfigured===false?"#efc7bd":"#d2dbe6"),background:agentConfigured===false?"#fff5f1":"#fff",padding:"6px 9px",borderRadius:20}}>{agentConfigured===null?"Checking AI agent…":agentConfigured?"AI ready · "+agentModel:"AI setup required"}</span>
    </header>
    <div style={{padding:"14px 20px",borderBottom:"1px solid #e3e8ef",background:"#f7f9fc"}}>
      <label style={{display:"grid",gap:6,maxWidth:460,fontSize:10,color:"#526174",fontWeight:700}}>CHAT ABOUT
        <select value={address} onChange={event=>changeCompany(event.target.value)} style={field}>{companies.map(company=><option key={company.address} value={company.address}>{company.name} ({company.symbol})</option>)}</select>
      </label>
    </div>
    {agentConfigured===false&&<p role="status" style={{margin:0,padding:"11px 20px",background:"#fff5f1",borderBottom:"1px solid #efc7bd",color:"#994b39",fontSize:10,lineHeight:1.6}}>The chat workspace is ready, but AI responses are offline until the preview Worker has the <b>OPENAI_API_KEY</b> secret. Conversation history is saved locally by selected stock.</p>}
    <div aria-live="polite" style={{padding:"18px 20px",minHeight:250,maxHeight:560,overflowY:"auto",display:"grid",gap:14}}>
      {!companies.length?<p style={{padding:25,textAlign:"center",color:"#64748b",fontSize:11}}>Add a company to Watchlist before starting a conversation.</p>:!messages.length?<div style={{padding:"28px 10px",textAlign:"center"}}><div style={{fontSize:25,color:"#245bd6",marginBottom:8}}>✳</div><b style={{fontSize:13}}>What would you like to understand?</b><p style={{fontSize:11,color:"#64748b",maxWidth:460,margin:"7px auto 14px",lineHeight:1.7}}>Ask about recent developments, financial disclosures, business risks, potential equity implications or what evidence to verify next.</p><div style={{display:"flex",justifyContent:"center",gap:7,flexWrap:"wrap"}}>{["Summarize the latest material news","What are the biggest risks?","Explain the latest SEC filing"].map(prompt=><button key={prompt} type="button" onClick={()=>setDraft(prompt)} style={{background:"#fff",border:"1px solid #d2dbe6",borderRadius:18,padding:"7px 10px",fontSize:9,color:"#245bd6"}}>{prompt}</button>)}</div></div>:messages.map((message,index)=><article key={index} style={{justifySelf:message.role==="user"?"end":"stretch",width:message.role==="user"?"min(88%,620px)":"100%",maxWidth:760,background:message.role==="user"?"#edf3ff":"#fff",border:"1px solid "+(message.role==="user"?"#c9d8f5":"#e3e8ef"),borderRadius:10,padding:"12px 14px"}}>
        <div style={{fontSize:9,letterSpacing:".1em",fontWeight:800,color:message.role==="user"?"#245bd6":"#526174",marginBottom:7}}>{message.role==="user"?"YOU":"PPC RESEARCH ASSISTANT"}</div>
        <div style={{fontSize:11,lineHeight:1.8,whiteSpace:"pre-wrap",color:"#26364c"}}>{message.content}</div>
        {message.sources?.length>0&&<div style={{borderTop:"1px solid #e3e8ef",marginTop:12,paddingTop:8}}><b style={{fontSize:9,color:"#245bd6",letterSpacing:".1em"}}>SOURCES</b>{message.sources.map((source,i)=><div key={source.url||i} style={{padding:"6px 0"}}><a href={source.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"#245bd6",fontWeight:650}}>{source.title} ↗</a><small style={{display:"block",fontSize:9,color:"#718096"}}>{source.publisher||"External source"} · {source.publishedAt||"Date unavailable"}</small></div>)}</div>}
        {message.filings?.length>0&&<div style={{borderTop:"1px solid #e3e8ef",marginTop:8,paddingTop:8}}><b style={{fontSize:9,color:"#245bd6",letterSpacing:".1em"}}>SEC FILINGS</b>{message.filings.map((filing,i)=><div key={filing.url||i} style={{padding:"5px 0"}}><a href={filing.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"#245bd6"}}>{filing.title} ↗</a></div>)}</div>}
        {message.role==="assistant"&&<small style={{display:"block",marginTop:9,color:"#8794a6",fontSize:9}}>{message.generatedAt?new Date(message.generatedAt).toLocaleString():""} · {message.model||"AI analyst"}</small>}
      </article>)}
      {busy&&<div style={{fontSize:10,color:"#64748b",padding:"8px 4px"}}>Reviewing current issuer sources and preparing a response…</div>}
    </div>
    {error&&<p role="alert" style={{margin:"0 20px 12px",background:"#fff5f5",border:"1px solid #f0c5c8",color:"#b93845",padding:10,fontSize:10}}>{error}</p>}
    <form onSubmit={send} style={{borderTop:"1px solid #e3e8ef",padding:14,display:"grid",gap:9,background:"#fff"}}>
      <textarea aria-label="Message the research assistant" value={draft} onChange={event=>setDraft(event.target.value)} rows={3} maxLength={2000} placeholder="Ask a question about this company…" style={{...field,resize:"vertical"}}/>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><small style={{fontSize:9,color:"#8794a6"}}>Answers use current source discovery; verify original documents. No buy/sell recommendations.</small><button type="submit" disabled={!companies.length||busy||!draft.trim()} style={{...button,opacity:!companies.length||busy||!draft.trim()?0.55:1}}>{busy?"Researching…":"Send message →"}</button></div>
    </form>
  </section>;
}
