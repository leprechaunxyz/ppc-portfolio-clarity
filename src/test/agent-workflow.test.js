import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentWorkflowSnapshot } from "../lib/agent-workflow.js";

const asset = { name:"Example Corp", symbol:"EXM", address:"0x1111111111111111111111111111111111111111", chainId:8453 };

test("builds a source-based workflow from evidence without implying AI inference", () => {
  const snapshot = buildAgentWorkflowSnapshot({
    asset,
    analysisPayload: {
      status:"complete",
      mode:"deterministic",
      evidenceCount:3,
      evidence:[
        { id:"F1", kind:"filing" },
        { id:"N1", kind:"news" },
        { id:"D1", kind:"market_observation" },
      ],
      analysis:{
        summary:"A current issuer filing is available for review.",
        evidenceAssessment:{ evidenceCount:3, primarySourceCount:1, discoveryLeadCount:1, marketObservationCount:1 },
        recommendation:{ label:"Investigate the original source", rationale:"The filing needs review.", evidenceCoverage:"one_primary_source", executionAllowed:false },
      },
    },
    readOnlyTools:{ monitoring:"fresh", transferMonitoring:"success" },
  });
  assert.equal(snapshot.mode,"Source-based");
  assert.equal(snapshot.evidenceCount,3);
  assert.equal(snapshot.primarySourceCount,1);
  assert.equal(snapshot.recommendation.label,"Investigate the original source");
  assert.equal(snapshot.monitoring.issuer,"fresh");
  assert.equal(snapshot.monitoring.wallet,"success");
  assert.equal(snapshot.executionAllowed,false);
});

test("does not treat a ticker-only or non-Base asset as a valid action handoff", () => {
  for (const invalid of [
    { symbol:"EXM", chainId:8453 },
    { ...asset, chainId:1 },
    { ...asset, address:"0x123" },
  ]) {
    const snapshot = buildAgentWorkflowSnapshot({ asset:invalid });
    assert.equal(snapshot.asset,null);
    assert.equal(snapshot.executionAllowed,false);
  }
});

test("keeps action handoff review-only even if an upstream payload claims execution permission", () => {
  const snapshot = buildAgentWorkflowSnapshot({
    asset,
    analysisPayload:{
      status:"complete",
      mode:"workers_ai",
      analysis:{
        summary:"A summary.",
        recommendation:{ label:"Review evidence", evidenceCoverage:"multiple_primary_sources", executionAllowed:true },
      },
    },
  });
  assert.equal(snapshot.mode,"AI-assisted");
  assert.equal(snapshot.executionAllowed,false);
});

test("does not report monitoring as active when no monitoring status was supplied", () => {
  const snapshot = buildAgentWorkflowSnapshot({ asset });
  assert.equal(snapshot.monitoring.issuerObserved,false);
  assert.equal(snapshot.monitoring.walletObserved,false);
  assert.equal(snapshot.monitoring.issuer,"unknown");
  assert.equal(snapshot.monitoring.wallet,"unknown");
});
