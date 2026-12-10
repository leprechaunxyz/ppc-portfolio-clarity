"use client";

import { useState } from "react";
import NativePage from "./NativePage";

const TABS = [
  { id: "research", label: "Research", title: "Research", eyebrow: "SEARCH COMPANIES & STOCKS", description: "Search a company or stock code, review official filings and publisher news, compare dated sentiment evidence, and inspect source-linked findings before deciding what to do.", mode: "research" },
  { id: "dossiers", label: "Company reports", title: "Company reports", eyebrow: "COMPANY INFORMATION", description: "Bring together company details, official filings and news for a company you choose.", mode: "dossiers" },
  { id: "connections", label: "Related tokens", title: "Related tokens", eyebrow: "VERIFIED TOKEN LINKS", description: "See supported tokens on Base and the records that identify them. PPC does not guess who owns what.", mode: "connections" },
  { id: "evidence", label: "Sources", title: "Sources", eyebrow: "CHECK THE INFORMATION", description: "Open company filings and news stories, decide how reliable each source is, and save your private notes.", mode: "evidence" },
  { id: "signals", label: "Updates", title: "Updates", eyebrow: "COMPANY & MARKET NEWS", description: "Find company and market updates. News headlines are leads to check, not confirmed facts.", mode: "signals" }
];

export default function IntelligenceWorkspace({ initialTab = "research", initialSearchQuery = "" }) {
  const [activeTab, setActiveTab] = useState(TABS.some(tab => tab.id === initialTab) ? initialTab : "research");
  const active = TABS.find(tab => tab.id === activeTab) || TABS[0];
  return <section style={{width:"100%",maxWidth:"none",margin:0}}>
    <header style={{padding:"34px 0 18px"}}>
      <div style={{color:"var(--brand)",fontSize:10,fontWeight:800,letterSpacing:".16em"}}>COMPANY RESEARCH</div>
      <h1 style={{fontSize:34,letterSpacing:"-.04em",margin:"8px 0"}}>Company research</h1>
      <p style={{color:"var(--muted)",maxWidth:760,margin:0}}>Search for any company or stock code. You do not need to follow a company before researching it. Company reports, related Base tokens, source evidence and updates are connected here. PPC explains what was found and where coverage is missing; sentiment is a reading of dated source tone, not a price forecast.</p>
    </header>
    <nav aria-label="Intelligence sections" role="tablist" style={{display:"flex",gap:6,overflowX:"auto",borderBottom:"1px solid var(--line)",paddingBottom:10,marginBottom:12,scrollbarWidth:"thin"}}>
      {TABS.map(tab=><button key={tab.id} type="button" role="tab" aria-selected={activeTab===tab.id} onClick={()=>setActiveTab(tab.id)} style={{flex:"0 0 auto",border:activeTab===tab.id?"1px solid var(--brand)":"1px solid transparent",borderRadius:999,background:activeTab===tab.id?"color-mix(in srgb,var(--brand) 10%,var(--surface))":"transparent",color:activeTab===tab.id?"var(--brand)":"var(--muted)",padding:"9px 15px",font:"inherit",fontSize:12,fontWeight:activeTab===tab.id?750:600,cursor:"pointer",whiteSpace:"nowrap"}}>{tab.label}</button>)}
    </nav>
    <div role="tabpanel" aria-label={active.label}>
      <NativePage title={active.title} eyebrow={active.eyebrow} description={active.description} mode={active.mode} initialSearchQuery={active.id === "research" ? initialSearchQuery : ""} hideHeader />
    </div>
  </section>;
}
