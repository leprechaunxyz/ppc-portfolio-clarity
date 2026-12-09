const BASE_CHAIN_ID = 8453;
const ADDRESS = /^0x[0-9a-f]{40}$/i;

function labelStatus(value) {
  const text = String(value || "unknown").replace(/_/g, " ");
  return text.length > 72 ? text.slice(0, 69) + "…" : text;
}

export function buildAgentWorkflowSnapshot({ asset = null, analysisPayload = null, analysisStatus = "", readOnlyTools = null } = {}) {
  const contractAddress = String(asset?.address || asset?.contractAddress || "").toLowerCase();
  const verifiedAsset = Number(asset?.chainId) === BASE_CHAIN_ID && ADDRESS.test(contractAddress);
  const analysis = analysisPayload?.status === "complete" ? analysisPayload.analysis : null;
  const evidence = Array.isArray(analysisPayload?.evidence) ? analysisPayload.evidence : [];
  const assessment = analysis?.evidenceAssessment || {};
  const evidenceCount = Number(analysisPayload?.evidenceCount ?? assessment.evidenceCount ?? evidence.length) || 0;
  const primarySourceCount = Number(assessment.primarySourceCount) || 0;
  const discoveryLeadCount = Number(assessment.discoveryLeadCount) || 0;
  const marketObservationCount = Number(assessment.marketObservationCount) || 0;
  const recommendation = analysis?.recommendation || null;
  const monitoring = readOnlyTools || analysisPayload?.readOnlyTools || {};

  return {
    mode: analysisPayload?.mode === "workers_ai" ? "AI-assisted" : analysis ? "Source-based" : "Not ready",
    summary: analysis?.summary || String(analysisStatus || "Search for a supported Base asset to start the agent workflow."),
    evidenceCount,
    primarySourceCount,
    discoveryLeadCount,
    marketObservationCount,
    recommendation: recommendation ? {
      label: String(recommendation.label || "Review the available evidence"),
      rationale: String(recommendation.rationale || ""),
      evidenceCoverage: String(recommendation.evidenceCoverage || "unknown"),
    } : null,
    asset: verifiedAsset ? {
      address: contractAddress,
      symbol: String(asset?.symbol || "").slice(0, 20),
      name: String(asset?.name || asset?.symbol || "Verified Base asset").slice(0, 100),
    } : null,
    monitoring: {
      issuer: labelStatus(monitoring.monitoring),
      wallet: labelStatus(monitoring.transferMonitoring),
      issuerObserved: Boolean(monitoring.monitoring),
      walletObserved: Boolean(monitoring.transferMonitoring),
    },
    executionAllowed: false,
  };
}
