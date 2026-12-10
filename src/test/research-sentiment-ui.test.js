import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/components/NativePage.js", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/news.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("Research sentiment period changes fetch a fresh period-specific news corpus", () => {
  assert.match(page, /async function changeSentimentWindow\(days\)/);
  assert.match(page, /params\.set\("lookbackDays",String\(days\)\)/);
  assert.match(page, /fetch\("\/api\/news\?"\+params\.toString\(\)/);
  assert.match(page, /sentimentRequest\.current\?\.abort\(\)/);
  assert.match(api, /queryValue\("lookbackDays"\)/);
  assert.match(api, /loadNewsDiscovery\(companies, symbols\.map\(normalizeSymbol\), query, \{ lookbackDays \}\)/);
});

test("Research sentiment exposes loading, a clearly labeled score and an animated marker", () => {
  assert.match(page, /Refreshing \{sentimentWindowDays\}-day news and analyzing sources/);
  assert.match(page, /Sentiment score:/);
  assert.match(page, /transition:"left 850ms cubic-bezier/);
  assert.match(page, /aria-live="polite"/);
  assert.match(styles, /@keyframes ppcSentimentSpin/);
});

test("Research sentiment prevents stale requests from replacing the selected period", () => {
  assert.match(page, /sentimentRequest\.current!==controller/);
  assert.match(page, /sentimentRequest\.current===controller\)\{sentimentRequest\.current=null;setSentimentLoading\(false\);\}/);
});
