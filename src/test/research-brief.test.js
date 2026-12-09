import test from "node:test";
import assert from "node:assert/strict";
import { buildResearchBrief } from "../lib/research-brief.js";

test("prioritizes primary SEC filings and keeps news classified as discovery leads", () => {
  const brief = buildResearchBrief({
    asset: { name: "Example Corp", symbol: "EXM" },
    filings: [{ form: "8-K", filedAt: "2026-12-07T10:00:00Z", title: "Example Corp filed 8-K", url: "https://www.sec.gov/example" }],
    items: [{ title: "Example Corp announces product launch", source: "Publisher", publishedAt: "2026-12-07T11:00:00Z" }],
    now: Date.parse("2026-12-07T12:00:00Z"),
  });
  assert.match(brief.summary, /1 official company filing\(s\) and 1 news story\/stories to check/);
  assert.equal(brief.freshness, "Sources checked within the last 24 hours");
  assert.ok(brief.findings.some(item => item.kind === "filing" && item.label === "Current report"));
  assert.ok(brief.findings.some(item => item.kind === "news" && item.review === "Check the original company source"));
  assert.match(brief.limitation, /does not prove what caused a change/);
  assert.equal(brief.scenarios.length, 3);
  assert.match(brief.scenarioNote, /not predictions/);
});

test("does not invent a positive or negative impact when no source material exists", () => {
  const brief = buildResearchBrief({ asset: { symbol: "EXM" }, now: Date.parse("2026-12-07T12:00:00Z") });
  assert.match(brief.summary, /No information was found/);
  assert.equal(brief.freshness, "Timestamp unavailable");
  assert.equal(brief.findings.length, 0);
  assert.equal(brief.scenarios.length, 0);
});
