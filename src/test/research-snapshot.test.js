import test from "node:test";
import assert from "node:assert/strict";
import { createResearchSnapshot } from "../lib/research-snapshot.js";

test("research snapshot preserves source provenance, timestamps, scenarios and Base asset identity", () => {
  const snapshot = createResearchSnapshot({
    asset:{name:"Apple Inc.",symbol:"AAPLC",address:"0x1111111111111111111111111111111111111111"},
    brief:{summary:"Issuer filing changed.",freshness:"Fresh evidence",scenarios:[{label:"Base",condition:"If filing is confirmed",verify:"Open SEC record"}],limitation:"Not advice"},
    filings:[{title:"8-K filing",filedAt:"2026-12-08",url:"https://sec.gov/filing",description:"Material filing"}],
    items:[{title:"Publisher lead",publishedAt:"2026-12-07",url:"https://publisher.example/news",source:"Publisher"}],
    monitoringFindings:[{title:"Supply changed",event_type:"Token supply change",created_at:"2026-12-08T11:00:00.000Z",source_url:"https://basescan.org/tx/1",priority:"Standard review"}],
    agentAnalysis:{status:"complete",model:"test-model",analysis:{summary:"Evidence supports review.",whatChanged:"A filing changed.",whyItMatters:"Potential exposure.",affectedPositions:[
      {symbol:"AAPLC",contractAddress:"0x1111111111111111111111111111111111111111",chainId:8453,reason:"Exact contract matches a verified position."},
      {symbol:"AAPLC",reason:"Ticker-only attribution must not persist."},
      {symbol:"AAPLC",contractAddress:"0x2222222222222222222222222222222222222222",chainId:1,reason:"Wrong chain must not persist."}
    ],supportingEvidenceIds:["F1","M1","BAD"],contraryEvidenceIds:["N1"],uncertainties:["Impact unquantified."],invalidationConditions:["Issuer clarification."],nextStep:"investigate",caveat:"Not a trade instruction."}},
    fetchedAt:"2026-12-08T12:00:00.000Z",partial:true,now:"2026-12-08T12:01:00.000Z",
  });
  assert.equal(snapshot.type,"research_snapshot");
  assert.equal(snapshot.symbol,"AAPLC");
  assert.equal(snapshot.address,"0x1111111111111111111111111111111111111111");
  assert.equal(snapshot.partial,true);
  assert.equal(snapshot.sourceFetchedAt,"2026-12-08T12:00:00.000Z");
  assert.deepEqual(snapshot.evidence.map(item=>item.id),["F1","N1","M1"]);
  assert.match(snapshot.evidence[2].source,/PPC Base Monitor/);
  assert.deepEqual(snapshot.interpretation.supportingEvidenceIds,["F1","M1"]);
  assert.deepEqual(snapshot.interpretation.contraryEvidenceIds,["N1"]);
  assert.equal(snapshot.interpretation.nextStep,"investigate");
  assert.deepEqual(snapshot.interpretation.affectedPositions,[{
    symbol:"AAPLC",
    contractAddress:"0x1111111111111111111111111111111111111111",
    chainId:8453,
    reason:"Exact contract matches a verified position.",
  }]);
  assert.equal(snapshot.interpretation.model,"test-model");
  assert.deepEqual(snapshot.interpretation.supportingEvidenceIds,["F1","M1"]);
  assert.deepEqual(snapshot.interpretation.contraryEvidenceIds,["N1"]);
  assert.equal(snapshot.interpretation.nextStep,"investigate");
  assert.match(snapshot.interpretation.caveat,/Not a trade instruction/);
  assert.equal(snapshot.scenarios[0].label,"Base");
});

test("research snapshot drops unsafe links and caps evidence to twelve records", () => {
  const snapshot=createResearchSnapshot({
    filings:[{title:"Unsafe",url:"javascript:alert(1)"},{title:"Safe",url:"https://sec.gov/1"}],
    items:Array.from({length:20},(_,index)=>({title:"News "+index,url:"https://publisher.example/"+index})),
    now:"2026-12-08T12:00:00.000Z",
  });
  assert.equal(snapshot.evidence.length,5);
  assert.ok(snapshot.evidence.every(item=>item.url.startsWith("https://")));
});

