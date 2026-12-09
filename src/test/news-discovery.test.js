import test from "node:test";
import assert from "node:assert/strict";
import { buildResearchSourceLabel, loadNewsDiscovery } from "../api/news.js";

const freshState = () => ({ lastRequestAt: 0, queue: Promise.resolve(), cache: new Map() });
const rss = '<rss><channel><item><title>Example Corp reports results</title><link>https://publisher.example/example</link><pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate><source>Publisher</source></item></channel></rss>';

test("Research news discovery uses one combined GDELT query for a bounded 30-day corpus",async()=>{
 let requested;
 const result=await loadNewsDiscovery([{ticker:"EXM",title:"Example Corp"}],[],"",{
  now:"2026-12-09T12:00:00.000Z",
  clock:()=>1000,
  state:freshState(),
  sleep:async()=>{},
  fetchImpl:async url=>{
   requested=new URL(url);
   return new Response(rss,{status:200});
  },
 });
 assert.equal(result.lookbackDays,30);
 assert.equal(result.afterDate,"2026-11-09");
 assert.equal(result.concurrency,1);
 assert.equal(result.provider,"GDELT DOC 2.0");
 assert.equal(result.items.length,1);
 assert.equal(requested.hostname,"api.gdeltproject.org");
 assert.equal(requested.searchParams.get("mode"),"ArtList");
 assert.equal(requested.searchParams.get("format"),"rss");
 assert.equal(requested.searchParams.get("timespan"),"30d");
 assert.equal(requested.searchParams.get("maxrecords"),"40");
 assert.equal(requested.searchParams.get("query"), '(Example OR EXM) sourcelang:english');
 assert.ok(requested.searchParams.get("query").includes("sourcelang:english"));
});

test("Research news discovery clamps requested lookback to the supported 7-to-30-day range",async()=>{
 let requested;
 const result=await loadNewsDiscovery([],[ "EXM" ],"",{
  now:"2026-12-09T12:00:00.000Z",
  lookbackDays:365,
  clock:()=>1000,
  state:freshState(),
  sleep:async()=>{},
  fetchImpl:async url=>{
   requested=new URL(url);
   return new Response(rss,{status:200});
  },
 });
 assert.equal(result.lookbackDays,30);
 assert.equal(result.afterDate,"2026-11-09");
 assert.equal(requested.searchParams.get("timespan"),"30d");
});

test("Research news discovery can also request the narrower seven-day corpus",async()=>{
 let requested;
 const result=await loadNewsDiscovery([],[ "EXM" ],"",{
  now:"2026-12-09T12:00:00.000Z",
  lookbackDays:7,
  clock:()=>1000,
  state:freshState(),
  sleep:async()=>{},
  fetchImpl:async url=>{
   requested=new URL(url);
   return new Response(rss,{status:200});
  },
 });
 assert.equal(result.lookbackDays,7);
 assert.equal(result.afterDate,"2026-12-02");
 assert.equal(requested.searchParams.get("timespan"),"7d");
});

test("Research source metadata names the actual news provider", () => {
  assert.equal(buildResearchSourceLabel("GDELT DOC 2.0"), "SEC EDGAR + GDELT DOC 2.0");
  assert.equal(buildResearchSourceLabel(""), "SEC EDGAR");
  assert.equal(buildResearchSourceLabel(null), "SEC EDGAR");
});

test("GDELT company terms strip legal suffixes without losing multi-word names", async () => {
  for (const [title, ticker, expected] of [
    ["Apple Inc.", "AAPL", '(Apple OR AAPL) sourcelang:english'],
    ["Berkshire Hathaway Inc.", "BRK.B", '("Berkshire Hathaway" OR BRK.B) sourcelang:english'],
    ["The Coca-Cola Company", "KO", '(Coca-Cola OR KO) sourcelang:english'],
  ]) {
    let requested;
    await loadNewsDiscovery([{ ticker, title }], [], "", {
      clock: () => 1000, state: freshState(), sleep: async () => {},
      fetchImpl: async url => { requested = new URL(url); return new Response(rss, { status: 200 }); },
    });
    assert.equal(requested.searchParams.get("query"), expected);
  }
});

test("GDELT plain-text rate limits are surfaced as rate_limited rather than generic network errors", async () => {
  const result = await loadNewsDiscovery([{ ticker: "AAPL", title: "Apple Inc." }], [], "", {
    clock: () => 1000, state: freshState(), sleep: async () => {},
    fetchImpl: async () => new Response("Please limit requests to one every 5 seconds", { status: 200 }),
  });
  assert.deepEqual(result.failureCodes, ["rate_limited", "network_error"]);
  assert.equal(result.failures, 2);
});

test("GDELT invalid keyword responses are surfaced as invalid_query", async () => {
  const result = await loadNewsDiscovery([{ ticker: "AAPL", title: "Apple Inc." }], [], "", {
    clock: () => 1000, state: freshState(), sleep: async () => {},
    fetchImpl: async () => new Response("One or more of your keywords were too short, too long or too common: (Inc.)", { status: 200 }),
  });
  assert.deepEqual(result.failureCodes, ["invalid_query", "network_error"]);
  assert.equal(result.failures, 2);
});
