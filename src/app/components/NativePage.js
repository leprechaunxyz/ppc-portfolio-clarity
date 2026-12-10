"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import BaseMark from "./BaseMark";
import Pagination from "./Pagination";
import AssetIdentity from "./AssetIdentity";
import AgentWorkflowCard from "./AgentWorkflowCard";
import { buildResearchBrief } from "../../lib/research-brief.js";
import { createResearchSnapshot } from "../../lib/research-snapshot.js";
import { buildResearchSentiment } from "../../lib/research-sentiment.js";
import { describeResearchNewsFailure } from "../../lib/research-status.js";

const KEY = "ppc-watchlist";
const NOTES_KEY = "ppc-investigations";

function readJSON(key, fallback) {
  try { const value=JSON.parse(localStorage.getItem(key)||"null"); return value ?? fallback; }
  catch { return fallback; }
}

const RESEARCH_SESSION_KEY = "ppc:research-session:v1";
const RESEARCH_SESSION_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function readResearchSession() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(RESEARCH_SESSION_KEY) || "null");
    const age = Date.now() - Number(saved?.savedAt || 0);
    if (!saved || saved.version !== 1 || !Number.isFinite(age) || age < 0 || age > RESEARCH_SESSION_MAX_AGE_MS ||
        typeof saved.query !== "string" || !saved.query.trim() ||
        !Array.isArray(saved.items) || !Array.isArray(saved.filings)) return null;
    return {
      query: saved.query.slice(0, 120),
      items: saved.items.slice(0, 60),
      filings: saved.filings.slice(0, 60),
      researchMeta: saved.researchMeta && typeof saved.researchMeta === "object" ? saved.researchMeta : null,
      searchedAsset: saved.searchedAsset && typeof saved.searchedAsset === "object" ? saved.searchedAsset : null,
      selectedSymbol: typeof saved.selectedSymbol === "string" ? saved.selectedSymbol : "",
      selectedAddress: typeof saved.selectedAddress === "string" ? saved.selectedAddress : "",
    };
  } catch { return null; }
}

function writeResearchSession(snapshot) {
  try {
    const value = {
      version: 1, savedAt: Date.now(),
      query: String(snapshot.query || "").slice(0, 120),
      items: Array.isArray(snapshot.items) ? snapshot.items.slice(0, 60) : [],
      filings: Array.isArray(snapshot.filings) ? snapshot.filings.slice(0, 60) : [],
      researchMeta: snapshot.researchMeta || null,
      searchedAsset: snapshot.searchedAsset || null,
      selectedSymbol: String(snapshot.selectedSymbol || ""),
      selectedAddress: String(snapshot.selectedAddress || ""),
    };
    const serialized = JSON.stringify(value);
    if (serialized.length <= 1500000) window.sessionStorage.setItem(RESEARCH_SESSION_KEY, serialized);
  } catch {
    // Session persistence is best-effort; storage limits must not break Research.
  }
}


