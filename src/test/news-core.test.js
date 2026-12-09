import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { normalizeSymbol, resolveCompanies, normalizeFilings, parseNewsRss } = require("../lib/news-core.cjs");
const registry = {
  a: { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." },
  b: { cik_str: 1318605, ticker: "TSLA", title: "Tesla, Inc." },
  c: { cik_str: 1234567, ticker: "PINE", title: "Pineapple Financial Inc." },
  d: { cik_str: 1418121, ticker: "APLE", title: "Apple Hospitality REIT, Inc." },
  e: { cik_str: 1045810, ticker: "NVDA", title: "NVIDIA CORP" },
};
test("normalizes tokenized-stock suffixes and resolves SEC tickers", () => {
  assert.equal(normalizeSymbol("AAPLc"), "AAPL");
  assert.deepEqual(resolveCompanies(registry, ["AAPLc"], "").map((x) => x.ticker), ["AAPL"]);
});
test("query resolution matches issuer names without substring false positives", () => {
  assert.deepEqual(resolveCompanies(registry, [], "Tesla").map((x) => x.ticker), ["TSLA"]);
  assert.deepEqual(resolveCompanies(registry, [], "Apple").map((x) => x.ticker), ["AAPL"]);
  assert.deepEqual(resolveCompanies(registry, [], "Apple Hospitality").map((x) => x.ticker), ["APLE"]);
  assert.deepEqual(resolveCompanies(registry, [], "Nvidia").map((x) => x.ticker), ["NVDA"]);
});
test("normalizes only supported recent SEC filing records into official URLs", () => {
  const filings = normalizeFilings({ filings: { recent: {
    form: ["10-Q", "4"], accessionNumber: ["0000320193-26-000001", "0000320193-26-000002"],
    primaryDocument: ["aapl-20260926.htm", "form4.xml"], filingDate: ["2026-10-30", "2026-10-31"],
  } } }, registry.a);
  assert.equal(filings.length, 1);
  assert.equal(filings[0].symbol, "AAPL");
  assert.equal(filings[0].form, "10-Q");
  assert.match(filings[0].url, /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/320193\//);
});
test("ignores malformed filing paths and missing accession metadata", () => {
  assert.deepEqual(normalizeFilings({ filings: { recent: { form: ["8-K"], accessionNumber: [""], primaryDocument: ["../bad"], filingDate: ["2026-01-01"] } } }, registry.a), []);
});
test("parses RSS news with publisher, timestamp and secure source link", () => {
  const xml = '<rss><channel><item><title>Apple reports strong results &amp; outlook</title><link>https://publisher.example/story/1</link><pubDate>Fri, 04 Dec 2026 12:00:00 GMT</pubDate><source>Publisher Daily</source></item></channel></rss>';
  const items = parseNewsRss(xml, "AAPLc");
  assert.equal(items.length, 1);
  assert.equal(items[0].symbol, "AAPL");
  assert.equal(items[0].source, "Publisher Daily");
  assert.equal(items[0].title, "Apple reports strong results & outlook");
  assert.equal(items[0].publishedAt, "2026-12-04T12:00:00.000Z");
  assert.equal(items[0].provider, "GDELT DOC 2.0");
});
test("accepts publisher RSS link elements without a closing tag", () => {
  const xml = '<rss><item><title>Nvidia announces a new product</title><link>https://publisher.example/nvidia<pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate></item></rss>';
  const items = parseNewsRss(xml, "NVDA");
  assert.equal(items.length, 1);
  assert.equal(items[0].url, "https://publisher.example/nvidia");
});
test("rejects malformed or insecure RSS links and invalid dates", () => {
  const xml = '<rss><item><title>Bad link</title><link>http://unsafe.example/x</link><pubDate>Fri, 04 Dec 2026 12:00:00 GMT</pubDate></item><item><title>Bad date</title><link>https://publisher.example/x</link><pubDate>not a date</pubDate></item></rss>';
  assert.deepEqual(parseNewsRss(xml, "AAPL"), []);
});


import { hasNewsDiscoveryCoverage, loadNewsDiscovery } from "../api/news.js";

const rss = '<rss><channel><item><title>Apple reports strong results</title><link>https://publisher.example/update</link><pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate><source>Publisher</source></item></channel></rss>';
const freshState = () => ({ lastRequestAt: 0, queue: Promise.resolve(), cache: new Map() });

test("GDELT discovery uses one combined English-language query for all matched issuers", async () => {
  let calls = 0, active = 0, peak = 0, requested;
  const result = await loadNewsDiscovery([
    {ticker:"AAPL",title:"Apple Inc."},
    {ticker:"SNDK",title:"Sandisk"},
  ], [], "", {
    now:"2026-12-09T12:00:00.000Z",
    clock:()=>1000,
    state:freshState(),
    sleep:async()=>{},
    fetchImpl:async url=>{
      calls++; active++; peak=Math.max(peak,active); requested=new URL(url);
      await new Promise(resolve=>setTimeout(resolve,2));
      active--;
      return new Response(rss,{status:200});
    },
  });
  assert.equal(calls,1);
  assert.equal(peak,1);
  assert.equal(result.concurrency,1);
  assert.equal(result.provider,"GDELT DOC 2.0");
  assert.equal(result.failures,0);
  assert.equal(result.items.length,1);
  assert.equal(requested.searchParams.get("mode"),"ArtList");
  assert.equal(requested.searchParams.get("format"),"rss");
  assert.equal(requested.searchParams.get("timespan"),"30d");
  assert.equal(requested.searchParams.get("maxrecords"),"40");
  assert.equal(requested.searchParams.get("sort"),"DateDesc");
  const query=requested.searchParams.get("query");
  assert.ok(query.includes("Apple"));
  assert.ok(query.includes("AAPL"));
  assert.ok(query.includes("Sandisk"));
  assert.ok(query.includes("SNDK"));
  assert.ok(query.includes("sourcelang:english"));
});

test("GDELT discovery uses the one-week window when explicitly requested", async () => {
  let requested;
  const result=await loadNewsDiscovery([],["EXM"],"",{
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

test("GDELT discovery clamps requested lookback to 30 days", async () => {
  let requested;
  const result=await loadNewsDiscovery([],["EXM"],"",{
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
  assert.equal(requested.searchParams.get("timespan"),"30d");
});

test("GDELT HTTP 429 falls back to Google News RSS and preserves partial-source diagnostics", async () => {
  let calls=0, requestedHosts=[];
  const result=await loadNewsDiscovery([{ticker:"AAPL",title:"Apple Inc."}],[],"",{
    clock:()=>1000,
    state:freshState(),
    sleep:async()=>{},
    fetchImpl:async url=>{calls++;requestedHosts.push(new URL(url).hostname);return new URL(url).hostname==="api.gdeltproject.org" ? new Response("rate limited",{status:429}) : new Response(rss,{status:200});},
  });
  assert.equal(calls,2);
  assert.deepEqual(requestedHosts,["api.gdeltproject.org","news.google.com"]);
  assert.equal(result.failures,1);
  assert.deepEqual(result.failureCodes,["http_429"]);
  assert.equal(result.searchDiagnostics[0].status,"failed");
  assert.equal(result.searchDiagnostics[0].httpStatus,429);
  assert.equal(result.searchDiagnostics[1].provider,"Google News RSS");
  assert.equal(result.searchDiagnostics[1].status,"success");
  assert.equal(result.items.length,1);
  assert.equal(result.provider,"Google News RSS (GDELT fallback)");
});

test("GDELT discovery caches successful responses for five minutes", async () => {
  let calls=0;
  const state=freshState();
  const options={
    now:"2026-12-09T12:00:00.000Z",
    clock:()=>1000,
    state,
    sleep:async()=>{},
    fetchImpl:async()=>{calls++;return new Response(rss,{status:200});},
  };
  const first=await loadNewsDiscovery([{ticker:"AAPL",title:"Apple Inc."}],[],"",options);
  const second=await loadNewsDiscovery([{ticker:"AAPL",title:"Apple Inc."}],[],"",options);
  assert.equal(first.cacheHit,undefined);
  assert.equal(second.cacheHit,true);
  assert.equal(calls,1);
});

test("GDELT discovery spaces requests by five seconds within a Worker isolate", async () => {
  const state=freshState();
  let time=1000, waits=0, active=0, peak=0;
  const options={
    now:"2026-12-09T12:00:00.000Z",
    clock:()=>time,
    state,
    sleep:async milliseconds=>{waits+=milliseconds;time+=milliseconds;},
    fetchImpl:async()=>{active++;peak=Math.max(peak,active);await Promise.resolve();active--;return new Response(rss,{status:200});},
  };
  await Promise.all([
    loadNewsDiscovery([{ticker:"AAPL",title:"Apple Inc."}],[],"",options),
    loadNewsDiscovery([{ticker:"SNDK",title:"Sandisk"}],[],"",options),
  ]);
  assert.equal(peak,1);
  assert.equal(waits,5000);
});

test("GDELT discovery reports timeout failures without inventing coverage", async () => {
  const result=await loadNewsDiscovery([{ticker:"AAPL",title:"Apple Inc."}],[],"",{
    clock:()=>1000,
    state:freshState(),
    sleep:async()=>{},
    fetchImpl:async()=>{throw new Error("The operation was aborted due to timeout");},
  });
  assert.equal(result.failures,2);
  assert.deepEqual(result.failureCodes,["timeout","network_error"]);
  assert.equal(result.items.length,0);
  assert.equal(hasNewsDiscoveryCoverage(result),false);
});

test("news discovery is available only when at least one individual search succeeds", () => {
  assert.equal(hasNewsDiscoveryCoverage({ failures: 1, searchDiagnostics: [{ status: "failed" }, { status: "success" }] }), true);
  assert.equal(hasNewsDiscoveryCoverage({ failures: 8, searchDiagnostics: Array.from({ length: 8 }, () => ({ status: "failed" })) }), false);
  assert.equal(hasNewsDiscoveryCoverage({ failures: 7, searchDiagnostics: Array.from({ length: 8 }, (_, index) => ({ status: index === 0 ? "success" : "failed" })) }), true);
  assert.equal(hasNewsDiscoveryCoverage({ failures: 2, searchDiagnostics: [{ status: "failed" }, { status: "failed" }] }), false);
  assert.equal(hasNewsDiscoveryCoverage({ failures: 0, searchDiagnostics: [] }), false);
  assert.equal(hasNewsDiscoveryCoverage(null), false);
});
