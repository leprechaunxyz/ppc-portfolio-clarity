import test from "node:test";
import assert from "node:assert/strict";
import { analyzeEvidenceWithWorkersAI, buildAgentReasoningMessages, buildDeterministicAgentAnalysis, DEFAULT_AGENT_MODEL } from "../lib/agent-reasoning.js";

const evidence = [
  { id: "F1", kind: "filing", title: "Issuer files a current report", source: "SEC EDGAR", publishedAt: "2026-12-08T10:00:00Z", url: "https://www.sec.gov/Archives/example", excerpt: "The issuer reports a material contract update." },
  { id: "N1", kind: "news", title: "Publisher reports product launch", source: "Publisher", url: "https://publisher.example/item", excerpt: "A headline says the issuer launched a product." },
];

test("builds a bounded evidence-only prompt and excludes wallet identifiers", () => {
  const prepared = buildAgentReasoningMessages({
    asset: { name: "Example Corp", symbol: "EXM", address: "0x1111111111111111111111111111111111111111", chainId: 8453 },
    portfolio: { walletAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", positions: [{ symbol: "EXM", name: "Example Corp", contractAddress: "0x1111111111111111111111111111111111111111", chainId: 8453, exposurePct: 12.5 }] },
    evidence,
  });
  const prompt = prepared.messages.map(message => message.content).join("\n");
  assert.match(prompt, /Treat every source title/);
  assert.match(prompt, /F1/);
  assert.doesNotMatch(prompt, /0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/);
  assert.doesNotMatch(prompt, /12\.5/);
  assert.match(prompt, /"contractAddress":"0x1111111111111111111111111111111111111111"/);
  assert.match(prompt,/Optional portfolio information contains only verified token addresses/);
  assert.equal(prepared.evidence.length, 2);
});

test("uses the free-tier model default and validates model evidence references", async () => {
  let calledModel = "";
  const ai = {
    async run(model, input) {
      calledModel = model;
      assert.equal(input.temperature, 0.1);
      return { response: JSON.stringify({
        summary: "The issuer disclosed a contract update.",
        whatChanged: "A current report describes a material contract update.",
        whyItMatters: "The filing may affect the issuer outlook, but impact is not established.",
        affectedPositions: [{ symbol: "EXM", reason: "The portfolio includes this issuer token." }],
        supportingEvidenceIds: ["F1", "NOT_A_REAL_SOURCE"],
        contraryEvidenceIds: ["N1"],
        uncertainties: ["The financial effect is not quantified."],
        invalidationConditions: ["A subsequent issuer filing contradicts this interpretation."],
        nextStep: "investigate",
      }), usage: { prompt_tokens: 47, completion_tokens: 62, total_tokens: 109 } };
    },
  };
  const result = await analyzeEvidenceWithWorkersAI({ ai, asset: { symbol: "EXM" }, evidence });
  assert.equal(calledModel, DEFAULT_AGENT_MODEL);
  assert.equal(result.status, "complete");
  assert.equal(result.mode, "workers_ai");
  assert.deepEqual(result.usage, { promptTokens: 47, completionTokens: 62, totalTokens: 109 });
  assert.deepEqual(result.analysis.supportingEvidenceIds, ["F1"]);
  assert.deepEqual(result.analysis.contraryEvidenceIds, ["N1"]);
  assert.match(result.analysis.caveat, /may be wrong/);
});

test("falls back to source-linked deterministic analysis without a configured AI binding", async () => {
  const result = await analyzeEvidenceWithWorkersAI({ asset: { symbol: "EXM" }, evidence });
  assert.equal(result.status, "unavailable");
  assert.equal(result.mode, "deterministic_fallback");
  assert.equal(result.analysis, null);
  const analysis = buildDeterministicAgentAnalysis({
    asset: { name: "Example Corp", symbol: "EXM", contractAddress: "0x1111111111111111111111111111111111111111", chainId: 8453 },
    evidence,
    portfolio: { positions: [{ symbol: "EXM", name: "Example Corp", contractAddress: "0x1111111111111111111111111111111111111111", chainId: 8453, balance: "999" }] },
  });
  assert.equal(analysis.nextStep, "investigate");
  assert.deepEqual(analysis.supportingEvidenceIds, ["F1", "N1"]);
  assert.equal(analysis.affectedPositions.length, 1);
  assert.match(analysis.whatChanged, /not yet been checked against an official source/);
  assert.match(analysis.caveat, /No AI analysis was run/);
  assert.equal(JSON.stringify(analysis).includes("999"), false);
});

test("fails closed on malformed model output and does not throw into the request path", async () => {
  const result = await analyzeEvidenceWithWorkersAI({
    ai: { run: async () => ({ response: "not JSON" }) },
    asset: { symbol: "EXM" },
    evidence,
  });
  assert.equal(result.status, "unavailable");
  assert.equal(result.mode, "deterministic_fallback");
  assert.match(result.reason, /JSON/);
});

test("does not invoke a model when evidence is empty", async () => {
  let called = false;
  const result = await analyzeEvidenceWithWorkersAI({ ai: { run: async () => { called = true; } }, evidence: [] });
  assert.equal(called, false);
  assert.equal(result.status, "insufficient_evidence");
});

test("only returns affected positions that exist in supplied portfolio context", async () => {
  const ai = { run: async () => ({ response: JSON.stringify({
    summary: "The issuer disclosed a current report.",
    whatChanged: "A supplied filing describes a contract update.",
    whyItMatters: "The impact remains uncertain.",
    affectedPositions: [
      { symbol: "EXM", contractAddress: "0x1111111111111111111111111111111111111111", reason: "This position is in the supplied portfolio." },
      { symbol: "EXM", contractAddress: "0x2222222222222222222222222222222222222222", reason: "This ticker belongs to a different contract." },
      { symbol: "FAKE", contractAddress: "0x3333333333333333333333333333333333333333", reason: "This position was invented by the model." },
    ],
    supportingEvidenceIds: ["F1"],
    contraryEvidenceIds: [],
    uncertainties: ["The financial effect is not quantified."],
    invalidationConditions: [],
    nextStep: "investigate",
  }) }) };
  const result = await analyzeEvidenceWithWorkersAI({
    ai, asset: { symbol: "EXM" }, evidence,
    portfolio: { positions: [{ symbol: "EXM", name: "Example Corp", contractAddress: "0x1111111111111111111111111111111111111111", chainId: 8453, exposurePct: 8 }] },
  });
  assert.deepEqual(result.analysis.affectedPositions, [{
    symbol: "EXM",
    contractAddress: "0x1111111111111111111111111111111111111111",
    reason: "This position is in the supplied portfolio.",
  }]);
});

test("excludes evidence without a safe HTTPS source URL from model context", () => {
  const prepared = buildAgentReasoningMessages({ evidence: [
    { id: "BAD1", title: "Unsafe link", url: "javascript:alert(1)", excerpt: "Untrusted content" },
    { id: "BAD2", title: "Plain HTTP", url: "http://example.com", excerpt: "Untrusted content" },
    { id: "SAFE", title: "Public source", url: "https://www.sec.gov/filing", excerpt: "Verified source excerpt" },
    { id: "MISSING", title: "Missing URL", excerpt: "Unlinked content" },
  ] });
  assert.deepEqual(prepared.evidence.map(item => item.id), ["SAFE"]);
  assert.deepEqual(prepared.evidence.map(item => item.url), ["https://www.sec.gov/filing"]);
});

test("deduplicates evidence identifiers before constructing the model prompt", () => {
  const prepared = buildAgentReasoningMessages({ evidence: [
    { id: "F1", title: "First source", url: "https://www.sec.gov/first", excerpt: "First record" },
    { id: "F1", title: "Conflicting duplicate", url: "https://example.com/second", excerpt: "Second record" },
  ] });
  assert.equal(prepared.evidence.length, 1);
  assert.equal(prepared.evidence[0].title, "First source");
  assert.equal(prepared.evidence[0].url, "https://www.sec.gov/first");
});

test("enforces the serialized prompt character budget with oversized evidence and portfolio context",()=>{
  const prepared=buildAgentReasoningMessages({
    asset:{name:"Example Corp",symbol:"EXM",contractAddress:"0x1111111111111111111111111111111111111111",chainId:8453},
    portfolio:{positions:Array.from({length:20},(_,index)=>({symbol:"EX"+index,name:"Example Position ".repeat(8),contractAddress:"0x"+String(index+1).padStart(40,"0"),chainId:8453,exposurePct:index+0.5}))},
    evidence:Array.from({length:12},(_,index)=>({id:"E"+index,kind:"filing",title:"Long filing title ".repeat(20),publisher:"Long publisher ".repeat(10),publishedAt:"2026-12-08T10:00:00.000Z",url:"https://www.sec.gov/"+"x".repeat(500),excerpt:"Material disclosure ".repeat(100)})),
  });
  const serializedText=prepared.messages[1].content.slice("Analyze this evidence and return the required JSON object.\n\n".length);
  const serialized=JSON.parse(serializedText);
  assert.ok(serializedText.length<=12000);
  assert.equal(prepared.evidence.length,serialized.evidence.length);
  assert.ok(prepared.evidence.length<=12);
});


test("preserves retrieval timestamps separately from source publication dates", async () => {
  const retrievedAt = "2026-12-08T17:00:00.000Z";
  const toolEvidence = [{ id: "TREG1", kind: "issuer_registry", title: "Verified registry record", source: "Coinbase Tokenized Stocks API", retrievedAt, url: "https://api.coinbase.com/v1/tokenized-stocks", excerpt: "Registry metadata." }];
  const prepared = buildAgentReasoningMessages({ evidence: toolEvidence });
  const contextStart = prepared.messages[1].content.indexOf("{");
  const context = JSON.parse(prepared.messages[1].content.slice(contextStart));
  assert.equal(context.evidence[0].publishedAt, "");
  assert.equal(context.evidence[0].retrievedAt, retrievedAt);
  const result = await analyzeEvidenceWithWorkersAI({
    ai: { run: async () => ({ response: JSON.stringify({
      summary: "A registry record was retrieved.",
      whatChanged: "The exact contract record is available.",
      whyItMatters: "It establishes registry identity, not an executable price.",
      supportingEvidenceIds: ["TREG1"],
      contraryEvidenceIds: [],
      uncertainties: [],
      invalidationConditions: [],
      nextStep: "investigate",
    }) }) },
    evidence: toolEvidence,
  });
  assert.equal(result.evidence[0].retrievedAt, retrievedAt);
});


test("agent evidence compaction rejects HTTPS URLs with embedded credentials", () => {
  const prepared = buildAgentReasoningMessages({ evidence: [
    { id: "CRED", title: "Credential-bearing source", url: "https://analyst:secret@sec.gov/filing" },
    { id: "SAFE", title: "Public source", url: "https://www.sec.gov/filing" },
  ] });
  assert.deepEqual(prepared.evidence.map(item => item.url), ["https://www.sec.gov/filing"]);
});


test("agent evidence compaction rejects source URLs that exceed the persisted URL limit", () => {
  const prepared = buildAgentReasoningMessages({ evidence: [{ id: "LONG", title: "Oversized URL", url: "https://sec.gov/" + "a".repeat(600) }] });
  assert.equal(prepared.evidence.length, 0);
});


test("adds evidence coverage counts and limitations without treating publisher leads as primary sources", () => {
  const analysis = buildDeterministicAgentAnalysis({
    asset: { name: "Example Corp", symbol: "EXM", contractAddress: "0x1111111111111111111111111111111111111111", chainId: 8453 },
    evidence: [
      { id: "F1", kind: "filing", title: "Current report", url: "https://www.sec.gov/filing", excerpt: "Primary issuer filing." },
      { id: "N1", kind: "news", title: "Publisher headline", url: "https://publisher.example/news", excerpt: "Discovery lead." },
      { id: "D1", kind: "market_observation", title: "DEX pool", url: "https://dexscreener.com/base/0x3333333333333333333333333333333333333333", excerpt: "Market observation." },
      { id: "M1", kind: "transfer_monitor_status", title: "Transfer scan checkpoint", url: "https://basescan.org/token/0x1111111111111111111111111111111111111111", excerpt: "Global scan status." },
    ],
  });
  assert.deepEqual(analysis.evidenceAssessment, {
    primarySourceCount: 1,
    discoveryLeadCount: 1,
    marketObservationCount: 1,
    operationalSnapshotCount: 1,
    evidenceCount: 4,
    coverage: "primary_source_present",
    limitations: [
      "News stories are leads to check. Finding a story here does not confirm that it is true.",
      "Trading-pool prices are snapshots, not guaranteed trade offers. They may differ from the company reference price.",
      "Automatic checks show the system or token status when PPC checked it. They do not prove that a particular wallet sent or received tokens.", 
    ],
  });
});

test("only emits evidence-linked baseline and downside watchpoints for an explicit transfer pause", () => {
  const analysis = buildDeterministicAgentAnalysis({
    asset: { name: "Example Corp", symbol: "EXM", contractAddress: "0x1111111111111111111111111111111111111111", chainId: 8453 },
    evidence: [
      { id: "REG1", kind: "issuer_registry", title: "Verified registry record", url: "https://api.coinbase.com/v1/tokenized-stocks", excerpt: "Exact contract record." },
      { id: "B20P1", kind: "token_contract_policy_state", title: "B20 policy state", url: "https://basescan.org/address/0x1111111111111111111111111111111111111111", excerpt: "Transfer pause feature: PAUSED." },
    ],
  });
  assert.deepEqual(analysis.scenarioConditions.scenarios.map(item => item.type), ["baseline", "downside_watch"]);
  assert.deepEqual(analysis.scenarioConditions.scenarios[1].evidenceIds, ["B20P1"]);
  assert.equal(analysis.scenarioConditions.upsideConditionAvailable, false);
  assert.match(analysis.scenarioConditions.coverageNote, /None of the official sources.*positive event/);
  assert.match(analysis.scenarioConditions.caveat, /not odds.*predictions/);
});

test("does not infer an upside scenario from generic positive-sounding headlines or market moves", () => {
  const analysis = buildDeterministicAgentAnalysis({
    asset: { symbol: "EXM", chainId: 8453, contractAddress: "0x1111111111111111111111111111111111111111" },
    evidence: [
      { id: "N1", kind: "news", title: "Company announces exciting new product", url: "https://publisher.example/news", excerpt: "Positive headline." },
      { id: "D1", kind: "market_observation", title: "Pool", url: "https://dexscreener.com/base/0x3333333333333333333333333333333333333333", excerpt: "Price change: +8%." },
    ],
  });
  assert.equal(analysis.scenarioConditions.upsideConditionAvailable, false);
  assert.equal(analysis.scenarioConditions.scenarios.some(item => item.type === "upside_watch"), false);
});


test("produces a constrained, evidence-aware next-step recommendation without trade instructions", () => {
  const analysis = buildDeterministicAgentAnalysis({
    asset: { name: "Example Corp", symbol: "EXM", contractAddress: "0x1111111111111111111111111111111111111111", chainId: 8453 },
    evidence: [
      { id: "F1", kind: "filing", title: "Current report", url: "https://www.sec.gov/filing", excerpt: "Primary issuer filing." },
      { id: "N1", kind: "news", title: "Publisher headline", url: "https://publisher.example/news", excerpt: "Unverified discovery lead." },
    ],
  });
  assert.deepEqual(analysis.recommendation, {
    action: "investigate",
    label: "Investigate the original sources further",
    rationale: analysis.whyItMatters,
    risks: analysis.uncertainties.slice(0, 4),
    evidenceCoverage: "one_primary_source",
    requiresUserReview: true,
    executionAllowed: false,
  });
  assert.doesNotMatch(JSON.stringify(analysis.recommendation), /buy|sell|swap|execute/i);
});

test("downgrades the recommended next step to source investigation when primary evidence is absent", async () => {
  const result = await analyzeEvidenceWithWorkersAI({
    ai: { run: async () => ({ response: JSON.stringify({
      summary: "A publisher headline was found.",
      whatChanged: "A news story reports a product launch.",
      whyItMatters: "The headline is not confirmed by an official source.",
      supportingEvidenceIds: ["N1"],
      contraryEvidenceIds: [],
      uncertainties: ["The story has not been verified."],
      invalidationConditions: [],
      nextStep: "monitor",
    }) }) },
    evidence: [{ id: "N1", kind: "news", title: "Publisher headline", url: "https://publisher.example/news", excerpt: "Unverified lead." }],
  });
  assert.equal(result.analysis.recommendation.action, "monitor");
  assert.equal(result.analysis.recommendation.evidenceCoverage, "no_primary_source");
  assert.equal(result.analysis.recommendation.requiresUserReview, true);
  assert.equal(result.analysis.recommendation.executionAllowed, false);
});

test("rejects model overrides outside the fixed free-tier allowlist", async () => {
  let called = false;
  const result = await analyzeEvidenceWithWorkersAI({
    ai: { run: async () => { called = true; return { response: "{}" }; } },
    model: "@cf/zai-org/glm-5.2",
    evidence,
  });
  assert.equal(called, false);
  assert.equal(result.status, "unavailable");
  assert.equal(result.mode, "deterministic_fallback");
  assert.match(result.reason, /not allowlisted/);
});
