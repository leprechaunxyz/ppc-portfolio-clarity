"use client";

import { useState } from "react";
import ResearchPanel from "./ResearchPanel";
import NativePage from "./NativePage";

const TABS = [
  { id: "research", label: "Research" },
  { id: "dossiers", label: "Dossiers" },
  { id: "connections", label: "Connections" },
  { id: "evidence", label: "Evidence" },
  { id: "signals", label: "Signals" }
];

const COPY = {
  dossiers: {
    title: "Dossiers",
    eyebrow: "COMPANY INTELLIGENCE",
    description: "Build a focused view of a company from independently searched issuer details, filings and source material. Watchlist membership is not required.",
    mode: "dossiers"
  },
  connections: {
    title: "Connections",
    eyebrow: "RELATIONSHIP EXPLORER",
    description: "Search independently for an asset or company and inspect verified Base contract relationships where source data is available. PPC does not infer unverified corporate or ownership links.",
    mode: "connections"
  },
  evidence: {
    title: "Evidence",
    eyebrow: "SOURCE REGISTER",
    description: "Search for source material, inspect primary records and assess evidence. You do not need to add a company to Watchlist first.",
    mode: "evidence"
  },
  signals: {
    title: "Signals",
    eyebrow: "ISSUER & MARKET DEVELOPMENTS",
    description: "Search issuer and market developments independently. Headlines are discovery leads, not verified conclusions.",
    mode: "signals"
  }
};

export default function IntelligenceWorkspace({ initialTab = "research" }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const config = COPY[activeTab];
  return (
    <section className="intelligence-workspace" style={{ maxWidth: 1180, margin: "0 auto" }}>
      <header style={{ padding: "34px 0 18px" }}>
        <div style={{ color: "#245bd6", fontSize: 10, fontWeight: 800, letterSpacing: ".16em" }}>INTELLIGENCE WORKSPACE</div>
        <h1 style={{ fontSize: 34, letterSpacing: "-.04em", margin: "8px 0" }}>Research & Intelligence</h1>
        <p style={{ color: "#64748b", maxWidth: 760, margin: 0 }}>Search any company, asset or question first. Research, dossiers, connections, evidence and signals live together here; Watchlist is separate and optional.</p>
      </header>
      <nav aria-label="Intelligence sections" role="tablist" style={{ display: "flex", gap: 6, overflowX: "auto", borderBottom: "1px solid var(--border, #dbe3ee)", paddingBottom: 10, marginBottom: 18, scrollbarWidth: "thin" }}>
        {TABS.map(tab => (
          <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} onClick={() => setActiveTab(tab.id)} style={{ flex: "0 0 auto", border: activeTab === tab.id ? "1px solid #245bd6" : "1px solid transparent", borderRadius: 999, background: activeTab === tab.id ? "rgba(36,91,214,.10)" : "transparent", color: activeTab === tab.id ? "#245bd6" : "var(--text-secondary, #64748b)", padding: "9px 15px", font: "inherit", fontSize: 12, fontWeight: activeTab === tab.id ? 750 : 600, cursor: "pointer", whiteSpace: "nowrap" }}>
            {tab.label}
          </button>
        ))}
      </nav>
      <div role="tabpanel" aria-label={TABS.find(tab => tab.id === activeTab)?.label}>
        {activeTab === "research" ? <ResearchPanel /> : <NativePage {...config} />}
      </div>
    </section>
  );
}
