import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/components/NativePage.js", import.meta.url), "utf8");

test("Research reports partial SEC/news retrieval and source freshness instead of implying completeness", () => {
  assert.match(source, /newsPayload\.partial/);
  assert.match(source, /diagnostics\.secError/);
  assert.match(source, /newsSearchFailures/);
  assert.match(source, /researchMeta\.fetchedAt/);
  assert.match(source, /Information check:/);
});
