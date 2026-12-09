import test from "node:test";
import assert from "node:assert/strict";
import { describeResearchNewsFailure } from "../lib/research-status.js";

test("Research explains GDELT HTTP 429 without implying publisher coverage", () => {
  const message = describeResearchNewsFailure({ newsProvider: "GDELT DOC 2.0", failureCodes: ["http_429"], newsSearchFailures: 1 });
  assert.match(message, /GDELT is temporarily rate-limited/);
  assert.match(message, /only retrieved evidence is used/);
});

test("Research explains GDELT throttle and timeout diagnostics", () => {
  assert.match(describeResearchNewsFailure({ failureCodes: ["rate_limited"] }), /rate-limited/);
  assert.match(describeResearchNewsFailure({ failureCodes: ["timeout"] }), /request timeout/);
});

test("Research explains invalid GDELT queries and generic partial news failures", () => {
  assert.match(describeResearchNewsFailure({ failureCodes: ["invalid_query"] }), /rejected the search terms/);
  assert.match(describeResearchNewsFailure({ newsSearchFailures: 2 }), /coverage is incomplete/);
});

test("Research does not show a news warning when publisher retrieval succeeded", () => {
  assert.equal(describeResearchNewsFailure({ failureCodes: [], newsSearchFailures: 0 }), "");
  assert.equal(describeResearchNewsFailure(null), "");
});
