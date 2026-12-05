import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { normalizeSymbol, resolveCompanies, normalizeFilings } = require("../lib/news-core.cjs");
const registry = {
  a: { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." },
  b: { cik_str: 1318605, ticker: "TSLA", title: "Tesla, Inc." },
  c: { cik_str: 1234567, ticker: "PINE", title: "Pineapple Financial Inc." },
};
test("normalizes tokenized-stock suffixes and resolves SEC tickers", () => {
  assert.equal(normalizeSymbol("AAPLc"), "AAPL");
  assert.deepEqual(resolveCompanies(registry, ["AAPLc"], "").map((x) => x.ticker), ["AAPL"]);
});
test("query resolution matches issuer names without returning unrelated issuers", () => {
  assert.deepEqual(resolveCompanies(registry, [], "Tesla").map((x) => x.ticker), ["TSLA"]);
  assert.deepEqual(resolveCompanies(registry, [], "Apple").map((x) => x.ticker), ["AAPL"]);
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