test("research snapshot never stores an invalid asset address", () => {
  const snapshot=createResearchSnapshot({asset:{symbol:"AAPLC",address:"not-an-address"},now:"2026-12-08T12:00:00.000Z"});
  assert.equal(snapshot.address,"");
});


test("snapshot retains local SEC, publisher and monitor evidence alongside agent tool evidence", () => {
  const snapshot = createResearchSnapshot({
    filings: [{ title: "SEC filing", filedAt: "2026-12-08", url: "https://sec.gov/filing" }],
    items: [{ title: "Publisher report", publishedAt: "2026-12-08", url: "https://publisher.example/report" }],
    monitoringFindings: [{ title: "Supply event", event_type: "supply_change", source_url: "https://basescan.org/tx/abc" }],
    agentAnalysis: { status: "complete", evidence: [
      { id: "F1", title: "SEC filing", kind: "filing", publisher: "SEC EDGAR", url: "https://sec.gov/filing" },
      { id: "TREG1", title: "Registry record", kind: "issuer_registry", publisher: "Coinbase", url: "https://api.coinbase.com/v1/tokenized-stocks" },
      { id: "TDEX1", title: "DEX observation", kind: "market_observation", publisher: "DexScreener", url: "https://dexscreener.com/base/0x3333333333333333333333333333333333333333" },
    ] },
    now: "2026-12-08T20:30:00.000Z",
  });
  assert.deepEqual(snapshot.evidence.map(item => item.id), ["F1", "TREG1", "TDEX1", "N1", "M1"]);
  assert.equal(snapshot.evidence.filter(item => item.id === "F1").length, 1);
  assert.equal(snapshot.evidence.find(item => item.id === "N1").source, "Publisher");
  assert.match(snapshot.evidence.find(item => item.id === "M1").source, /PPC Base Monitor/);
});

test("snapshot persists exact registry and DEX tool evidence with retrieval provenance and valid citations", () => {
  const snapshot = createResearchSnapshot({
    asset: { name: "Example Corp", symbol: "EXMc", address: "0x1111111111111111111111111111111111111111" },
    filings: [{ title: "Issuer filing", filedAt: "2026-12-08", url: "https://sec.gov/filing", description: "Primary source" }],
    agentAnalysis: {
      status: "complete",
      model: "test-model",
      evidence: [
        { id: "F1", kind: "filing", title: "Issuer filing", publisher: "SEC EDGAR", publishedAt: "2026-12-08", url: "https://sec.gov/filing" },
        { id: "TREG1", kind: "issuer_registry", title: "Verified registry record", publisher: "Coinbase Tokenized Stocks API", retrievedAt: "2026-12-08T17:00:00.000Z", url: "https://api.coinbase.com/v1/tokenized-stocks", excerpt: "Retrieved at 2026-12-08T17:00:00.000Z. Exact Base contract match." },
        { id: "TDEX1", kind: "market_observation", title: "Base DEX pool", publisher: "DexScreener", retrievedAt: "2026-12-08T17:00:00.000Z", url: "https://dexscreener.com/base/0x3333333333333333333333333333333333333333", excerpt: "Retrieved at 2026-12-08T17:00:00.000Z. DEX market observation only; not an executable quote or issuer NAV." },
      ],
      analysis: {
        summary: "The sources support review.",
        whatChanged: "A verified registry record and DEX observation were retrieved.",
        whyItMatters: "These sources add identity and market context, not an execution quote.",
        supportingEvidenceIds: ["F1", "TREG1", "TDEX1", "UNSAVED"],
        contraryEvidenceIds: [],
        uncertainties: ["DEX liquidity can change."],
        invalidationConditions: [],
        nextStep: "investigate",
      },
    },
    now: "2026-12-08T17:01:00.000Z",
  });
  assert.deepEqual(snapshot.evidence.map(item => item.id), ["F1", "TREG1", "TDEX1"]);
  assert.equal(snapshot.evidence[1].retrievedAt, "2026-12-08T17:00:00.000Z");
  assert.match(snapshot.evidence[1].excerpt, /Retrieved at/);
  assert.equal(snapshot.evidence[2].source, "DexScreener");
  assert.match(snapshot.evidence[2].excerpt, /market observation/);
  assert.deepEqual(snapshot.interpretation.supportingEvidenceIds, ["F1", "TREG1", "TDEX1"]);
});


