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

const rss = '<rss><channel><item><title>Issuer update</title><link>https://publisher.example/update</link><pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate><source>Publisher</source></item></channel></rss>';

test("publisher discovery serializes RSS requests by default to reduce upstream throttling", async () => {
  let active = 0, maximum = 0;
  const result = await loadNewsDiscovery([{ticker:"AAPL",title:"Apple Inc."},{ticker:"SNDK",title:"Sandisk"}], [], "", {
    fetchImpl: async () => {
      active++; maximum = Math.max(maximum, active);
      await new Promise(resolve => setTimeout(resolve, 2));
      active--;
      return new Response(rss, {status:200});
    },
    sleep: async () => {},
  });
  assert.equal(result.concurrency, 1);
  assert.equal(maximum, 1);
  assert.equal(result.failures, 0);
  assert.ok(result.searchDiagnostics.every(item => item.status === "success" && item.attempts === 1));
});

test("publisher discovery retries one transient 503 and retains successful results", async () => {
  let calls = 0, waits = 0;
  const result = await loadNewsDiscovery([{ticker:"AAPL",title:"Apple Inc."}], [], "", {
    fetchImpl: async () => {
      calls++;
      return calls === 1 ? new Response("temporarily unavailable", {status:503}) : new Response(rss, {status:200});
    },
    sleep: async milliseconds => { waits += milliseconds; },
  });
  assert.equal(calls, 2);
  assert.equal(waits, 750);
  assert.equal(result.failures, 0);
  assert.equal(result.items.length, 1);
  assert.equal(result.searchDiagnostics.filter(item => item.attempts === 2).length, 1);
});

test("publisher discovery does not retry HTTP 429 and exposes provider status", async () => {
  let calls = 0;
  const result = await loadNewsDiscovery([{ticker:"AAPL",title:"Apple Inc."}], [], "", {
    fetchImpl: async () => { calls++; return new Response("rate limited", {status:429}); },
    sleep: async () => {},
  });
  assert.equal(calls, 1);
  assert.equal(result.failures, 1);
  assert.deepEqual(result.failureCodes, ["http_429"]);
  assert.ok(result.searchDiagnostics.every(item => item.httpStatus === 429 && item.attempts === 1));
});

test("publisher discovery reports timeout/network failures without discarding independent issuer successes", async () => {
  let calls = 0;
  const result = await loadNewsDiscovery([
    {ticker:"AAPL",title:"Apple Inc."},
    {ticker:"SNDK",title:"Sandisk"},
  ], [], "", {
    fetchImpl: async () => {
      calls++;
      if (calls === 1) throw new Error("The operation was aborted due to timeout");
      return new Response(rss, {status:200});
    },
    sleep: async () => {},
  });
  assert.equal(calls, 2);
  assert.equal(result.failures, 1);
  assert.deepEqual(result.failureCodes, ["timeout"]);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.searchDiagnostics.map(item => item.status), ["failed", "success"]);
});


test("news discovery is available only when at least one individual search succeeds", () => {
  assert.equal(hasNewsDiscoveryCoverage({ failures: 1, searchDiagnostics: [{ status: "failed" }, { status: "success" }] }), true);
  assert.equal(hasNewsDiscoveryCoverage({ failures: 8, searchDiagnostics: Array.from({ length: 8 }, () => ({ status: "failed" })) }), false);
  assert.equal(hasNewsDiscoveryCoverage({ failures: 7, searchDiagnostics: Array.from({ length: 8 }, (_, index) => ({ status: index === 0 ? "success" : "failed" })) }), true);
  assert.equal(hasNewsDiscoveryCoverage({ failures: 2, searchDiagnostics: [{ status: "failed" }, { status: "failed" }] }), false);
  assert.equal(hasNewsDiscoveryCoverage({ failures: 0, searchDiagnostics: [] }), false);
  assert.equal(hasNewsDiscoveryCoverage(null), false);
});
