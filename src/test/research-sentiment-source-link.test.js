import test from "node:test";
import assert from "node:assert/strict";
import { buildResearchBrief } from "../lib/research-brief.js";
import { buildResearchSentiment } from "../lib/research-sentiment.js";

const now = Date.parse("2026-12-10T12:00:00.000Z");

test("dated, source-linked research summary findings retain their dates in sentiment", () => {
  const brief = buildResearchBrief({
    asset: { name: "Example Corp", symbol: "EXM" },
    filings: [
      { form: "8-K", filedAt: "2026-12-09T10:00:00Z", title: "Example Corp beats estimates and raises guidance", url: "https://www.sec.gov/Archives/example-1" },
      { form: "10-Q", filedAt: "2026-12-08T10:00:00Z", title: "Example Corp reports strong demand and revenue growth", url: "https://www.sec.gov/Archives/example-2" },
    ],
    items: [
      { title: "Example Corp cuts guidance after weak demand", source: "Publisher A", publishedAt: "2026-12-07T10:00:00Z", url: "https://publisher.example/story-1" },
    ],
    now,
  });

  const sentiment = buildResearchSentiment({
    agentEvidence: brief.findings,
    windowDays: 7,
    now,
  });

  assert.equal(brief.findings.length, 3);
  assert.equal(sentiment.count, 3);
  assert.equal(sentiment.signalCount, 3);
  assert.notEqual(sentiment.score, null);
  assert.equal(sentiment.evidence.every(item => Number.isFinite(Date.parse(item.publishedAt)) && /^https:\/\//.test(item.url)), true);
});

test("undated or unlinked research findings cannot inflate the sentiment evidence threshold", () => {
  const sentiment = buildResearchSentiment({
    agentEvidence: [
      { title: "Company beats estimates", date: "2026-12-09T10:00:00Z", source: "Publisher A" },
      { title: "Strong demand supports growth", date: "2026-12-08T10:00:00Z", source: "Publisher B", url: "javascript:alert(1)" },
      { title: "Company raises guidance", date: "2026-12-07T10:00:00Z", source: "Publisher C", url: "https://publisher.example/story-3" },
    ],
    windowDays: 7,
    now,
  });

  assert.equal(sentiment.count, 1);
  assert.equal(sentiment.score, null);
  assert.match(sentiment.insufficientReason, /three unique, dated, source-linked/);
});

test("source-linked historical findings remain outside the current window", () => {
  const sentiment = buildResearchSentiment({
    agentEvidence: [
      { title: "Company beats estimates", date: "2026-11-01T10:00:00Z", source: "Publisher A", url: "https://publisher.example/old-1" },
      { title: "Strong demand supports growth", date: "2026-11-02T10:00:00Z", source: "Publisher B", url: "https://publisher.example/old-2" },
      { title: "Company raises guidance", date: "2026-11-03T10:00:00Z", source: "Publisher C", url: "https://publisher.example/old-3" },
    ],
    windowDays: 7,
    now,
  });

  assert.equal(sentiment.count, 0);
  assert.equal(sentiment.score, null);
  assert.match(sentiment.insufficientReason, /too old/);
});
