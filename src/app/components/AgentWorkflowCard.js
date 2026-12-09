"use client";

import { buildAgentWorkflowSnapshot } from "../../lib/agent-workflow.js";

const panel = { border:"1px solid var(--line2)", borderRadius:10, padding:14, background:"var(--surface)" };
const steps = [
  { id:"evidence", title:"Discover evidence" },
  { id:"understand", title:"Explain what matters" },
  { id:"recommend", title:"Recommend a next step" },
  { id:"prepare", title:"Prepare a user-reviewed action" },
  { id:"monitor", title:"Continue monitoring" },
];

export default function AgentWorkflowCard({ asset, analysisPayload, analysisStatus = "", readOnlyTools = null }) {
  const snapshot = buildAgentWorkflowSnapshot({ asset, analysisPayload, analysisStatus, readOnlyTools });
  const states = {
    evidence: snapshot.evidenceCount > 0 ? "ready" : "waiting",
    understand: snapshot.summary && snapshot.mode !== "Not ready" ? "ready" : "waiting",
    recommend: snapshot.recommendation ? "ready" : "waiting",
    prepare: snapshot.asset ? "review required" : "blocked",
    monitor: snapshot.monitoring.issuerObserved || snapshot.monitoring.walletObserved ? "observed" : "status unknown",
  };
  const details = {
    evidence: snapshot.evidenceCount
      ? snapshot.evidenceCount + " source item(s) · " + snapshot.primarySourceCount + " primary source(s) · " + snapshot.discoveryLeadCount + " news lead(s) · " + snapshot.marketObservationCount + " market observation(s)."
      : "Search for a supported company to collect source-linked evidence.",
    understand: snapshot.mode === "Not ready" ? snapshot.summary : snapshot.mode + " synthesis. " + snapshot.summary,
    recommend: snapshot.recommendation
      ? snapshot.recommendation.label + " · " + snapshot.recommendation.evidenceCoverage.replace(/_/g, " ") + "."
      : "A next step will appear when the evidence is sufficient.",
    prepare: snapshot.asset
      ? "Verified " + snapshot.asset.symbol + " contract on Base. The trade workspace must re-check issuer eligibility, jurisdiction, counterparty screening, quote freshness and simulation. This status does not mean the asset is tradable for you."
      : "A unique verified Base token contract is required before an action handoff.",
    monitor: "Issuer checks: " + snapshot.monitoring.issuer + " · wallet transfer scan: " + snapshot.monitoring.wallet + ". Scan health does not prove a specific wallet transfer or notification delivery.",
  };

  return <section style={panel} aria-label="Stock intelligence agent workflow">
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
      <div>
        <div style={{fontSize:9,fontWeight:850,letterSpacing:".14em",color:"var(--brand)"}}>PPC · RESEARCH WORKFLOW</div>
        <h2 style={{fontSize:15,margin:"5px 0 3px"}}>How PPC turns evidence into a reviewable next step</h2>
      </div>
      <span style={{fontSize:9,fontWeight:750,color:"var(--muted)",border:"1px solid var(--line2)",borderRadius:20,padding:"5px 8px"}}>Review-only · no autonomous trading</span>
    </div>
    <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6,margin:"8px 0 0"}}>This is PPC’s explainable research process: collect dated sources, summarize what they say, identify a possible next step, and prepare a safe handoff for your review. It does not place orders or trade automatically.</p>
    <ol style={{listStyle:"none",padding:0,margin:"12px 0 0",display:"grid",gap:10}}>
      {steps.map((step,index)=><li key={step.id} style={{display:"grid",gridTemplateColumns:"24px minmax(0,1fr) auto",alignItems:"start",gap:9,borderTop:"1px solid var(--line)",paddingTop:10}}>
        <span aria-hidden="true" style={{width:22,height:22,borderRadius:99,display:"grid",placeItems:"center",fontSize:10,fontWeight:800,background:states[step.id]==="ready"||states[step.id]==="observed"?"color-mix(in srgb,var(--positive, #16805d) 14%,var(--surface))":"var(--surface2)",color:states[step.id]==="ready"||states[step.id]==="observed"?"var(--positive, #16805d)":"var(--muted)"}}>{index+1}</span>
        <div style={{minWidth:0}}>
          <b style={{fontSize:11}}>{step.title}</b>
          <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.55,margin:"3px 0 0"}}>{details[step.id]}</p>
        </div>
        <span style={{fontSize:9,fontWeight:750,color:states[step.id]==="blocked"?"var(--amber)":"var(--muted)",whiteSpace:"nowrap",textTransform:"uppercase"}}>{states[step.id]}</span>
      </li>)}
    </ol>
    <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.55,margin:"12px 0 0"}}>PPC never treats a research recommendation as a trade instruction. Every route is revalidated before use, and every transaction requires your explicit wallet review and signature. No trade has been authorized or executed by this research run.</p>
  </section>;
}
