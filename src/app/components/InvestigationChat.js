"use client";

import { useEffect, useRef, useState } from "react";

const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bdA02913";
const field = { width:"100%", background:"#f5f7fa", border:"1px solid #d2dbe6", color:"#172235", padding:11, borderRadius:8, font:"inherit" };
const button = { background:"#245bd6", border:"1px solid #245bd6", color:"#fff", padding:"10px 15px", fontWeight:750, fontSize:10, borderRadius:7 };

function parseUnits(value, decimals) {
  const text = String(value || "").trim();
  if (!/^\d+(?:\.\d+)?$/.test(text)) throw new Error("Enter a valid positive USDC amount.");
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals) throw new Error("The amount has too many decimal places for USDC.");
  const raw = BigInt(whole) * (10n ** BigInt(decimals)) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
  if (raw <= 0n) throw new Error("Trade amount must be greater than zero.");
  return raw.toString();
}

function formatUnits(raw, decimals, maxDigits = 6) {
  try {
    const value = BigInt(raw);
    const base = 10n ** BigInt(decimals);
    const whole = (value / base).toString();
    const fraction = (value % base).toString().padStart(decimals, "0").replace(/0+$/, "").slice(0, maxDigits);
    return whole + (fraction ? "." + fraction : "");
  } catch { return "—"; }
}

function shortAddress(value) {
  return value ? value.slice(0, 6) + "…" + value.slice(-4) : "—";
}