test("snapshot persists read-only tool evidence when AI interpretation is unavailable", () => {
  const snapshot = createResearchSnapshot({
    asset: { name: "Example Corp", symbol: "EXMc", address: "0x1111111111111111111111111111111111111111" },
    agentAnalysis: {
      status: "unavailable",
      analysis: null,
      evidence: [{
        id: "TREG1", kind: "issuer_registry", title: "Verified registry record",
        publisher: "Coinbase Tokenized Stocks API", retrievedAt: "2026-12-08T17:00:00.000Z",
        url: "https://api.coinbase.com/v1/tokenized-stocks", excerpt: "Retrieved at 2026-12-08T17:00:00.000Z.",
      }],
    },
    now: "2026-12-08T17:01:00.000Z",
  });
  assert.equal(snapshot.evidence.length, 1);
  assert.equal(snapshot.evidence[0].id, "TREG1");
  assert.equal(snapshot.evidence[0].retrievedAt, "2026-12-08T17:00:00.000Z");
  assert.equal(snapshot.interpretation, null);
});


test("research snapshot rejects HTTPS source URLs containing embedded credentials", () => {
  const snapshot = createResearchSnapshot({
    filings: [
      { title: "Credential-bearing source", url: "https://analyst:secret@sec.gov/filing" },
      { title: "Public source", url: "https://www.sec.gov/filing" },
    ],
    now: "2026-12-08T20:00:00.000Z",
  });
  assert.deepEqual(snapshot.evidence.map(item => item.title), ["Public source"]);
});


test("research snapshot rejects source URLs that exceed the persisted URL limit", () => {
  const snapshot = createResearchSnapshot({ filings: [{ title: "Oversized URL", url: "https://sec.gov/" + "a".repeat(600) }], now: "2026-12-08T21:00:00.000Z" });
  assert.equal(snapshot.evidence.length, 0);
});


test("snapshot bounds agent evidence before normalization and merge", () => {
  const snapshot = createResearchSnapshot({
    filings: Array.from({ length: 4 }, (_, index) => ({ title: "SEC filing " + index, url: "https://sec.gov/" + index })),
    agentAnalysis: { status: "complete", evidence: Array.from({ length: 1000 }, (_, index) => ({ id: "T" + index, title: "Tool evidence " + index, url: "https://example.com/" + index })) },
    now: "2026-12-08T21:30:00.000Z",
  });
  assert.equal(snapshot.evidence.length, 12);
  assert.equal(snapshot.evidence[0].id, "T0");
  assert.equal(snapshot.evidence[7].id, "T7");
  assert.deepEqual(snapshot.evidence.slice(8).map(item => item.id), ["F1", "F2", "F3", "F4"]);
});


test("research evidence cap interleaves SEC, publisher and monitor sources behind agent evidence", () => {
  const snapshot = createResearchSnapshot({
    filings: Array.from({length:4}, (_,i) => ({title:"SEC "+i,url:"https://sec.gov/"+i})),
    items: Array.from({length:4}, (_,i) => ({title:"Publisher "+i,url:"https://publisher.example/"+i})),
    monitoringFindings: Array.from({length:4}, (_,i) => ({title:"Monitor "+i,source_url:"https://basescan.org/tx/"+i})),
    agentAnalysis: { evidence: Array.from({length:8}, (_,i) => ({id:"T"+i,title:"Tool "+i,url:"https://example.com/"+i})) },
    now:"2026-12-08T22:00:00.000Z",
  });
  assert.deepEqual(snapshot.evidence.map(item => item.id), ["T0","T1","T2","T3","T4","T5","T6","T7","F1","N1","M1","F2"]);
  assert.equal(snapshot.evidence.some(item => item.id === "N1"), true);
  assert.equal(snapshot.evidence.some(item => item.id === "M1"), true);
});
