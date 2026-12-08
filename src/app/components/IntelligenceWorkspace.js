"use client";

import { useState } from "react";
import NativePage from "./NativePage";

const TABS = [
  { id: "research", label: "Research", title: "Research", eyebrow: "ISSUER & MARKET DISCOVERY", description: "Search any company, ticker or question across available publisher feeds and issuer records.", mode: "research" },
  { id: "dossiers", label: "Dossiers", title: "Dossiers", eyebrow: "COMPANY INTELLIGENCE", description: "Build a focused view from independently searched issuer details, filings and source material.", mode: "dossiers" },
  { id: "connections", label: "Connections", title: "Connections", eyebrow: "VERIFIED ASSET RELATIONSHIPS", description: "Inspect verified Base token contracts. Only source-backed relationships are displayed; no ownership graph is inferred.", mode: "connections" },
  { id: "evidence", label: "Evidence", title: "Evidence", eyebrow: "SOURCE REGISTER", description: "Review publisher and primary-source records, then save a private assessment to a wallet-scoped account.", mode: "evidence" },
  { id: "signals", label: "Signals", title: "Signals", eyebrow: "ISSUER & MARKET DEVELOPMENTS", description: "Search independently for issuer developments. Headlines are discovery leads, not verified conclusions.", mode: "signals" }
];

export default function IntelligenceWorkspace({ initialTab = "research", initialSearchQuery = "" }) {
  const [activeTab, setActiveTab] = useState(TABS.some(tab => tab.id === initialTab) ? initialTab : "research");
  const active = TABS.find(tab => tab.id === activeTab) || TABS[0];
  return <section style={{maxWidth:1180,margin:"0 auto"}}>
    <header style={{padding:"34px 0 18px"}}>
      <div style={{color:"var(--brand)",fontSize:10,fontWeight:800,letterSpacing:".16em"}}>INTELLIGENCE WORKSPACE</div>
      <h1 style={{fontSize:34,letterSpacing:"-.04em",margin:"8px 0"}}>Research & Intelligence</h1>
      <p style={{color:"var(--muted)",maxWidth:760,margin:0}}>Search first. Watchlist is separate and optional. Research, dossiers, connections, evidence and signals are organized together here.</p>
    </header>
    <nav aria-label="Intelligence sections" role="tablist" style={{display:"flex",gap:6,overflowX:"auto",borderBottom:"1px solid var(--line)",paddingBottom:10,marginBottom:12,scrollbarWidth:"thin"}}>
      {TABS.map(tab=><button key={tab.id} type="button" role="tab" aria-selected={activeTab===tab.id} onClick={()=>setActiveTab(tab.id)} style={{flex:"0 0 auto",border:activeTab===tab.id?"1px solid var(--brand)":"1px solid transparent",borderRadius:999,background:activeTab===tab.id?"color-mix(in srgb,var(--brand) 10%,var(--surface))":"transparent",color:activeTab===tab.id?"var(--brand)":"var(--muted)",padding:"9px 15px",font:"inherit",fontSize:12,fontWeight:activeTab===tab.id?750:600,cursor:"pointer",whiteSpace:"nowrap"}}>{tab.label}</button>)}
    </nav>
    <div role="tabpanel" aria-label={active.label}>
      <NativePage title={active.title} eyebrow={active.eyebrow} description={active.description} mode={active.mode} initialSearchQuery={active.id === "research" ? initialSearchQuery : ""} hideHeader />
    </div>
  </section>;
}