export default function NativePage({ title, eyebrow, description, mode = "saved", initialSearchQuery = "", hideHeader = false }) {
  const [saved,setSaved] = useState([]);
  const [assetRegistry,setAssetRegistry] = useState([]);
  const [assetRegistryComplete,setAssetRegistryComplete] = useState(false);
  const [items,setItems] = useState([]);
  const [researchMeta,setResearchMeta] = useState(null);
  const [agentAnalysis,setAgentAnalysis] = useState(null);
  const [agentAnalysisStatus,setAgentAnalysisStatus] = useState("");
  const [portfolioContext,setPortfolioContext] = useState({positions:[],fetchedAt:null});
  const [portfolioContextEnabled,setPortfolioContextEnabled] = useState(false);
  const [portfolioContextLoaded,setPortfolioContextLoaded] = useState(false);
  const [filings,setFilings] = useState([]);
  const [status,setStatus] = useState("Ready");
  const [notes,setNotes] = useState([]);
  const [noteDraft,setNoteDraft] = useState("");
  const [snapshotMessage,setSnapshotMessage] = useState("");
  const [selectedAddress,setSelectedAddress] = useState("");
  const [selectedSymbol,setSelectedSymbol] = useState("");
  const [searchQuery,setSearchQuery] = useState("");
  const [searching,setSearching] = useState(false);
  const researchSearchRequest = useRef(0);
  const researchSearchController = useRef(null);
  const initialSearchApplied = useRef("");
  const agentAnalysisKey = useRef("");
  const [searchedAsset,setSearchedAsset] = useState(null);
  const [settingsMessage,setSettingsMessage] = useState("");
  const [theme,setTheme] = useState(() => { try { return localStorage.getItem("ppc:theme")==="dark"?"dark":"light"; } catch { return "light"; } });
  const [targetWallet,setTargetWallet] = useState("");
  const [cloudReviews,setCloudReviews] = useState([]);
  const [agentState,setAgentState] = useState({authenticated:false,alertEvents:[],monitoringStatus:[],monitoringIntervalHours:1,transferMonitoringIntervalMinutes:5});
  const [reviewSource,setReviewSource] = useState(null);
  const [reviewStatus,setReviewStatus] = useState("unresolved");
  const [reviewRationale,setReviewRationale] = useState("");
  const [reviewBusy,setReviewBusy] = useState(false);
  const [reviewLoading,setReviewLoading] = useState(false);
  const [reviewMessage,setReviewMessage] = useState("");
  const [companiesPage,setCompaniesPage]=useState(1),[notesPage,setNotesPage]=useState(1),[issuerPage,setIssuerPage]=useState(1),[filingsPage,setFilingsPage]=useState(1),[reviewsPage,setReviewsPage]=useState(1);
  const [sentimentWindowDays,setSentimentWindowDays]=useState(30);
  const [sentimentItems,setSentimentItems]=useState([]);
  const [sentimentFilings,setSentimentFilings]=useState([]);
  const [sentimentLoading,setSentimentLoading]=useState(false);
  const [sentimentError,setSentimentError]=useState("");
  const sentimentRequest=useRef(null);
  const researchBrief=useMemo(()=>buildResearchBrief({asset:searchedAsset||{name:searchQuery,symbol:selectedSymbol},items,filings}),[searchedAsset,searchQuery,selectedSymbol,items,filings]);
  const researchSentiment=useMemo(()=>buildResearchSentiment({items:sentimentItems,filings:sentimentFilings,agentEvidence:[...(Array.isArray(agentAnalysis?.evidence)?agentAnalysis.evidence:[]),...(Array.isArray(researchBrief.findings)?researchBrief.findings:[])],windowDays:sentimentWindowDays}),[sentimentItems,sentimentFilings,agentAnalysis,researchBrief,sentimentWindowDays]);
  const canSaveResearchSnapshot=items.length>0||filings.length>0||Boolean(agentAnalysis?.evidence?.length)||(agentState.authenticated&&agentState.alertEvents.some(item=>String(item.symbol||"").toUpperCase()===String(searchedAsset?.symbol||selectedSymbol).toUpperCase()));

  useEffect(()=>{
    const syncPortfolioContext=()=>{
      try {
        const stored=JSON.parse(localStorage.getItem("ppc:agent-portfolio-context")||"null");
        const age=Date.now()-Date.parse(stored?.fetchedAt||"");
        const valid=stored?.chainId===8453&&stored?.scanComplete===true&&stored?.registryComplete===true&&Number.isFinite(age)&&age>=0&&age<=30*60*1000&&Array.isArray(stored?.positions);
        const positions=valid?[...new Map(stored.positions.slice(0,20).map(item=>({symbol:String(item?.symbol||"").trim().toUpperCase(),name:String(item?.name||"").trim().slice(0,100),contractAddress:/^0x[0-9a-f]{40}$/i.test(String(item?.contractAddress||""))?String(item.contractAddress).toLowerCase():"",chainId:item?.chainId===8453?8453:null})).filter(item=>/^[A-Z0-9.]{1,12}$/.test(item.symbol)&&item.contractAddress&&item.chainId===8453).map(item=>[item.contractAddress,item]))].map(([,item])=>item):[];
        setPortfolioContext({fetchedAt:positions.length?stored.fetchedAt:null,positions});
        setPortfolioContextEnabled(valid&&positions.length>0&&localStorage.getItem("ppc:agent-portfolio-context-enabled")==="true");
      } catch {
        setPortfolioContext({positions:[],fetchedAt:null});
        setPortfolioContextEnabled(false);
      }
      setPortfolioContextLoaded(true);
    };
    syncPortfolioContext();
    window.addEventListener("ppc:portfolio-context-updated",syncPortfolioContext);
    return ()=>window.removeEventListener("ppc:portfolio-context-updated",syncPortfolioContext);
  },[]);

  useEffect(()=>{
    if(mode!=="research"||!portfolioContextLoaded)return;
    const evidence=[
      ...filings.slice(0,4).map((item,index)=>({
        id:"F"+(index+1),kind:"filing",title:item.title||((item.company||item.ticker||"Issuer")+" · "+(item.form||"Official filing")),
        source:"SEC EDGAR",publishedAt:item.filedAt||item.filingDate||"",url:item.url||"",excerpt:item.description||""
      })),
      ...items.slice(0,4).map((item,index)=>({
        id:"N"+(index+1),kind:"news",title:item.title||"Publisher item",source:item.source||item.publisher||"Publisher",
        publishedAt:item.publishedAt||"",url:item.url||"",excerpt:item.description||""
      })),
      ...monitorEventsForAsset(searchedAsset).map((item,index)=>({
        id:"M"+(index+1),kind:"monitoring",title:item.title||item.event_type||"Scheduled monitoring finding",
        source:"PPC Base Monitor · "+String(item.event_type||"Scheduled finding").slice(0,80),
        publishedAt:item.published_at||item.created_at||"",url:item.source_url||"",
        excerpt:[item.event_type,item.priority].filter(Boolean).join(" · ")
      }))
    ];
    const contractAddress=String(searchedAsset?.address||"").toLowerCase();
    const chainId=Number(searchedAsset?.chainId);
    if(chainId!==8453||!/^0x[0-9a-f]{40}$/.test(contractAddress)){
      agentAnalysisKey.current="";setAgentAnalysis(null);
      setAgentAnalysisStatus("PPC needs to match this company to one verified Base token before it can create an AI summary. You can still read company information and sources.");
      return;
    }
    const portfolio=portfolioContextEnabled?{positions:portfolioContext.positions}: {positions:[]};
    const requestKey=[contractAddress,searchedAsset?.symbol||selectedSymbol,researchMeta?.fetchedAt||"",JSON.stringify(portfolio),...evidence.map(item=>item.id+":"+item.url+":"+item.publishedAt)].join("|");
    if(agentAnalysisKey.current===requestKey)return;
    agentAnalysisKey.current=requestKey;
    const controller=new AbortController();
    setAgentAnalysis(null);
    setAgentAnalysisStatus("Checking whether preview AI reasoning is available…");
    fetch("/api/agent-analysis",{
      method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:controller.signal,
      body:JSON.stringify({
        asset:{name:searchedAsset?.name||searchQuery,symbol:searchedAsset?.symbol||selectedSymbol,contractAddress,chainId},
        evidence,
        portfolio
      })
    }).then(async response=>{
      const payload=await response.json().catch(()=>({}));
      if(!response.ok&&response.status!==429&&!payload.readOnlyTools)throw new Error(payload.reason||payload.error||"AI reasoning is not available.");
      return payload;
    }).then(payload=>{
      if(controller.signal.aborted)return;
      setAgentAnalysis(payload);
      if(payload.status==="complete"){
        const gateNote=payload.mode==="deterministic"&&payload.aiGate&&payload.aiGate.status!=="ready"?" "+payload.aiGate.message+" No paid fallback is available.":"";
        const quotaNote=payload.aiRuntimeStatus==="free_quota_exhausted"?" Workers Free AI daily allowance reached; no paid fallback was attempted.":"";
        setAgentAnalysisStatus(payload.mode==="deterministic"?"Source-based summary ready. Check the original sources below."+gateNote+quotaNote:payload.mode==="workers_ai_agent"?"PPC agent completed a bounded, read-only investigation. Review its tool trace and sources below.":"AI-generated summary ready. Check the original sources below.");
      }
      else if(payload.status==="quota_exhausted")setAgentAnalysisStatus("The preview has reached its daily AI limit. The source-based summary is still available.");
      else if(payload.status==="insufficient_evidence")setAgentAnalysisStatus("There is not enough information for an AI summary.");
      else if(payload.status==="unavailable"&&payload.readOnlyTools){const hasToolEvidence=payload.evidence?.some(item=>["TREG1","TDEX1","TMON1","TMON2","TMON3"].includes(item.id));setAgentAnalysisStatus(hasToolEvidence?"PPC found company, price and automatic-check information. AI summaries are turned off.":"AI summaries are turned off. Information check status · supported tokens: "+payload.readOnlyTools.registry+" · trading-pool prices: "+payload.readOnlyTools.market+" · company updates: "+(payload.readOnlyTools.monitoring||"not run")+" · wallet activity: "+(payload.readOnlyTools.transferMonitoring||"not run")+".");}
      else if(payload.status==="unavailable")setAgentAnalysisStatus((payload.reason||"AI summaries are unavailable.")+" Deterministic evidence synthesis remains active.");
      else setAgentAnalysisStatus("AI summaries are not turned on in this preview. The source-based summary is still available.");
    }).catch(error=>{
      if(!controller.signal.aborted)setAgentAnalysisStatus(error?.message||"AI summaries are temporarily unavailable. The source-based summary is still available.");
    });
    return ()=>{controller.abort();if(agentAnalysisKey.current===requestKey)agentAnalysisKey.current="";};
  },[mode,items,filings,searchedAsset,selectedSymbol,researchMeta?.fetchedAt,portfolioContextLoaded,portfolioContextEnabled,portfolioContext,assetRegistry,assetRegistryComplete,agentState.authenticated,agentState.alertEvents]);

  useEffect(() => {
    document.documentElement.dataset.theme=theme;
    try { localStorage.setItem("ppc:theme",theme); } catch {}
    window.dispatchEvent(new Event("ppc:theme-changed"));
  },[theme]);

  useEffect(() => {
    let active=true;
    fetch("/api/assets",{cache:"no-store"})
      .then(response=>response.ok?response.json():Promise.reject(new Error("Supported token list is unavailable")))
      .then(payload=>{if(active){setAssetRegistry(Array.isArray(payload.tokens)?payload.tokens:[]);setAssetRegistryComplete(payload.paginationComplete===true&&Number(payload.chainId)===8453);}})
      .catch(()=>{});
    return ()=>{active=false;};
  },[]);

  useEffect(()=>{
    const receiveAgentState=event=>{
      const detail=event.detail||{};
      setAgentState({
        authenticated:detail.authenticated===true,
        account:detail.account||null,
        alertEvents:detail.authenticated===true&&Array.isArray(detail.alertEvents)?detail.alertEvents:[],
        monitoringStatus:detail.authenticated===true&&Array.isArray(detail.monitoringStatus)?detail.monitoringStatus:[],
        monitoringIntervalHours:Number(detail.monitoringIntervalHours)||1
      });
    };
    window.addEventListener("ppc:agent-monitoring-updated",receiveAgentState);
    return ()=>window.removeEventListener("ppc:agent-monitoring-updated",receiveAgentState);
  },[]);

  function monitorEventsForAsset(asset=searchedAsset) {
    const address=String(asset?.address||"").toLowerCase();
    const symbol=String(asset?.symbol||"").toUpperCase();
    if(!agentState.authenticated||!assetRegistryComplete||!/^0x[0-9a-f]{40}$/.test(address)||!symbol)return [];
    const symbolMatches=assetRegistry.filter(token=>String(token.symbol||"").toUpperCase()===symbol);
    if(symbolMatches.length!==1||String(symbolMatches[0].address||symbolMatches[0].contract_address||"").toLowerCase()!==address)return [];
    return agentState.alertEvents.filter(item=>String(item.symbol||"").toUpperCase()===symbol).slice(0,4);
  }
  function assetRecord(asset) {
    const address=String(asset?.address||"").toLowerCase();
    const symbol=String(asset?.symbol||"").toUpperCase();
    const byAddress=assetRegistry.find(token=>address&&String(token.address||token.contract_address||"").toLowerCase()===address);
    if(byAddress)return byAddress;
    const symbolMatches=assetRegistry.filter(token=>symbol&&String(token.symbol||"").toUpperCase()===symbol);
    return symbolMatches.length===1?symbolMatches[0]:null;
  }
  function logoFor(asset) {
    const record=assetRecord(asset);
    return asset?.icon||asset?.icon_url||record?.icon||record?.icon_url||null;
  }
  function assetNameFor(asset) {
    const record=assetRecord(asset);
    return asset?.name||record?.name||asset?.symbol||"Unknown asset";
  }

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
    if(["signals","research","dossiers","connections","evidence"].includes(mode)) setStatus("Search any company, ticker or question to load intelligence. Watchlist is optional.");
    return () => {
      window.removeEventListener("storage",syncSaved);
      window.removeEventListener("ppc:watchlist-updated",syncSaved);
      window.removeEventListener("ppc:watchlist-reconciled",syncSaved);
      window.removeEventListener("storage",syncNotes);
    };
  },[mode]);
  useEffect(()=>{
    if(mode!=="research"||String(initialSearchQuery||"").trim())return;
    const saved=readResearchSession();
    if(!saved)return;
    setSearchQuery(saved.query);
    setItems(saved.items);
    setFilings(saved.filings);
    setResearchMeta(saved.researchMeta);
    setSearchedAsset(saved.searchedAsset);
    setSelectedSymbol(saved.selectedSymbol);
    setSelectedAddress(saved.selectedAddress);
    setStatus("Restored your previous Research results from this session.");
  },[mode,initialSearchQuery]);


  useEffect(() => {
    if(mode!=="evidence")return;
    let active=true;
    setReviewLoading(true);
    fetch("/api/reviews",{credentials:"include",cache:"no-store"})
      .then(async response=>{const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error||"Enable Cloud Sync to load private evidence reviews.");return payload;})
      .then(payload=>{if(active)setCloudReviews(Array.isArray(payload.reviews)?payload.reviews:[]);})
      .catch(error=>{if(active)setReviewMessage(error.message||"Your saved source notes are unavailable.");})
      .finally(()=>{if(active)setReviewLoading(false);});
    return ()=>{active=false;};
  },[mode]);

  function openEvidenceReview(source) {
    const sourceSymbol=source.symbol||selectedSymbol;
    const existing=cloudReviews.find(item=>item.source_url===source.url&&item.symbol===sourceSymbol&&(!!targetWallet&&String(item.wallet_address||"").toLowerCase()===targetWallet.trim().toLowerCase()));
    setReviewSource({...source,symbol:sourceSymbol});
    setReviewStatus(existing?.status||"unresolved");
    setReviewRationale(existing?.rationale||"");
    setReviewMessage("");
  }

  async function saveEvidenceReview(event) {
    event.preventDefault();
    const company=saved.find(item=>item.address===selectedAddress);
    const symbol=reviewSource?.symbol||selectedSymbol||company?.symbol;
    const wallet=targetWallet.trim();
    if(!/^0x[a-fA-F0-9]{40}$/.test(wallet)){setReviewMessage("Enter the Base wallet address this evidence relates to.");return;}
    if(!symbol||!reviewSource?.url){setReviewMessage("Search for a supported issuer and select a source before saving this wallet-scoped review.");return;}
    setReviewBusy(true);setReviewMessage("Saving private evidence review…");
    const reviewKey="source-"+String(reviewSource.url).toLowerCase().replace(/[^a-z0-9_-]/g,"-").slice(0,150);
    const body={walletAddress:wallet,symbol,issuerName:searchedAsset?.name||company?.name||symbol,reviewKey,sourceUrl:reviewSource.url,sourceTitle:reviewSource.title||"Issuer source",claimText:reviewSource.description||"",status:reviewStatus,rationale:reviewRationale.trim()};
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
  function saveResearchSnapshot() {
    const snapshot=createResearchSnapshot({
      asset:searchedAsset||{name:searchQuery,symbol:selectedSymbol,address:selectedAddress},
      brief:researchBrief,filings,items,agentAnalysis,monitoringFindings:monitorEventsForAsset(searchedAsset),fetchedAt:researchMeta?.fetchedAt||null,partial:researchMeta?.partial===true,
    });
    if(!snapshot.evidence.length){setSnapshotMessage("No source records are available to save yet.");return;}
    const next=[snapshot,...notes].slice(0,200);
    setNotes(next);
    try { localStorage.setItem(NOTES_KEY,JSON.stringify(next));setSnapshotMessage("Research and source links saved in this browser."); }
    catch { setSnapshotMessage("Could not save this snapshot in browser storage."); }
  }
  function saveNote(event) {
    event.preventDefault();
    const company=saved.find(x=>x.address===selectedAddress);
    const body=noteDraft.trim();
    if(!body) return;
    const next=[{id:Date.now(),address:company?.address||"",symbol:company?.symbol||"",name:company?.name||"General investigation",body,createdAt:new Date().toISOString()},...notes];
    setNotes(next);localStorage.setItem(NOTES_KEY,JSON.stringify(next));setNoteDraft("");
  }
  function deleteNote(id) {
    const next=notes.filter(x=>x.id!==id);setNotes(next);localStorage.setItem(NOTES_KEY,JSON.stringify(next));
  }
  function clearLocalData() {
    if(!window.confirm("Clear the companies you follow and your saved research notes from this browser? This cannot be undone.")) return;
    persistSaved([]);setNotes([]);localStorage.removeItem(NOTES_KEY);setSettingsMessage("Browser workspace data cleared.");
  }
  useEffect(()=>()=>{researchSearchRequest.current+=1;researchSearchController.current?.abort();},[]);

  useEffect(()=>{
    const query=String(initialSearchQuery||"").trim();
    if(mode!=="research"||!query||initialSearchApplied.current===query)return;
    initialSearchApplied.current=query;
    setSearchQuery(query);
    searchIndependently({preventDefault(){}},query);
  },[initialSearchQuery,mode]);

  async function changeSentimentWindow(days) {
    if(![7,30].includes(days)||days===sentimentWindowDays)return;
    setSentimentWindowDays(days);setSentimentLoading(true);setSentimentError("");
    setSentimentItems([]);setSentimentFilings([]);
    sentimentRequest.current?.abort();
    const controller=new AbortController();sentimentRequest.current=controller;
    const params=new URLSearchParams();
    if(searchedAsset?.symbol||selectedSymbol)params.set("symbols",searchedAsset?.symbol||selectedSymbol);else params.set("q",searchQuery);
    params.set("lookbackDays",String(days));
    const timeout=window.setTimeout(()=>controller.abort(),20000);
    try {
      const response=await fetch("/api/news?"+params.toString(),{cache:"no-store",signal:controller.signal});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.detail||payload.error||"News sources could not be refreshed for this period.");
      if(controller.signal.aborted||sentimentRequest.current!==controller)return;
      setSentimentItems(Array.isArray(payload.items)?payload.items.slice(0,60):[]);
      setSentimentFilings(Array.isArray(payload.filings)?payload.filings.slice(0,60):[]);
      if(payload.partial)setSentimentError("Some sources were unavailable. This reading uses the evidence returned for the selected period.");
    } catch(error) {
      if(sentimentRequest.current===controller)setSentimentError(error?.name==="AbortError"?"The sentiment refresh timed out. Try again.":error?.message||"Sentiment could not be refreshed.");
    } finally {
      window.clearTimeout(timeout);
      if(sentimentRequest.current===controller){sentimentRequest.current=null;setSentimentLoading(false);}
    }
  }

  async function searchIndependently(event, overrideQuery) {
    event?.preventDefault?.();
    const query=String(overrideQuery ?? searchQuery).trim();
    if(overrideQuery !== undefined) setSearchQuery(query);
    if(!query)return;
    researchSearchController.current?.abort();
    const controller=new AbortController();
    researchSearchController.current=controller;
    const requestId=++researchSearchRequest.current;
    const timeout=window.setTimeout(()=>controller.abort(),20000);
    setSearching(true);
    setStatus("Searching company information, official filings and token details…");
    try { window.sessionStorage.removeItem(RESEARCH_SESSION_KEY); } catch {}
    setItems([]);setFilings([]);setResearchMeta(null);setSearchedAsset(null);setReviewSource(null);
    setIssuerPage(1);setFilingsPage(1);
    try {
      const [newsResult,assetResult]=await Promise.allSettled([
        fetch("/api/news?q="+encodeURIComponent(query),{cache:"no-store",signal:controller.signal}),
        fetch("/api/assets",{cache:"no-store",signal:controller.signal})
      ]);
      if(requestId!==researchSearchRequest.current)return;
      if(controller.signal.aborted)throw new Error("Research search timed out. Check your connection and try again.");
      const newsResponse=newsResult.status==="fulfilled"?newsResult.value:null;
      const assetResponse=assetResult.status==="fulfilled"?assetResult.value:null;
      const newsPayload=newsResponse?.ok?await newsResponse.json():{items:[],filings:[]};
      const assetPayload=assetResponse?.ok?await assetResponse.json():{tokens:[]};
      if(requestId!==researchSearchRequest.current)return;
      const tokens=Array.isArray(assetPayload.tokens)?assetPayload.tokens:[];
      const normalized=query.toLowerCase();
      const exact=tokens.filter(token=>[token.name,token.symbol].some(value=>String(value||"").toLowerCase()===normalized));
      const partialMatches=tokens.filter(token=>[token.name,token.symbol].some(value=>String(value||"").toLowerCase().includes(normalized)));
      const candidate=exact.length===1?exact[0]:exact.length===0&&partialMatches.length===1?partialMatches[0]:null;
      const registryComplete=assetPayload.paginationComplete===true&&Number(assetPayload.chainId)===8453;
      setAssetRegistry(tokens);setAssetRegistryComplete(registryComplete);
      const asset=registryComplete&&candidate?{...candidate,chainId:Number(assetPayload.chainId)}:null;
      setSearchedAsset(asset);
      setSelectedSymbol(asset?.symbol||"");
      setSelectedAddress(asset?.address||"");
      setItems(Array.isArray(newsPayload.items)?newsPayload.items.slice(0,60):[]);
      setFilings(Array.isArray(newsPayload.filings)?newsPayload.filings.slice(0,60):[]);
      const diagnostics=newsPayload.diagnostics||{};
      const failures=[];
      if(!newsResponse?.ok)failures.push("company/news search");
      if(!assetResponse?.ok)failures.push("supported token list");
      if(newsPayload.partial&&diagnostics.secError)failures.push("SEC submissions");
      if(Number(diagnostics.newsSearchFailures||0)>0)failures.push("some news searches");
      const partial=failures.length>0||Boolean(newsPayload.partial);
      setResearchMeta({partial,fetchedAt:newsPayload.fetchedAt||null,note:newsPayload.note||"",diagnostics});
      setStatus(partial?"Partial results: "+(failures.join(", ")||"some information sources")+" unavailable or incomplete.":"Search completed. You do not need to follow a company first.");
      writeResearchSession({
        query, items:Array.isArray(newsPayload.items)?newsPayload.items.slice(0,60):[],
        filings:Array.isArray(newsPayload.filings)?newsPayload.filings.slice(0,60):[],
        researchMeta:{partial,fetchedAt:newsPayload.fetchedAt||null,note:newsPayload.note||"",diagnostics},
        searchedAsset:asset, selectedSymbol:asset?.symbol||"", selectedAddress:asset?.address||""
      });
    } catch(error) {
      if(requestId===researchSearchRequest.current){
        setResearchMeta({partial:true,error:error?.name==="AbortError"?"Research search timed out. Check your connection and try again.":error?.message||"Source request failed",diagnostics:{}});
        setStatus(error?.name==="AbortError"?"Research search timed out. Check your connection and try again.":error.message||"Search is temporarily unavailable.");
      }
    } finally {
      window.clearTimeout(timeout);
      if(requestId===researchSearchRequest.current)setSearching(false);
      if(researchSearchController.current===controller)researchSearchController.current=null;
    }
  }

  async function selectCompany(company) {
    setSelectedAddress(company.address);setSelectedSymbol(company.symbol);setItems([]);setFilings([]);setResearchMeta(null);setStatus("Loading company information…");
    try {
      const r=await fetch("/api/news?symbols="+encodeURIComponent(company.symbol),{cache:"no-store"});
      if(!r.ok)throw new Error("Company information is unavailable");
      const p=await r.json();setItems(Array.isArray(p.items)?p.items.slice(0,20):[]);setFilings(Array.isArray(p.filings)?p.filings.slice(0,30):[]);setResearchMeta({partial:Boolean(p.partial),fetchedAt:p.fetchedAt||null,note:p.note||"",diagnostics:p.diagnostics||{}});
      setStatus(p.partial?"Some company and news sources returned only part of the results.":"Company information checked successfully.");
      writeResearchSession({
        query:company.name||company.symbol, items:Array.isArray(p.items)?p.items.slice(0,20):[],
        filings:Array.isArray(p.filings)?p.filings.slice(0,30):[],
        researchMeta:{partial:Boolean(p.partial),fetchedAt:p.fetchedAt||null,note:p.note||"",diagnostics:p.diagnostics||{}},
        searchedAsset:company, selectedSymbol:company.symbol||"", selectedAddress:company.address||""
      });
    } catch(error) {setResearchMeta({partial:true,error:error?.message||"Source request failed",diagnostics:{}});setStatus("Company information is temporarily unavailable.");}
  }


  const panel={background:"var(--surface)",border:"1px solid var(--line)",padding:18,marginTop:14};
  const field={width:"100%",background:"var(--surface2)",border:"1px solid var(--line2)",color:"var(--text)",padding:11,borderRadius:3,font:"inherit"};
  const btn={background:"var(--brand)",border:"1px solid var(--line2)",color:"var(--brand-contrast, #fff)",padding:"9px 13px",fontWeight:750,fontSize:10,borderRadius:3,cursor:"pointer"};
  const selected=saved.find(x=>x.address===selectedAddress);
  const dossierSubject=searchedAsset||selected||(searchQuery.trim()?{name:searchQuery.trim(),symbol:"",address:""}:null);

  const companyRows = saved.slice((companiesPage-1)*5,companiesPage*5).map(company => <div key={company.address} style={{display:"flex",flexDirection:"column",alignItems:"flex-start",gap:9,padding:"15px 0",borderTop:"1px solid var(--line)"}}>
    <div><AssetIdentity name={assetNameFor(company)} symbol={company.symbol} logoUrl={logoFor(company)} size={34}/><div style={{color:"var(--muted)",fontSize:10}}>{company.symbol} · {company.address}</div></div>
    <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
      <a href={"/portfolio?tokenAddress="+encodeURIComponent(company.address)+"&symbol="+encodeURIComponent(company.symbol||"")} style={{display:"inline-flex",alignItems:"center",background:"var(--brand)",border:"1px solid var(--brand)",borderRadius:6,color:"var(--brand-contrast, #fff)",padding:"7px 10px",fontSize:10,fontWeight:700,textDecoration:"none"}}>Check wallet holdings ↗</a>
      {mode==="saved"&&<button onClick={()=>remove(company.address)} style={{background:"var(--surface)",border:"1px solid var(--line2)",borderRadius:6,color:"var(--muted)",padding:"7px 10px",fontSize:10}}>Remove</button>}
      {mode==="dossiers"&&<button onClick={()=>selectCompany(company)} style={{background:"color-mix(in srgb,var(--brand) 10%,var(--surface))",border:"1px solid var(--line2)",borderRadius:6,color:"var(--brand)",padding:"7px 10px",fontSize:10}}>Open company report</button>}
    </div>
  </div>);

  return <>

      {!hideHeader&&<header style={{padding:"38px 0 20px"}}><div style={{fontSize:9,letterSpacing:".18em",color:"var(--brand)",fontWeight:750,display:"flex",alignItems:"center",gap:6}}>{eyebrow}{/base/i.test(eyebrow||"")&&<BaseMark />}</div><h1 style={{fontSize:34,letterSpacing:"-.04em",fontWeight:600,margin:"8px 0"}}>{title}</h1><p style={{maxWidth:720,color:"var(--muted)",margin:0}}>{description}</p></header>}
      {["signals","research","dossiers","connections","evidence"].includes(mode)&&<form onSubmit={searchIndependently} style={{...panel,display:"flex",gap:10,alignItems:"end",flexWrap:"wrap"}}>
        <label style={{display:"grid",gap:6,flex:"1 1 280px",color:"var(--muted)",fontSize:10,fontWeight:700}}>SEARCH FOR A COMPANY OR STOCK<input value={searchQuery} onChange={event=>setSearchQuery(event.target.value)} placeholder="Company name, stock code (e.g. AAPL), or question…" maxLength={120} style={field}/></label>
        <button type="submit" disabled={!searchQuery.trim()||searching} aria-busy={searching} style={{...btn,opacity:searchQuery.trim()&&!searching?1:.5}}>{searching?"Searching…":"Search"}</button>
        <span style={{color:"var(--dim)",fontSize:10}}>You do not need to follow a company first</span>
      </form>}
      {mode==="research"&&<section style={panel} aria-label="Background stock intelligence agent">
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0}}>PPC research helper · automatic checks</h2>
          <span style={{fontSize:10,color:agentState.authenticated?"var(--positive, #16805d)":"var(--muted)"}}>{agentState.authenticated?"PRIVATE WALLET SYNC ON":"TURN ON CLOUD SYNC"}</span>
        </div>
        {!agentState.authenticated?<p style={{fontSize:11,color:"var(--muted)",lineHeight:1.6,margin:"10px 0 0"}}>Turn on Cloud Sync to see automatic checks linked to this wallet. PPC only adds holdings after a complete wallet scan and a verified token match. Wallet transfer alerts also need a working Base connection.</p>:<>
          <p style={{fontSize:10,color:"var(--muted)",margin:"9px 0"}}>Company news and supported tokens checked every {agentState.monitoringIntervalHours} hour(s) · Wallet activity on Base checked every {agentState.transferMonitoringIntervalMinutes} minutes · {agentState.monitoringStatus.length} companies being checked · {agentState.alertEvents.length} recent findings</p>
          {agentState.monitoringStatus.length>0&&<div style={{display:"grid",gap:7}}>
            {agentState.monitoringStatus.map(item=>{
              const asset={symbol:item.symbol};
              const registryAsset=assetRecord(asset);
              let paused=[];
              try{const parsed=JSON.parse(item.paused_features||"[]");paused=Array.isArray(parsed)?parsed:[];}catch{}
              return <div key={item.symbol} style={{borderTop:"1px solid var(--line)",paddingTop:9,display:"grid",gap:5}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
                  <div style={{minWidth:0}}><AssetIdentity name={assetNameFor(registryAsset||asset)} symbol={item.symbol} logoUrl={logoFor(registryAsset||asset)} size={26}/><small style={{display:"block",fontSize:9,color:"var(--muted)",marginTop:3}}>{item.last_checked_at?"News checked "+new Date(item.last_checked_at).toLocaleString():"Awaiting news check"} · {Number(item.items_seen||0)} source items</small></div>
                  <span style={{fontSize:9,fontWeight:750,color:item.status==="success"?"var(--positive, #16805d)":"var(--amber)",flex:"0 0 auto"}}>{item.status==="success"?"NEWS HEALTHY":"NEWS NEEDS REVIEW"}</span>
                </div>
                <small style={{fontSize:9,color:item.token_status==="success"?"var(--positive, #16805d)":item.token_status==="error"?"var(--amber)":"var(--muted)"}}>Supported token list: {item.token_status==="success"?"checked":item.token_status==="error"?"needs review":"waiting for check / no exact match in supported list"}{item.token_last_checked_at?" · "+new Date(item.token_last_checked_at).toLocaleString():""}</small><small style={{fontSize:9,color:item.transfer_status==="success"?"var(--positive, #16805d)":item.transfer_status==="error"?"var(--amber)":"var(--muted)"}}>Wallet activity: {item.transfer_status==="success"?"checked":item.transfer_status==="catching_up"?"catching up":item.transfer_status==="baseline"?"baseline set":item.transfer_status==="not_configured"?"RPC not configured":item.transfer_status==="error"?"needs review":"pending"}{Number(item.transfer_last_scanned_block)>0?" · block "+Number(item.transfer_last_scanned_block).toLocaleString("en-US"):""}{item.transfer_last_checked_at?" · "+new Date(item.transfer_last_checked_at).toLocaleString():""}</small>{item.transfer_error&&<small style={{fontSize:9,color:"var(--amber)"}}>{item.transfer_error}</small>}
                <small style={{fontSize:9,color:"var(--muted)"}}>Total tokens issued: {item.total_supply||"—"} · Tokens linked to each share: {item.multiplier||"—"} · Features the company has paused: {paused.length?paused.join(", "):item.paused_features==="[]"?"none reported":"—"}</small>
                <small style={{fontSize:9,color:"var(--muted)"}}>Company reference price: {item.nav_price?"$"+item.nav_price:"—"} · Recent trading-pool price: {item.market_price_usd?"$"+item.market_price_usd:"—"} · Money available in trading pool: {item.liquidity_usd?"$"+Number(item.liquidity_usd).toLocaleString("en-US"):"—"}</small>
                {item.token_error&&<small style={{fontSize:9,color:"var(--amber)"}}>{item.token_error}</small>}
              </div>;
            })}
          </div>}
          {agentState.alertEvents.length>0?<div style={{display:"grid",gap:8,marginTop:12}}>
            <b style={{fontSize:10}}>Recent updates with source links</b>
            {agentState.alertEvents.slice(0,5).map(item=><article key={item.event_key} style={{borderTop:"1px solid var(--line)",paddingTop:8}}>
              <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",alignItems:"center"}}><div style={{display:"flex",alignItems:"center",gap:7,minWidth:0}}>{item.symbol&&<AssetIdentity name={assetNameFor({symbol:item.symbol})} symbol={item.symbol} logoUrl={logoFor({symbol:item.symbol})} size={26}/>}<b style={{fontSize:11}}>{item.title}</b></div><span style={{fontSize:9,color:"var(--brand)"}}>{item.priority||"Company development"}</span></div>
              <small style={{fontSize:9,color:"var(--muted)"}}>{item.published_at||item.created_at||"Date not available"}</small>
              {item.source_url&&<a href={item.source_url} target="_blank" rel="noreferrer" style={{display:"block",fontSize:10,color:"var(--brand)",marginTop:4}}>Open original source ↗</a>}
            </article>)}
          </div>:<p style={{fontSize:10,color:"var(--muted)",margin:"10px 0 0"}}>No automatic updates have been found for these companies yet.</p>}
        </>}
      </section>}
      {mode==="research"&&searchedAsset&&<section style={panel} aria-label="Selected verified asset">
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:14,flexWrap:"wrap"}}>
          <AssetIdentity name={assetNameFor(searchedAsset)} symbol={searchedAsset.symbol} logoUrl={logoFor(searchedAsset)} size={38}/>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <a className="trade-action-link trade-action-buy" href={"/trade?assetAddress="+encodeURIComponent(searchedAsset.address)+"&side=buy"} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",padding:"10px 13px",borderRadius:7,fontSize:11,fontWeight:750,textDecoration:"none"}}>Prepare to buy ↗</a>
            <a className="trade-action-link trade-action-sell" href={"/trade?assetAddress="+encodeURIComponent(searchedAsset.address)+"&side=sell"} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",padding:"10px 13px",borderRadius:7,fontSize:11,fontWeight:750,textDecoration:"none"}}>Prepare to sell ↗</a>
          </div>
        </div>
        <p style={{fontSize:10,color:"var(--muted)",margin:"10px 0 0"}}>Verified token on Base. Before any trade, PPC checks whether it is available to you and asks your wallet to approve.</p>
      </section>}
      {mode==="research"&&(searchedAsset||searchQuery.trim()||items.length>0||filings.length>0)&&<section style={panel} aria-label="Research sentiment overview">
        <article aria-label="Research news sentiment" style={{border:"1px solid var(--line2)",borderRadius:10,padding:14,marginBottom:16,background:"var(--surface2)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <div><b style={{fontSize:11,letterSpacing:".12em"}}>RESEARCH SENTIMENT</b><p style={{fontSize:9,color:"var(--muted)",margin:"3px 0"}}>Tone of dated news, official filings and the source findings in this research summary · not a price forecast</p></div>
            <div role="group" aria-label="Sentiment time window" style={{display:"flex",gap:5}}>
              {[7,30].map(days=><button key={days} type="button" aria-pressed={sentimentWindowDays===days} onClick={()=>changeSentimentWindow(days)} style={{border:"1px solid var(--line2)",borderRadius:6,padding:"6px 10px",fontSize:10,fontWeight:700,cursor:"pointer",background:sentimentWindowDays===days?"var(--brand)":"var(--surface)",color:sentimentWindowDays===days?"#fff":"var(--text)"}}>{days}D</button>)}
            </div>
          </div>
          {sentimentLoading&&<div role="status" aria-live="polite" style={{display:"flex",alignItems:"center",gap:8,fontSize:10,color:"var(--muted)",margin:"10px 0"}}><span aria-hidden="true" style={{width:12,height:12,border:"2px solid var(--line2)",borderTopColor:"var(--brand)",borderRadius:"50%",display:"inline-block",animation:"ppcSentimentSpin .8s linear infinite"}}/>Refreshing {sentimentWindowDays}-day news and analyzing sources…</div>}
          {sentimentError&&!sentimentLoading&&<p role="status" style={{fontSize:9,color:"var(--muted)",margin:"8px 0"}}>{sentimentError}</p>}
          {researchMeta?.partial&&<p role="status" style={{fontSize:9,color:"var(--muted)",margin:"8px 0 0"}}>Coverage is partial{Number(researchMeta?.diagnostics?.newsSearchFailures||0)>0?" · "+Number(researchMeta.diagnostics.newsSearchFailures)+" news searches failed":""}. {describeResearchNewsFailure(researchMeta?.diagnostics)||"The reading uses only retrieved evidence."}</p>}
          <div style={{display:"flex",alignItems:"baseline",gap:9,flexWrap:"wrap",margin:"12px 0 8px",opacity:sentimentLoading?0.45:1}}>
            <b style={{fontSize:22,letterSpacing:"-.04em"}}>{sentimentLoading?"Analyzing sentiment…":researchSentiment.label}</b>
            {researchSentiment.score!==null&&!sentimentLoading&&<span style={{fontSize:12,color:"var(--muted)",fontVariantNumeric:"tabular-nums"}}>Sentiment score: {researchSentiment.score>0?"+":""}{researchSentiment.score} / 100</span>}
            <span style={{fontSize:9,color:"var(--muted)"}}>{sentimentLoading?"":researchSentiment.count+" unique sources"}</span>
          </div>
          <div role="img" aria-label={researchSentiment.score===null?"Sentiment unavailable":"Sentiment score "+researchSentiment.score+" from minus 100 to plus 100"} style={{height:9,borderRadius:99,position:"relative",background:"linear-gradient(90deg,#c65a61 0%,#d9a36b 28%,#8995a5 50%,#69ad91 72%,#24866b 100%)",opacity:sentimentLoading?0.2:researchSentiment.score===null?.28:1}}>
            <span className="research-sentiment-indicator" style={{position:"absolute",top:-4,left:(sentimentLoading||researchSentiment.score===null?50:(researchSentiment.score+100)/2)+"%",transform:"translateX(-50%)",height:17,width:4,borderRadius:4,background:"var(--text)",boxShadow:"0 0 0 2px var(--surface)",transition:"left 850ms cubic-bezier(.22,1,.36,1)"}}/>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:8,color:"var(--muted)",marginTop:5}}><span>Bearish</span><span>Neutral</span><span>Bullish</span></div>
          {sentimentLoading?<p role="status" style={{fontSize:10,color:"var(--muted)",margin:"10px 0 0"}}>Retrieving news for the selected time window and recalculating the source-tone score.</p>:researchSentiment.score===null?<p role="status" style={{fontSize:10,color:"var(--muted)",margin:"10px 0 0"}}>{researchSentiment.insufficientReason||"Not enough dated source evidence for this window."}</p>:<div style={{display:"flex",gap:12,flexWrap:"wrap",fontSize:9,color:"var(--muted)",marginTop:10}}>
            <span>Sentiment trend: {researchSentiment.trend}</span><span>Primary sources: {researchSentiment.primaryCount}</span>
            <span>Positive / neutral / negative: {researchSentiment.positive} / {researchSentiment.neutral} / {researchSentiment.negative}</span>
            {researchSentiment.latestAt&&<span>Latest: {new Date(researchSentiment.latestAt).toLocaleDateString()}</span>}
          </div>}
          <details style={{marginTop:10}}>
            <summary style={{fontSize:9,color:"var(--brand)",cursor:"pointer"}}>Inspect sentiment evidence and methodology</summary>
            <p style={{fontSize:9,color:"var(--muted)",lineHeight:1.55}}>{researchSentiment.methodology}</p>
            {researchSentiment.evidence.length?researchSentiment.evidence.map((item,index)=><div key={(item.url||item.title)+index} style={{borderTop:"1px solid var(--line)",padding:"7px 0"}}>
              <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b style={{fontSize:10}}>{item.title}</b><span style={{fontSize:9,color:"var(--muted)"}}>{item.score>0?"Positive tone":item.score<0?"Negative tone":"Neutral tone"}</span></div>
              <p style={{fontSize:9,color:"var(--muted)",margin:"3px 0"}}>{item.source} · {new Date(item.publishedAt).toLocaleDateString()}{item.weight>1?" · primary source weight":""}</p>
              {item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{fontSize:9,color:"var(--brand)"}}>Open source ↗</a>}
            </div>):<p style={{fontSize:9,color:"var(--muted)"}}>No dated source evidence in this window.</p>}
          </details>
        </article>
      </section>}
      {mode==="research"&&(searchedAsset||searchQuery.trim()||items.length>0||filings.length>0)&&<AgentWorkflowCard asset={searchedAsset} analysisPayload={agentAnalysis} analysisStatus={agentAnalysisStatus} readOnlyTools={agentAnalysis?.readOnlyTools}/>}
      {mode==="research"&&(searchedAsset||searchQuery.trim()||items.length>0||filings.length>0)&&<section style={panel} aria-label="PPC research summary">
        
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0}}>PPC research summary</h2>
          <span style={{fontSize:10,color:"var(--brand)"}}>{researchBrief.freshness}</span>
        </div>
        
        <p style={{color:"var(--muted)",fontSize:12,lineHeight:1.65}}>{researchBrief.summary}</p>
        <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.5,margin:"-3px 0 10px"}}>The sentiment panel below uses these dated findings plus eligible source-linked agent evidence. It stays unavailable when the minimum source, date or tone requirements are not met.</p>
        <label style={{display:"flex",alignItems:"center",gap:8,fontSize:10,color:"var(--muted)",margin:"8px 0"}}><input type="checkbox" checked={portfolioContextEnabled} disabled={!portfolioContext.positions.length} onChange={event=>{setPortfolioContextEnabled(event.target.checked);try{localStorage.setItem("ppc:agent-portfolio-context-enabled",event.target.checked?"true":"false");}catch{}}}/> Include my latest holdings in this research</label>
        <p style={{fontSize:9,color:"var(--dim)",margin:"0 0 10px"}}>{portfolioContext.positions.length?portfolioContext.positions.length+" verified holdings matched by their unique token addresses · refreshed "+new Date(portfolioContext.fetchedAt).toLocaleString()+". No wallet address, balances or quantities are sent.": "Complete a real Portfolio scan to let this research include your latest holdings (available for 30 minutes)."}</p>
        {agentAnalysisStatus&&<p role="status" style={{fontSize:10,color:agentAnalysis?.status==="complete"?"var(--positive, #16805d)":"var(--muted)",margin:"6px 0 12px"}}>{agentAnalysisStatus}</p>}
        {agentAnalysis?.status!=="complete"&&agentAnalysis?.readOnlyTools&&<article style={{border:"1px solid var(--line2)",borderRadius:7,padding:12,margin:"8px 0 14px",background:"var(--surface2)"}}>
          <b style={{fontSize:10,letterSpacing:".08em"}}>INFORMATION CHECKS · NO TRADES</b>
          <p style={{fontSize:9,color:"var(--muted)",lineHeight:1.5,margin:"6px 0"}}>Supported token list: {agentAnalysis.readOnlyTools.registry||"not run"} · Base trading-pool prices: {agentAnalysis.readOnlyTools.market||"not run"} · company updates: {agentAnalysis.readOnlyTools.monitoring||"not run"} · wallet activity: {agentAnalysis.readOnlyTools.transferMonitoring||"not run"} · retrieved {agentAnalysis.toolsRetrievedAt||"time unavailable"}. These sources only read information. They do not create AI advice or a trade offer.</p>
          {agentAnalysis.evidence?.filter(item=>["TREG1","TDEX1","TMON1","TMON2","TMON3"].includes(item.id)&&item.url?.startsWith("https://")).map(source=><div key={source.id} style={{margin:"7px 0"}}>
            <a href={source.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"var(--brand)"}}>{source.title||source.id} ↗</a>
            <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.5,margin:"3px 0"}}>{source.excerpt||"Source record retrieved."}</p>
          </div>)}
        </article>}
        {agentAnalysis?.investigation?.steps?.length>0&&<article aria-label="Agent investigation activity" style={{border:"1px solid var(--line2)",borderRadius:7,padding:12,margin:"10px 0 14px",background:"var(--surface)"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b style={{fontSize:10,letterSpacing:".1em"}}>PPC AGENT · INVESTIGATION TRACE</b><span style={{fontSize:9,color:"var(--muted)"}}>{agentAnalysis.investigation.mode==="workers_ai_agent"?"Model-directed · read-only":"Fallback investigation"}</span></div>
          <p style={{fontSize:9,color:"var(--muted)",lineHeight:1.5,margin:"5px 0 8px"}}>The model selected from approved evidence checks. Every step is read-only; no wallet, transaction or signing action is available.</p>
          <ol style={{fontSize:10,color:"var(--muted)",lineHeight:1.6,margin:"0 0 0 17px",padding:0}}>
            {agentAnalysis.investigation.steps.map((step,index)=><li key={step.tool||"step"+index} style={{padding:"3px 0"}}><b style={{color:"var(--text)"}}>{String(step.tool||"Agent decision").replace(/_/g," ")}</b> · {step.status}{step.reason?" · "+step.reason:""}{step.evidenceIds?.length?" · evidence "+step.evidenceIds.join(", "):""}</li>)}
          </ol>
        </article>}
        {agentAnalysis?.status==="complete"&&agentAnalysis.analysis&&<article style={{border:"1px solid var(--line2)",borderRadius:7,padding:13,margin:"10px 0 16px",background:"var(--surface2)"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><b style={{fontSize:10,letterSpacing:".1em"}}>{agentAnalysis.mode==="deterministic"?"SUMMARY FROM AVAILABLE SOURCES":agentAnalysis.mode==="workers_ai_agent"?"AI AGENT · INVESTIGATION RESULT":"SUMMARY WRITTEN BY AI"}</b><span style={{fontSize:9,color:"var(--muted)"}}>{agentAnalysis.model||(agentAnalysis.mode==="deterministic"?"No AI inference":"Workers AI")}</span></div>
          {agentAnalysis.readOnlyTools&&<p style={{fontSize:9,color:"var(--dim)",lineHeight:1.5,margin:"6px 0"}}>Information checks · supported token list: {agentAnalysis.readOnlyTools.registry||"not run"} · Base trading-pool prices: {agentAnalysis.readOnlyTools.market||"not run"} · retrieved {agentAnalysis.toolsRetrievedAt||"time unavailable"}</p>}
          {agentAnalysis.analysis.evidenceAssessment&&<section aria-label="Sources found" style={{borderTop:"1px solid var(--line)",paddingTop:9,marginTop:8}}>
            <b style={{fontSize:10}}>Sources found</b>
            <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.55,margin:"5px 0"}}>{agentAnalysis.analysis.evidenceAssessment.primarySourceCount} official company or regulator source(s) · {agentAnalysis.analysis.evidenceAssessment.discoveryLeadCount} news result(s) to check · {agentAnalysis.analysis.evidenceAssessment.marketObservationCount} trading-pool price check(s) · {agentAnalysis.analysis.evidenceAssessment.operationalSnapshotCount} automatic check record(s).</p>
            {agentAnalysis.analysis.evidenceAssessment.limitations?.map((item,index)=><p key={"coverage"+index} style={{fontSize:9,color:"var(--dim)",lineHeight:1.5,margin:"3px 0"}}>{item}</p>)}
          </section>}
          {agentAnalysis.analysis.scenarioConditions&&<section aria-label="Things to watch for" style={{borderTop:"1px solid var(--line)",paddingTop:9,marginTop:9}}>
            <b style={{fontSize:10}}>Things to watch for</b>
            <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.5,margin:"4px 0"}}>{agentAnalysis.analysis.scenarioConditions.coverageNote}</p>
            {agentAnalysis.analysis.scenarioConditions.scenarios?.map((scenario,index)=><div key={scenario.type+index} style={{margin:"7px 0"}}>
              <b style={{fontSize:10}}>{scenario.title}</b>
              <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.55,margin:"3px 0"}}>{scenario.condition}</p>
              <p style={{fontSize:9,color:"var(--dim)",margin:"2px 0"}}>Sources: {scenario.evidenceIds.map((id,sourceIndex)=>{const source=agentAnalysis.evidence?.find(item=>item.id===id);return source?.url?.startsWith("https://")?<a key={id+sourceIndex} href={source.url} target="_blank" rel="noreferrer" style={{color:"var(--brand)",marginRight:7}}>{id} ↗</a>:<span key={id+sourceIndex} style={{marginRight:7}}>{id}</span>;})}</p>
            </div>)}
            <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.5,margin:"5px 0"}}>{agentAnalysis.analysis.scenarioConditions.caveat}</p>
          </section>}
          <p style={{fontSize:12,lineHeight:1.65,margin:"9px 0"}}>{agentAnalysis.analysis.summary}</p>
          <b style={{fontSize:10}}>What changed</b><p style={{fontSize:11,color:"var(--muted)",lineHeight:1.6,margin:"4px 0 10px"}}>{agentAnalysis.analysis.whatChanged}</p>
          <b style={{fontSize:10}}>Why it may matter</b><p style={{fontSize:11,color:"var(--muted)",lineHeight:1.6,margin:"4px 0 10px"}}>{agentAnalysis.analysis.whyItMatters}</p>
          {agentAnalysis.analysis.recommendation&&<section aria-label="Recommended next step" style={{border:"1px solid var(--line2)",borderRadius:6,padding:10,margin:"10px 0",background:"var(--surface)"}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b style={{fontSize:10}}>PPC RECOMMENDS · NEXT RESEARCH STEP</b><span style={{fontSize:9,color:"var(--muted)"}}>Evidence: {agentAnalysis.analysis.recommendation.evidenceCoverage==="multiple_primary_sources"?"multiple primary sources":agentAnalysis.analysis.recommendation.evidenceCoverage==="one_primary_source"?"one primary source":"no primary source"}</span></div>
            <p style={{fontSize:12,fontWeight:700,margin:"6px 0"}}>{agentAnalysis.analysis.recommendation.label}</p>
            <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.55,margin:"4px 0"}}>{agentAnalysis.analysis.recommendation.rationale}</p>
            {agentAnalysis.analysis.recommendation.risks?.length>0&&<p style={{fontSize:9,color:"var(--dim)",lineHeight:1.5,margin:"5px 0"}}>Still to check: {agentAnalysis.analysis.recommendation.risks.join(" · ")}</p>}
            <p style={{fontSize:9,color:"var(--dim)",margin:"5px 0 0"}}>This is a suggested research workflow, not a buy/sell instruction. No trade is authorized or executed; review the sources and make your own decision.</p>
          </section>}
          {agentAnalysis.analysis.affectedPositions?.length>0&&<><b style={{fontSize:10}}>Potentially affected positions</b><ul style={{fontSize:10,color:"var(--muted)",lineHeight:1.6,margin:"5px 0 10px",paddingLeft:18}}>{agentAnalysis.analysis.affectedPositions.map(item=><li key={item.symbol}>{item.symbol}: {item.reason}</li>)}</ul></>}
          {agentAnalysis.analysis.uncertainties?.length>0&&<><b style={{fontSize:10}}>What is still unknown</b><ul style={{fontSize:10,color:"var(--muted)",lineHeight:1.6,margin:"5px 0 10px",paddingLeft:18}}>{agentAnalysis.analysis.uncertainties.map((item,index)=><li key={index}>{item}</li>)}</ul></>}
          {agentAnalysis.analysis.invalidationConditions?.length>0&&<><b style={{fontSize:10}}>What could change this summary</b><ul style={{fontSize:10,color:"var(--muted)",lineHeight:1.6,margin:"5px 0 10px",paddingLeft:18}}>{agentAnalysis.analysis.invalidationConditions.map((item,index)=><li key={index}>{item}</li>)}</ul></>}
          <div style={{display:"flex",gap:12,flexWrap:"wrap",marginTop:8}}>
            {agentAnalysis.analysis.supportingEvidenceIds?.map(id=>{const source=agentAnalysis.evidence?.find(item=>item.id===id);return source?.url?<a key={"s"+id} href={source.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"var(--brand)"}}>Supports this: {source.title||id} ↗</a>:null;})}
            {agentAnalysis.analysis.contraryEvidenceIds?.map(id=>{const source=agentAnalysis.evidence?.find(item=>item.id===id);return source?.url?<a key={"c"+id} href={source.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"var(--muted)"}}>Points the other way: {source.title||id} ↗</a>:null;})}
          </div>
          {agentAnalysis.evidence?.filter(item=>item.id==="TREG1"||item.id==="TDEX1").map(source=>source.url?.startsWith("https://")&&<p key={source.id} style={{fontSize:9,color:"var(--muted)",lineHeight:1.5,margin:"5px 0"}}>Information source · <a href={source.url} target="_blank" rel="noreferrer" style={{color:"var(--brand)"}}>{source.title||source.id} ↗</a> · retrieved {source.retrievedAt||"time unavailable"}</p>)}
          <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.55,margin:"10px 0 0"}}>{agentAnalysis.analysis.caveat}</p>
        </article>}

        {researchMeta&&<div role="status" style={{fontSize:10,color:researchMeta.partial?"var(--amber)":"var(--muted)",margin:"5px 0 12px"}}>
          Information check: {researchMeta.partial?"Some sources missing":"Complete"}{researchMeta.fetchedAt?" · checked "+new Date(researchMeta.fetchedAt).toLocaleString():""}
          {researchMeta.diagnostics?.secError?" · SEC: "+researchMeta.diagnostics.secError:""}
          {Number(researchMeta.diagnostics?.newsSearchFailures||0)>0?" · "+researchMeta.diagnostics.newsSearchFailures+" news search failure(s)":""}
          {researchMeta.diagnostics?.newsProvider==="GDELT DOC 2.0"&&<> · English-language news index: <a href="https://www.gdeltproject.org/" target="_blank" rel="noreferrer" style={{color:"var(--brand)"}}>GDELT Project ↗</a></>}
          {researchMeta.error?" · "+researchMeta.error:""}
        </div>}

        <div style={{display:"grid",gap:10}}>
          {researchBrief.findings.map((finding,index)=><article key={(finding.url||finding.title)+index} style={{borderTop:"1px solid var(--line)",paddingTop:10}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><b style={{fontSize:12}}>{finding.title}</b><span style={{fontSize:10,color:"var(--brand)"}}>{finding.review}</span></div>
            <p style={{fontSize:10,color:"var(--muted)",margin:"4px 0"}}>{finding.label} · {finding.source} · {finding.date||"Date unavailable"}</p>
            <p style={{fontSize:11,color:"var(--muted)",margin:"4px 0"}}>{finding.note}</p>
            {finding.url&&<a href={finding.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"var(--brand)"}}>Open original source ↗</a>}
          </article>)}
        </div>
        {researchBrief.scenarios.length>0&&<><h3 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",margin:"16px 0 7px"}}>Possible outcomes to check</h3>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:9}}>
          {researchBrief.scenarios.map(scenario=><article key={scenario.label} style={{border:"1px solid var(--line)",borderRadius:7,padding:11,background:"var(--surface2)"}}>
            <b style={{fontSize:11}}>{scenario.label}</b>
            <p style={{fontSize:11,color:"var(--muted)",lineHeight:1.6,margin:"7px 0"}}>{scenario.condition}</p>
            <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.55,margin:0}}>{scenario.verify}</p>
          </article>)}
        </div>
        <p style={{fontSize:10,color:"var(--dim)",margin:"8px 0 0"}}>{researchBrief.scenarioNote}</p></> }
        <h3 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",margin:"16px 0 7px"}}>What to verify next</h3>
        <ul style={{margin:0,paddingLeft:18,color:"var(--muted)",fontSize:11,lineHeight:1.7}}>{researchBrief.verificationSteps.map(step=><li key={step}>{step}</li>)}</ul>
        <p style={{fontSize:10,color:"var(--dim)",margin:"12px 0 0"}}>{researchBrief.limitation}</p>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",marginTop:12}}>
          <button type="button" onClick={saveResearchSnapshot} disabled={!canSaveResearchSnapshot} style={{...btn,opacity:canSaveResearchSnapshot?1:.5}}>Save this research and its sources</button>
          <span role="status" style={{fontSize:10,color:"var(--muted)"}}>{snapshotMessage}</span>
          <span style={{fontSize:9,color:"var(--dim)"}}>Saved in this browser with source links and the time they were checked.</span>
        </div>
      </section>}
      {(mode==="signals"||mode==="research")&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Latest company updates</h2><span style={{color:"var(--brand)",fontSize:10}}>{items.length} source items</span></div>
        <p style={{color:"var(--dim)",fontSize:10}}>{status}</p>
        {<div className="signals-results-list" aria-live="polite">{items.length?items.slice((issuerPage-1)*5,issuerPage*5).map((item,i)=><article key={item.url||i} className="signals-result-row" style={{padding:"13px 0",borderTop:"1px solid var(--line)"}}>{(item.symbol||selectedSymbol)&&<AssetIdentity name={assetNameFor({symbol:item.symbol||selectedSymbol})} symbol={item.symbol||selectedSymbol} logoUrl={logoFor({symbol:item.symbol||selectedSymbol})} size={28}/>}<b>{item.title}</b><p style={{color:"var(--muted)",fontSize:11}}>{item.symbol||""} · {item.source||item.publisher||"External source"} · {item.publishedAt||"Date unavailable"}</p>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"var(--brand)"}}>Review source ↗</a>}</article>):<p style={{color:"var(--muted)"}}>No news results were found. Try a different company name, stock code or question.</p>}</div>}<Pagination total={items.length} page={issuerPage} pageSize={5} onChange={setIssuerPage}/>
      </section>}

      {mode==="saved"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0,color:"var(--brand)"}}>Companies you follow</h2><span style={{color:"var(--brand)",fontSize:10}}>{saved.length} saved</span></div>
        {saved.length?companyRows:<p style={{color:"var(--muted)",fontSize:11}}>You are not following any companies yet. Open Following to find supported companies. They will also appear in related portfolio views.</p>}<Pagination total={saved.length} page={companiesPage} pageSize={5} onChange={setCompaniesPage}/>
        <p style={{fontSize:10,color:"var(--dim)",marginTop:18}}>Your followed companies are shared across Portfolio and Research in this browser.</p>
      </section>}

      {mode==="money-train"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:0,color:"var(--brand)"}}>Companies you follow</h2><span style={{color:"var(--brand)",fontSize:10}}>{saved.length} companies</span></div>
        <p style={{color:"var(--muted)",fontSize:11}}>Every company you follow appears here. This list helps you keep track; it is not a trade or performance report.</p>
        {saved.length?companyRows:<p style={{color:"var(--muted)",fontSize:11}}>You are not following any companies yet. Add a supported company to start.</p>}<Pagination total={saved.length} page={companiesPage} pageSize={5} onChange={setCompaniesPage}/>
        <a href="/watchlist" style={{display:"inline-block",marginTop:16,color:"var(--brand)",fontSize:11}}>Add companies ↗</a>
      </section>}

      {mode==="investigations"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          <div><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",margin:"0 0 5px",color:"var(--brand)"}}>Research notes</h2><p style={{color:"var(--muted)",fontSize:11,margin:0}}>Write down questions, things to check and next steps. Your notes stay in this browser.</p></div>
          <span style={{color:"var(--brand)",fontSize:10}}>{notes.length} saved notes</span>
        </div>
        <form onSubmit={saveNote} style={{display:"grid",gap:10,marginTop:18,padding:14,border:"1px solid var(--line2)",background:"var(--surface2)"}}>
          <label style={{display:"grid",gap:6,color:"var(--muted)",fontSize:10,fontWeight:700}}>RELATED COMPANY YOU FOLLOW · OPTIONAL
            <select value={selectedAddress} onChange={event=>setSelectedAddress(event.target.value)} style={field}>
              <option value="">General investigation</option>
              {saved.map(company=><option key={company.address} value={company.address}>{company.name||company.symbol} ({company.symbol})</option>)}
            </select>
          </label>
          <label style={{display:"grid",gap:6,color:"var(--muted)",fontSize:10,fontWeight:700}}>RESEARCH NOTES
            <textarea value={noteDraft} onChange={event=>setNoteDraft(event.target.value)} rows={4} maxLength={5000} required placeholder="Record the question, evidence to verify, risks, and next steps…" style={{...field,resize:"vertical"}} />
          </label>
          <button type="submit" disabled={!noteDraft.trim()} style={{...btn,justifySelf:"start",opacity:noteDraft.trim()?1:.5}}>Save note</button>
        </form>
        <div style={{marginTop:18}}>
          {notes.length ? (
            notes.slice((notesPage-1)*5,notesPage*5).map(note => (
              <article key={note.id} style={{padding:"13px 0",borderTop:"1px solid var(--line)"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12}}>
                  <div>{note.symbol ? <AssetIdentity name={note.name||note.symbol} symbol={note.symbol} logoUrl={logoFor(note)} size={30}/> : <b>{note.name||"General investigation"}</b>}<p style={{color:"var(--dim)",fontSize:10,margin:"3px 0 8px"}}>{note.createdAt ? new Date(note.createdAt).toLocaleString() : "Saved note"}</p></div>
                  <button type="button" onClick={()=>deleteNote(note.id)} style={{background:"transparent",border:"1px solid var(--line2)",color:"var(--muted)",padding:"5px 8px",fontSize:10}}>Delete</button>
                </div>
                <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",color:"var(--muted)",fontSize:11,margin:0}}>{note.body}</p>
                {note.type === "research_snapshot" ? (
                  <div style={{marginTop:9}}>
                    <p style={{fontSize:9,color:"var(--dim)",margin:"0 0 6px"}}>Saved research · {note.partial ? "Some sources unavailable" : "Sources checked"}{note.freshness ? " · "+note.freshness : ""}{note.sourceFetchedAt ? " · source check "+new Date(note.sourceFetchedAt).toLocaleString() : ""}</p>
                    {note.evidence?.map(source => (
                      <div key={source.id+source.url} style={{display:"flex",gap:8,alignItems:"baseline",flexWrap:"wrap",padding:"3px 0"}}>
                        <span style={{fontSize:9,color:"var(--dim)"}}>{source.id} · {source.kind} · {source.source} · {source.publishedAt||"Date unavailable"}</span>
                        <a href={source.url} target="_blank" rel="noreferrer" style={{fontSize:10,color:"var(--brand)"}}>{source.title} ↗</a>
                      </div>
                    ))}
                    {note.interpretation ? (
                      <article style={{marginTop:9,padding:9,border:"1px solid var(--line)",borderRadius:5}}>
                        <b style={{fontSize:9}}>Saved PPC summary{note.interpretation.model ? " · "+note.interpretation.model : ""}</b>
                        <p style={{fontSize:11,color:"var(--muted)",lineHeight:1.6,margin:"5px 0"}}>{note.interpretation.summary}</p>
                        <p style={{fontSize:10,color:"var(--muted)",margin:"4px 0"}}>{note.interpretation.whatChanged}</p>
                        <p style={{fontSize:10,color:"var(--muted)",margin:"4px 0"}}>{note.interpretation.whyItMatters}</p>
                        {note.interpretation.affectedPositions?.map((position,index)=><p key={index} style={{fontSize:9,color:"var(--muted)",margin:"3px 0"}}>{position.symbol}: {position.reason}</p>)}
                        <p style={{fontSize:9,color:"var(--dim)",margin:"5px 0"}}>Next step: {note.interpretation.nextStep==="monitor"?"Keep checking for updates":note.interpretation.nextStep==="human_review"?"Ask someone to review":"Read more sources"} · sources supporting this: {note.interpretation.supportingEvidenceIds.join(", ")||"none"} · sources that disagree: {note.interpretation.contraryEvidenceIds.join(", ")||"none"}</p>
                        {note.interpretation.uncertainties?.map((item,index)=><p key={"u"+index} style={{fontSize:9,color:"var(--muted)",margin:"3px 0"}}>What is still unknown: {item}</p>)}
                        {note.interpretation.invalidationConditions?.map((item,index)=><p key={"i"+index} style={{fontSize:9,color:"var(--muted)",margin:"3px 0"}}>What could change this: {item}</p>)}
                        <p style={{fontSize:9,color:"var(--dim)",margin:"5px 0 0"}}>{note.interpretation.caveat}</p>
                      </article>
                    ) : null}
                    {note.scenarios?.length > 0 ? <p style={{fontSize:10,color:"var(--muted)",margin:"6px 0 0"}}>Possible outcomes to check: {note.scenarios.map(item=>item.label).filter(Boolean).join(" · ")}</p> : null}
                  </div>
                ) : null}
              </article>
            ))
          ) : (
            <p style={{color:"var(--muted)",fontSize:11}}>No investigation notes yet. Add a note above to start a research log.</p>
          )}
          <Pagination total={notes.length} page={notesPage} pageSize={5} onChange={setNotesPage}/>
        </div>
      </section>}
      {mode==="dossiers"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Company report</h2>
        <p style={{color:"var(--muted)",fontSize:11}}>Search for any company above. You do not need to follow a company before viewing its report.</p>
        {dossierSubject&&<div style={{marginTop:22,paddingTop:18,borderTop:"1px solid var(--line)"}}>
          <div style={{color:"var(--brand)",fontSize:10,letterSpacing:".12em"}}>SELECTED COMPANY REPORT</div><div style={{margin:"7px 0"}}><AssetIdentity name={assetNameFor(dossierSubject)} symbol={dossierSubject.symbol} logoUrl={logoFor(dossierSubject)} size={38}/></div><div style={{color:"var(--muted)",fontSize:10,overflowWrap:"anywhere"}}>{dossierSubject.address}</div><p style={{color:"var(--muted)",fontSize:10}}>{status}</p>
          <h4 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",marginTop:20}}>Company updates</h4>
          {items.length?items.slice((issuerPage-1)*5,issuerPage*5).map((item,i)=><article key={item.url||i} style={{padding:"10px 0",borderTop:"1px solid var(--line)"}}><div style={{display:"flex",alignItems:"center",gap:7}}>{(item.symbol||dossierSubject.symbol)&&<AssetIdentity name={assetNameFor({symbol:item.symbol||dossierSubject.symbol})} symbol={item.symbol||dossierSubject.symbol} logoUrl={logoFor({symbol:item.symbol||dossierSubject.symbol})} size={26}/>}<b>{item.title}</b></div><p style={{color:"var(--muted)",fontSize:10}}>{item.source} · {item.publishedAt}</p>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"var(--brand)",fontSize:10}}>Original source ↗</a>}</article>):<p style={{color:"var(--muted)",fontSize:11}}>No company news was found.</p>}<Pagination total={items.length} page={issuerPage} pageSize={5} onChange={setIssuerPage}/>
        </div>}
      </section>}

      {mode==="evidence"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Official documents and other sources</h2><p style={{color:"var(--muted)",fontSize:10}}>{status}</p>
        <p style={{color:"var(--muted)",fontSize:11}}>Review an official filing or news story and save your notes privately to Cloud Sync.</p>
        <label style={{display:"grid",gap:6,maxWidth:520,color:"var(--muted)",fontSize:10,marginTop:14}}>Wallet address this information relates to<input value={targetWallet} onChange={event=>setTargetWallet(event.target.value)} placeholder="0x…" spellCheck="false" style={{background:"var(--surface2)",border:"1px solid var(--line2)",color:"var(--text)",padding:10,font:"inherit"}} /></label>
        <h3 style={{fontSize:11,marginTop:22}}>Company filings with the SEC (U.S. regulator)</h3>
        {filings.length?filings.slice((filingsPage-1)*5,filingsPage*5).map((filing,i)=><article key={filing.url||i} style={{padding:"11px 0",borderTop:"1px solid var(--line)"}}><div style={{display:"flex",alignItems:"center",gap:7}}>{filing.ticker&&<AssetIdentity name={assetNameFor({symbol:filing.ticker})} symbol={filing.ticker} logoUrl={logoFor({symbol:filing.ticker})} size={26}/>}{!filing.ticker&&selectedSymbol&&<AssetIdentity name={assetNameFor({symbol:selectedSymbol})} symbol={selectedSymbol} logoUrl={logoFor({symbol:selectedSymbol})} size={26}/>}<b>{filing.company||filing.name||filing.ticker||"Company filing"} · {filing.form||"SEC filing"}</b></div><p style={{color:"var(--muted)",fontSize:10}}>{filing.filedAt||filing.filingDate||"Filing date unavailable"}</p><div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>{filing.url&&<a href={filing.url} target="_blank" rel="noreferrer" style={{color:"var(--brand)",fontSize:10}}>Open official filing ↗</a>}{filing.url&&<button type="button" onClick={()=>openEvidenceReview({url:filing.url,title:(filing.company||filing.name||filing.ticker||"Issuer filing")+" · "+(filing.form||"SEC filing"),source:"SEC",symbol:filing.ticker||selectedSymbol})} style={{background:"transparent",border:"1px solid var(--line2)",color:"var(--brand)",padding:"5px 8px",fontSize:10}}>Check this source</button>}</div></article>):<p style={{color:"var(--muted)",fontSize:11}}>No company filings were found. Search for a company above to see its official documents.</p>}<Pagination total={filings.length} page={filingsPage} pageSize={5} onChange={setFilingsPage}/>
        <h3 style={{fontSize:11,marginTop:20}}>News results to check</h3>
        {items.length?items.slice((issuerPage-1)*5,issuerPage*5).map((item,i)=><article key={item.url||i} style={{padding:"11px 0",borderTop:"1px solid var(--line)"}}><div style={{display:"flex",alignItems:"center",gap:7,minWidth:0}}>{item.symbol&&<AssetIdentity name={assetNameFor({symbol:item.symbol})} symbol={item.symbol} logoUrl={logoFor({symbol:item.symbol})} size={26}/>}{!item.symbol&&selectedSymbol&&<AssetIdentity name={assetNameFor({symbol:selectedSymbol})} symbol={selectedSymbol} logoUrl={logoFor({symbol:selectedSymbol})} size={26}/>}<b>{item.title}</b></div><p style={{color:"var(--muted)",fontSize:10}}>{item.source} · {item.publishedAt}</p><div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>{item.url&&<a href={item.url} target="_blank" rel="noreferrer" style={{color:"var(--brand)",fontSize:10}}>Open news story ↗</a>}{item.url&&<button type="button" onClick={()=>openEvidenceReview({url:item.url,title:item.title,description:item.description,source:item.source,symbol:item.symbol||selectedSymbol})} style={{background:"transparent",border:"1px solid var(--line2)",color:"var(--brand)",padding:"5px 8px",fontSize:10}}>Check this source</button>}</div></article>):<p style={{color:"var(--muted)",fontSize:11}}>No news discovery items returned. Search above to load source material.</p>}<Pagination total={items.length} page={issuerPage} pageSize={5} onChange={setIssuerPage}/>
        {reviewSource&&<form onSubmit={saveEvidenceReview} style={{display:"grid",gap:10,border:"1px solid var(--line2)",padding:14,marginTop:18,background:"var(--surface2)"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center"}}><b style={{fontSize:11}}>Check this source</b><button type="button" onClick={()=>setReviewSource(null)} style={{background:"transparent",border:0,color:"var(--muted)"}}>Close</button></div>
          <div style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>{reviewSource.symbol&&<AssetIdentity name={assetNameFor({symbol:reviewSource.symbol})} symbol={reviewSource.symbol} logoUrl={logoFor({symbol:reviewSource.symbol})} size={26}/>}<b style={{fontSize:12}}>{reviewSource.title}</b></div><a href={reviewSource.url} target="_blank" rel="noreferrer" style={{color:"var(--brand)",fontSize:10,overflowWrap:"anywhere"}}>Open original source ↗</a>
          <label style={{display:"grid",gap:5,color:"var(--muted)",fontSize:10}}>How reliable is this source?<select value={reviewStatus} onChange={event=>setReviewStatus(event.target.value)} style={{background:"var(--surface2)",border:"1px solid var(--line2)",color:"var(--text)",padding:9}}><option value="confirmed">Looks correct</option><option value="challenged">Does not match</option><option value="unresolved">Not sure yet</option></select></label>
          <label style={{display:"grid",gap:5,color:"var(--muted)",fontSize:10}}>Why you chose this / your notes<textarea value={reviewRationale} onChange={event=>setReviewRationale(event.target.value)} rows={3} maxLength={2000} placeholder="Explain what this source shows or what still needs checking…" style={{background:"var(--surface2)",border:"1px solid var(--line2)",color:"var(--text)",padding:9,font:"inherit",resize:"vertical"}} /></label>
          <button type="submit" disabled={reviewBusy||reviewLoading||!targetWallet.trim()} style={{justifySelf:"start",background:"var(--brand)",border:"1px solid var(--line2)",color:"var(--brand-contrast, #fff)",padding:"8px 12px",fontWeight:750,fontSize:10,opacity:reviewBusy?0.6:1}}>{reviewBusy?"Saving…":"Save private note"}</button>
        </form>}
        {reviewMessage&&<p role="status" style={{color:"var(--brand)",fontSize:10}}>{reviewMessage}</p>}
        <section style={{borderTop:"1px solid var(--line)",marginTop:20,paddingTop:16}}><div style={{display:"flex",justifyContent:"space-between",gap:10}}><b style={{fontSize:11}}>Your saved source notes</b><span style={{color:"var(--muted)",fontSize:10}}>{reviewLoading?"Loading…":cloudReviews.length+" reviews"}</span></div>
          {cloudReviews.length?cloudReviews.slice((reviewsPage-1)*5,reviewsPage*5).map(review=><article key={review.review_key+review.wallet_address} style={{padding:"10px 0",borderTop:"1px solid var(--line)"}}><div style={{display:"flex",alignItems:"center",gap:7}}>{review.symbol&&<AssetIdentity name={assetNameFor({symbol:review.symbol})} symbol={review.symbol} logoUrl={logoFor({symbol:review.symbol})} size={26}/>}<b style={{fontSize:11}}>{review.source_title}</b></div><p style={{color:"var(--muted)",fontSize:10}}>{review.status} · {review.reviewed_at||"Review saved"} · {review.wallet_address}</p>{review.rationale&&<p style={{color:"var(--muted)",fontSize:11,whiteSpace:"pre-wrap"}}>{review.rationale}</p>}{review.source_url&&<a href={review.source_url} target="_blank" rel="noreferrer" style={{color:"var(--brand)",fontSize:10}}>Original source ↗</a>}</article>):<p style={{color:"var(--muted)",fontSize:11}}>You have not saved any private source notes yet. Turn on Cloud Sync to save notes.</p>}<Pagination total={cloudReviews.length} page={reviewsPage} pageSize={5} onChange={setReviewsPage}/>
        </section>
        <p style={{color:"var(--dim)",fontSize:10,marginTop:18}}>Company filings with the SEC (the U.S. securities regulator) are official records. News stories are useful starting points, but check the original source before relying on them. Your source reviews are private to the wallet connected to Cloud Sync.</p>
      </section>}
      {mode==="connections"&&<section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12}}><h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase",color:"var(--brand)"}}>Supported tokens on Base</h2><span style={{color:"var(--brand)",fontSize:10}}>{saved.length} tokens</span></div>
        <p style={{color:"var(--muted)",fontSize:11}}>This list shows supported tokens on Base. It does not yet show who owns each token or how tokens move between wallets. To show who holds each token, PPC would need a complete record of token transfers and balances. It does not guess this information.</p>
        {searchedAsset&&<article style={{border:"1px solid var(--line2)",padding:14,marginTop:14,background:"var(--surface2)"}}><div style={{color:"var(--brand)",fontSize:9,letterSpacing:".1em"}}>VERIFIED TOKEN ON BASE</div><AssetIdentity name={assetNameFor(searchedAsset)} symbol={searchedAsset.symbol} logoUrl={logoFor(searchedAsset)} size={36}/><div style={{color:"var(--dim)",fontSize:9,overflowWrap:"anywhere",marginTop:9}}>{searchedAsset.address}</div></article>}
        {saved.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,marginTop:18}}>{saved.slice((companiesPage-1)*5,companiesPage*5).map(company=><article key={company.address} style={{border:"1px solid var(--line2)",padding:14,background:"var(--surface2)"}}><div style={{color:"var(--brand)",fontSize:9,letterSpacing:".1em"}}>VERIFIED TOKEN ON BASE</div><AssetIdentity name={assetNameFor(company)} symbol={company.symbol} logoUrl={logoFor(company)} size={34}/><div style={{color:"var(--dim)",fontSize:9,overflowWrap:"anywhere",marginTop:9}}>{company.address}</div><a href={"/portfolio"} style={{display:"inline-block",color:"var(--brand)",fontSize:10,marginTop:12}}>View token in portfolio ↗</a></article>)}</div>:<p style={{color:"var(--muted)",fontSize:11}}>Search above to look up any supported token. You do not need to follow it first.</p>}<Pagination total={saved.length} page={companiesPage} pageSize={5} onChange={setCompaniesPage}/>
      </section>}

      {mode==="settings"&&<section style={panel}>
        <h2 style={{fontSize:12,letterSpacing:".12em",textTransform:"uppercase"}}>Workspace data controls</h2>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,margin:"16px 0"}}>
          <article style={{border:"1px solid var(--line2)",padding:14}}><small style={{color:"var(--muted)"}}>Companies you follow</small><div style={{fontSize:24,marginTop:6}}>{saved.length}</div></article>
          <article style={{border:"1px solid var(--line2)",padding:14}}><small style={{color:"var(--muted)"}}>Investigation notes</small><div style={{fontSize:24,marginTop:6}}>{notes.length}</div></article>
          <article style={{border:"1px solid var(--line2)",padding:14}}><small style={{color:"var(--muted)"}}>Network</small><div style={{fontSize:14,marginTop:11,display:"flex",alignItems:"center",gap:6}}><BaseMark/> Base network · Wallet stays under your control</div></article>
        </div>
        <p style={{color:"var(--muted)",fontSize:11,lineHeight:1.7}}>Companies you follow and saved research notes are stored in this browser. You can check public wallet information without connecting your wallet. Cloud Sync is a separate optional feature.</p>
        <h3 style={{fontSize:10,letterSpacing:".12em",textTransform:"uppercase",color:"var(--brand)",margin:"22px 0 10px"}}>Workspace configuration</h3>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10}}>
          <article className="settings-config-card" style={{border:"1px solid var(--line)",borderRadius:7,padding:13,background:"var(--surface)"}}><b style={{fontSize:11}}>Appearance</b><p style={{fontSize:10,color:"var(--muted)",margin:"6px 0 10px"}}>Choose the interface theme for this browser.</p><div className="theme-switch" role="group" aria-label="Appearance theme"><button type="button" aria-pressed={theme==="light"} className={theme==="light"?"selected":""} onClick={()=>setTheme("light")}>Light</button><button type="button" aria-pressed={theme==="dark"} className={theme==="dark"?"selected":""} onClick={()=>setTheme("dark")}>Dark</button></div></article>
          <article style={{border:"1px solid var(--line)",borderRadius:7,padding:13,background:"var(--surface)"}}><b style={{fontSize:11}}>Network access</b><p style={{fontSize:10,color:"var(--muted)",margin:"6px 0 0",display:"flex",alignItems:"center",gap:6}}><BaseMark/> Base Mainnet · read-only contract and balance reads</p></article>
          <article style={{border:"1px solid var(--line)",borderRadius:7,padding:13,background:"var(--surface)"}}><b style={{fontSize:11}}>Research sources</b><p style={{fontSize:10,color:"var(--muted)",margin:"6px 0 0"}}>Official company filings and news stories</p></article>
          <article style={{border:"1px solid var(--line)",borderRadius:7,padding:13,background:"var(--surface)"}}><b style={{fontSize:11}}>Private sync & alerts</b><p style={{fontSize:10,color:"var(--muted)",margin:"6px 0 10px"}}>Manage Cloud Sync, email alerts and background push notifications for your connected wallet.</p><button type="button" onClick={()=>window.dispatchEvent(new Event("ppc:open-cloud-sync"))} style={{border:"1px solid var(--line2)",borderRadius:6,padding:"7px 9px",background:"var(--surface2)",color:"var(--text)",fontSize:10,fontWeight:750}}>Open sync & notification settings</button></article>
          <article style={{border:"1px solid var(--line)",borderRadius:7,padding:13,background:"var(--surface)"}}><b style={{fontSize:11}}>Local workspace data</b><p style={{fontSize:10,color:"var(--muted)",margin:"6px 0 0"}}>{saved.length} companies you follow and {notes.length} research notes in this browser</p></article>
        </div>
        <button onClick={clearLocalData} style={{...btn,background:"var(--surface2)",color:"var(--red)",borderColor:"var(--line2)",marginTop:16}}>Clear browser workspace data</button>
        {settingsMessage&&<p role="status" style={{color:"var(--brand)",fontSize:11}}>{settingsMessage}</p>}
      </section>}

      <footer style={{borderTop:"1px solid var(--line)",marginTop:34,paddingTop:16,color:"var(--dim)",fontSize:10}}>Independent research context. Market data is informational; any trade requires your explicit wallet authorization. Not investment advice.</footer>
  </>;
}