export default function InvestigationChat({ companies = [], initialAddress = "" }) {
  const [address,setAddress] = useState(initialAddress || companies[0]?.address || "");
  const [registry,setRegistry] = useState(companies);
  const [companySearch,setCompanySearch] = useState(companies.find(item=>item.address===initialAddress)?.name || companies[0]?.name || "");
  const [draft,setDraft] = useState("");
  const [messages,setMessages] = useState([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [agentConfigured,setAgentConfigured] = useState(null);
  const [agentModel,setAgentModel] = useState("");
  const [loadedAddress,setLoadedAddress] = useState("");
  const [walletAddress,setWalletAddress] = useState("");
  const [tradeAttested,setTradeAttested] = useState(false);
  const [routingStatus,setRoutingStatus] = useState(null);
  const [tradeQuotes,setTradeQuotes] = useState({});
  const [tradeQuoteBusy,setTradeQuoteBusy] = useState({});
  const [tradeQuoteErrors,setTradeQuoteErrors] = useState({});
  const bottomRef = useRef(null);

  useEffect(()=>{
    bottomRef.current?.scrollIntoView({behavior:"smooth",block:"end"});
  },[messages,busy]);

  useEffect(()=>{
    let active=true;
    fetch("/api/assets",{cache:"no-store"}).then(response=>response.ok?response.json():Promise.reject(new Error("Asset registry unavailable"))).then(payload=>{
      if(!active)return;
      const tokens=Array.isArray(payload.tokens)?payload.tokens:[];
      const normalized=tokens.filter(token=>/^0x[a-fA-F0-9]{40}$/.test(token.address||"")).map(token=>({address:token.address,name:token.name||token.symbol,symbol:token.symbol,decimals:Number(token.decimals)}));
      setRegistry(normalized);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  const availableCompanies=registry.length?registry:companies;
  useEffect(()=>{ if(address&&!availableCompanies.some(company=>company.address===address)) setAddress(""); },[availableCompanies,address]);
  useEffect(()=>{
    let active=true;
    fetch("/api/investigations",{cache:"no-store"}).then(response=>response.json()).then(payload=>{
      if(!active)return;
      setAgentConfigured(payload.configured===true);
      setAgentModel(payload.model||"");
    }).catch(()=>{if(active)setAgentConfigured(false);});
    fetch("/api/trade-quote",{cache:"no-store"}).then(response=>response.json()).then(payload=>{if(active)setRoutingStatus(payload);}).catch(()=>{if(active)setRoutingStatus(null);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    let unsubscribe;
    import("../../appkit.js").then(({appKit})=>{
      if(!active)return;
      try{unsubscribe=appKit.subscribeAccount(state=>setWalletAddress(state?.isConnected&&state?.address?state.address:""));}catch{}
    }).catch(()=>{});
    return ()=>{active=false;if(typeof unsubscribe==="function")unsubscribe();};
  },[]);
  useEffect(()=>{
    setTradeQuotes({});
    setTradeQuoteBusy({});
    setTradeQuoteErrors({});
    setTradeAttested(false);
  },[walletAddress]);
  const conversationKey=address?address.toLowerCase():"general";
  useEffect(()=>{
    setLoadedAddress("");
    try{
      const stored=JSON.parse(localStorage.getItem("ppc:investigation-chat:"+conversationKey)||"[]");
      setMessages(Array.isArray(stored)?stored.slice(-50):[]);
    }catch{setMessages([]);}
    setLoadedAddress(conversationKey);
  },[conversationKey]);
  useEffect(()=>{
    if(loadedAddress!==conversationKey)return;
    try{localStorage.setItem("ppc:investigation-chat:"+conversationKey,JSON.stringify(messages.slice(-50)));}catch{}
  },[conversationKey,messages,loadedAddress]);

  const selectedCompany=availableCompanies.find(item=>item.address===address);
  function changeCompany(value){
    const company=availableCompanies.find(item=>item.address===value);
    setAddress(value);
    setCompanySearch(company?.name||company?.symbol||"");
    setLoadedAddress("");setMessages([]);setError("");setTradeQuotes({});setTradeQuoteErrors({});setTradeAttested(false);
  }
  function updateCompanySearch(value){
    setCompanySearch(value);
    const normalized=value.trim().toLowerCase();
    const match=availableCompanies.find(item=>[item.name,item.symbol].some(part=>String(part||"").toLowerCase()===normalized));
    setAddress(match?.address||"");
    if(match){setLoadedAddress("");setTradeQuotes({});setTradeQuoteErrors({});setTradeAttested(false);}
  }

  function canRequestTradeQuote(intent) {
    return Boolean(
      intent?.kind==="prepare_trade" &&
      intent.side==="buy" &&
      intent.spendTokenSymbol==="USDC" &&
      ["USD","USDC"].includes(String(intent.amount?.denomination||"").toUpperCase()) &&
      intent.resolvedAsset?.address &&
      walletAddress &&
      tradeAttested &&
      routingStatus?.tradingEnabled===true
    );
  }

  async function requestTradeQuote(messageIndex,intent) {
    setTradeQuoteErrors(current=>({...current,[messageIndex]:""}));
    setTradeQuoteBusy(current=>({...current,[messageIndex]:true}));
    setTradeQuotes(current=>({...current,[messageIndex]:null}));
    try {
      if(!walletAddress)throw new Error("Connect your wallet before requesting a DEX route.");
      if(!tradeAttested)throw new Error("Confirm the issuer eligibility attestation first.");
      if(routingStatus?.tradingEnabled!==true)throw new Error("Live routing is disabled until the 0x API key and issuer eligibility policy are configured.");
      if(intent.side!=="buy"||intent.spendTokenSymbol!=="USDC")throw new Error("The first AI route-preview flow supports buys funded with native USDC on Base. Use the Trade workspace for other trade types.");
      const amount=intent.amount;
      if(!amount||!["USD","USDC"].includes(String(amount.denomination||"").toUpperCase()))throw new Error("Specify a USD or USDC buy amount.");
      const sellAmount=parseUnits(amount.value,6);
      const assetAddress=String(intent.resolvedAsset?.address||"").toLowerCase();
      if(!/^0x[a-f0-9]{40}$/.test(assetAddress))throw new Error("The AI request did not resolve to a verified Base stock contract.");
      const response=await fetch("/api/trade-quote",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          chainId:8453,
          sellToken:BASE_USDC,
          buyToken:assetAddress,
          sellAmount,
          taker:walletAddress,
          assetAddress,
          nonUsPersonAttested:true
        })
      });
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||"The DEX aggregator could not return an indicative route.");
      setTradeQuotes(current=>({...current,[messageIndex]:payload}));
    }catch(cause){
      setTradeQuoteErrors(current=>({...current,[messageIndex]:cause.message||"Could not request an indicative route."}));
    }finally{
      setTradeQuoteBusy(current=>({...current,[messageIndex]:false}));
    }
  }

  async function send(event){
    event.preventDefault();
    const company=selectedCompany;
    const question=draft.trim();
    if(!question||busy)return;
    const history=messages.slice(-10);
    setMessages(current=>[...current,{role:"user",content:question}]);
    setDraft("");setBusy(true);setError("");
    try{
      const response=await fetch("/api/investigations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({company:company?.name||companySearch.trim(),symbol:company?.symbol||"",tokenAddress:company?.address||"",question,history})});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||"The investigation agent could not complete this response.");
      setMessages(current=>[...current,{role:"assistant",content:payload.analysis||"No analysis was returned.",sources:payload.sources||[],filings:payload.filings||[],generatedAt:payload.generatedAt,model:payload.model,intent:payload.intent||null}]);
    }catch(cause){setError(cause.message||"The research assistant is unavailable.");}
    finally{setBusy(false);}
  }

  return <section className="ppc-ai-chat" style={{background:"#fff",border:"1px solid #e3e8ef",marginTop:14,overflow:"hidden"}}>
    <header style={{padding:"18px 20px",borderBottom:"1px solid #e3e8ef",display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
      <div><div style={{fontSize:9,letterSpacing:".15em",color:"#245bd6",fontWeight:800}}>PPC AI RESEARCH + TRADING ASSISTANT</div><h2 style={{fontSize:17,margin:"5px 0 2px"}}>Research, then take action</h2><p style={{fontSize:10,color:"#64748b",margin:0}}>Ask research questions or state an explicit trade request. AI receives news headlines and SEC filing metadata—not full article or filing text. Open linked sources for full-text verification. Every approval and swap still requires your wallet confirmation.</p></div>
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><span style={{fontSize:9,color:agentConfigured===false?"#a64b36":"#64748b",border:"1px solid "+(agentConfigured===false?"#efc7bd":"#d2dbe6"),background:agentConfigured===false?"#fff5f1":"#fff",padding:"6px 9px",borderRadius:20}}>{agentConfigured===null?"Checking AI agent…":agentConfigured?"AI ready · "+agentModel:"AI research setup required"}</span><button type="button" disabled={busy||!messages.length} onClick={()=>{setMessages([]);setError("");try{localStorage.removeItem("ppc:investigation-chat:"+conversationKey);}catch{}}} style={{fontSize:9,padding:"7px 10px",border:"1px solid #d2dbe6",borderRadius:20,background:"transparent",color:"#64748b",opacity:busy||!messages.length?0.45:1}}>New chat</button></div>
    </header>
    <div style={{padding:"14px 20px",borderBottom:"1px solid #e3e8ef",background:"#f7f9fc",display:"grid",gap:10}}>
      <label style={{display:"grid",gap:6,maxWidth:520,fontSize:10,color:"#526174",fontWeight:700}}>SEARCH COMPANY, ASSET OR TOPIC
        <input value={companySearch} onChange={event=>updateCompanySearch(event.target.value)} list="ppc-ai-asset-options" placeholder="Any company, ticker or research topic…" style={field} maxLength={120}/>
        <datalist id="ppc-ai-asset-options">{availableCompanies.flatMap(company=>[<option key={company.address+"-name"} value={company.name}/>,<option key={company.address+"-symbol"} value={company.symbol}/>])}</datalist>
        <small style={{fontSize:9,color:"#718096",fontWeight:400}}>{selectedCompany?"Verified Base asset selected · "+selectedCompany.symbol:"No Watchlist entry required. For token-specific trade proposals, choose a verified asset from the registry or name its exact ticker in your request."}</small>
      </label>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        <small style={{fontSize:9,color:walletAddress?"#245bd6":"#9a5a32"}}>{walletAddress?"Connected wallet · "+shortAddress(walletAddress):"Connect your wallet in the app header to request trade routes."}</small>
        <small style={{fontSize:9,color:routingStatus?.tradingEnabled?"#287449":"#98651f"}}>{routingStatus?.tradingEnabled?"DEX routing and issuer policy ready":"DEX routing is gated pending provider and issuer configuration"}</small>
      </div>
    </div>
    {agentConfigured===false&&<p role="status" style={{margin:0,padding:"11px 20px",background:"#fff5f1",borderBottom:"1px solid #efc7bd",color:"#994b39",fontSize:10,lineHeight:1.6}}>AI research is offline until the server-side OpenAI key and durable usage-protection service are configured. Basic trade-intent parsing is available. Indicative routes remain gated until the 0x key and issuer eligibility policy are configured.</p>}
    <div aria-live="polite" style={{padding:"18px 20px",minHeight:250,maxHeight:560,overflowY:"auto",display:"grid",gap:14}}>
      {!messages.length?<div style={{padding:"28px 10px",textAlign:"center"}}><div style={{fontSize:25,color:"#245bd6",marginBottom:8}}>✳</div><b style={{fontSize:13}}>What would you like to do?</b><p style={{fontSize:11,color:"#64748b",maxWidth:460,margin:"7px auto 14px",lineHeight:1.7}}>Research an issuer, investigate a filing, compare companies, or describe an intended buy/sell. Explicit buy requests can be resolved against the verified Base stock registry and routed for an indicative quote.</p><div style={{display:"flex",justifyContent:"center",gap:7,flexWrap:"wrap"}}>{["Summarize the latest material news","What are the biggest risks?","Buy $200 of this using USDC","Sell 25% of my position"].map(prompt=><button key={prompt} type="button" onClick={()=>setDraft(prompt)} style={{background:"#fff",border:"1px solid #d2dbe6",borderRadius:18,padding:"7px 10px",fontSize:9,color:"#245bd6"}}>{prompt}</button>)}</div></div>:messages.map((message,index)=><article key={index} style={{justifySelf:message.role==="user"?"end":"stretch",width:message.role==="user"?"min(88%,620px)":"100%",maxWidth:760,background:message.role==="user"?"#edf3ff":"#fff",border:"1px solid "+(message.role==="user"?"#c9d8f5":"#e3e8ef"),borderRadius:10,padding:"12px 14px"}}>
        <div style={{fontSize:9,letterSpacing:".1em",fontWeight:800,color:message.role==="user"?"#245bd6":"#526174",marginBottom:7}}>{message.role==="user"?"YOU":"PPC AI ASSISTANT"}</div>
        <div style={{fontSize:11,lineHeight:1.8,whiteSpace:"pre-wrap",color:"#26364c"}}>{message.content}</div>
        {message.intent&&<div style={{border:"1px solid #c9d8f5",background:"#f7f9fc",borderRadius:8,padding:11,marginTop:12}}>
          <div style={{fontSize:9,fontWeight:800,letterSpacing:".1em",color:"#245bd6"}}>{message.intent.kind==="clarify"?"TRADE DETAILS NEEDED":"TRADE INTENT RECOGNIZED"}</div>
          <div style={{fontSize:10,lineHeight:1.7,color:"#34445c",marginTop:6}}>Action: {message.intent.side||"—"} · Asset: {message.intent.resolvedAsset?.name||message.intent.assetQuery||"not resolved"} · Amount: {message.intent.amount?message.intent.amount.value+" "+message.intent.amount.denomination:"not specified"}{message.intent.spendTokenSymbol?" · Pay with: "+message.intent.spendTokenSymbol:""}</div>
          <small style={{display:"block",fontSize:9,color:"#718096",marginTop:6}}>Stage: {message.intent.stage||"clarification"} · The AI cannot sign or submit a transaction.</small>
          {message.intent.kind==="prepare_trade"&&message.intent.resolvedAsset?.address&&<div style={{marginTop:12,display:"grid",gap:9}}>
            <label style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:9,lineHeight:1.6,color:"#526174"}}>
              <input type="checkbox" checked={tradeAttested} onChange={event=>setTradeAttested(event.target.checked)} style={{marginTop:2}}/>
              <span>For the current Coinbase tokenized-stock offering, I confirm I am not a U.S. person and am in a jurisdiction where the issuer permits me to trade. This does not replace issuer eligibility checks.</span>
            </label>
            <button type="button" onClick={()=>requestTradeQuote(index,message.intent)} disabled={!canRequestTradeQuote(message.intent)||tradeQuoteBusy[index]} style={{...button,opacity:!canRequestTradeQuote(message.intent)||tradeQuoteBusy[index]?0.5:1,cursor:!canRequestTradeQuote(message.intent)||tradeQuoteBusy[index]?"not-allowed":"pointer",justifySelf:"start"}}>{tradeQuoteBusy[index]?"Checking DEX routes…":"Get aggregated DEX route →"}</button>
            {!walletAddress&&<small style={{fontSize:9,color:"#98651f"}}>Connect your wallet in the app header to request a route.</small>}
            {!routingStatus?.tradingEnabled&&<small style={{fontSize:9,color:"#98651f"}}>Live quote requests are disabled until the 0x API key and issuer-specific eligibility rules are configured.</small>}
            {message.intent.side!=="buy"&&<small style={{fontSize:9,color:"#718096"}}>The first AI quote workflow supports buys funded with USDC. Use the Trade workspace for sells and other routes.</small>}
            {tradeQuoteErrors[index]&&<small role="alert" style={{fontSize:9,color:"#b93845"}}>{tradeQuoteErrors[index]}</small>}
            {tradeQuotes[index]?.quote&&<div style={{border:"1px solid #c5e5d0",background:"#f0f8f3",borderRadius:8,padding:11,display:"grid",gap:7}}>
              <div style={{fontSize:9,fontWeight:850,color:"#287449",letterSpacing:".1em"}}>INDICATIVE DEX ROUTE · NOT AN ORDER</div>
              <b style={{fontSize:14,color:"#172235"}}>{formatUnits(tradeQuotes[index].quote.buyAmount,Number(tradeQuotes[index].asset.decimals))} {tradeQuotes[index].asset.symbol}</b>
              <div style={{fontSize:9,lineHeight:1.7,color:"#526174"}}>Spend: {formatUnits(tradeQuotes[index].quote.sellAmount,6)} USDC · Minimum received: {formatUnits(tradeQuotes[index].quote.minBuyAmount,Number(tradeQuotes[index].asset.decimals))} {tradeQuotes[index].asset.symbol}</div>
              <div style={{fontSize:9,lineHeight:1.7,color:"#526174"}}>DEX sources: {tradeQuotes[index].quote.route.sources.join(" · ")} · Minimum-output buffer: {tradeQuotes[index].quote.minOutputShortfallBps} bps</div>
              <div style={{fontSize:9,lineHeight:1.7,color:"#526174"}}>Approval required: {tradeQuotes[index].quote.approvalRequired?"Yes — exact amount only":"No approval flagged"} · Network fee: {tradeQuotes[index].quote.totalNetworkFeeWei?formatUnits(tradeQuotes[index].quote.totalNetworkFeeWei,18,8)+" ETH":"Unavailable"}</div>
              {tradeQuotes[index].quote.balanceCheck?.sufficient===false&&<small style={{color:"#b93845",fontSize:9}}>The connected wallet's USDC balance appears insufficient.</small>}
              {tradeQuotes[index].quote.simulationIncomplete&&<small style={{color:"#98651f",fontSize:9}}>Provider simulation is incomplete. Treat this route as higher uncertainty.</small>}
              <a href={"/trade?assetAddress="+encodeURIComponent(message.intent.resolvedAsset.address)+"&side=buy&amount="+encodeURIComponent(message.intent.amount.value)+"&denomination="+encodeURIComponent(message.intent.amount.denomination)+"&attested=1"} style={{display:"inline-flex",justifySelf:"start",marginTop:4,padding:"8px 11px",borderRadius:7,background:"#245bd6",color:"#fff",fontSize:9,fontWeight:800,textDecoration:"none"}}>Review firm quote and wallet approval ↗</a>
              <small style={{fontSize:9,color:"#718096"}}>Indicative price only. No approval, signature or swap has been submitted.</small>
            </div>}
          </div>}
        </div>}
        {message.sources?.length>0&&<div style={{borderTop:"1px solid #e3e8ef",marginTop:12,paddingTop:8}}><b style={{fontSize:9,color:"#245bd6",letterSpacing:".1em"}}>SOURCES</b>{message.sources.map((source,i)=><div key={source.url||i} style={{padding:"6px 0"}}><a href={source.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"#245bd6",fontWeight:650}}>{source.title} ↗</a><small style={{display:"block",fontSize:9,color:"#718096"}}>{source.publisher||"External source"} · {source.publishedAt||"Date unavailable"}</small></div>)}</div>}
        {message.filings?.length>0&&<div style={{borderTop:"1px solid #e3e8ef",marginTop:8,paddingTop:8}}><b style={{fontSize:9,color:"#245bd6",letterSpacing:".1em"}}>SEC FILINGS</b>{message.filings.map((filing,i)=><div key={filing.url||i} style={{padding:"5px 0"}}><a href={filing.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"#245bd6"}}>{filing.title} ↗</a></div>)}</div>}
        {message.role==="assistant"&&<small style={{display:"block",marginTop:9,color:"#8794a6",fontSize:9}}>{message.generatedAt?new Date(message.generatedAt).toLocaleString():""} · {message.model||"AI analyst"}</small>}
      </article>)}
      {busy&&<div style={{fontSize:10,color:"#64748b",padding:"8px 4px"}}>Reviewing your request and preparing a response…</div>}
      <div ref={bottomRef} aria-hidden="true" />
    </div>
    {error&&<p role="alert" style={{margin:"0 20px 12px",background:"#fff5f5",border:"1px solid #f0c5c8",color:"#b93845",padding:10,fontSize:10}}>{error}</p>}
    <form onSubmit={send} style={{borderTop:"1px solid #e3e8ef",padding:14,display:"grid",gap:9,background:"#fff"}}>
      <textarea aria-label="Message the PPC AI assistant" value={draft} onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();if(draft.trim()&&!busy)send(event);}}} rows={3} maxLength={2000} placeholder="Research a company or describe a trade you want to prepare…" style={{...field,resize:"vertical"}}/>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><small style={{fontSize:9,color:"#8794a6"}}>AI research is source-grounded. Trade requests produce indicative quotes only; you approve every transaction in your wallet.</small><button type="submit" disabled={busy||!draft.trim()} style={{...button,opacity:busy||!draft.trim()?0.55:1}}>{busy?"Working…":"Send message →"}</button></div>
    </form>
  </section>;
}
