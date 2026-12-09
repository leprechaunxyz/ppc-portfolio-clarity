import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("native Next.js root layout imports the global design system and metadata", () => {
  const layout = readFileSync(new URL("../app/layout.js", import.meta.url), "utf8");
  assert.match(layout, /globals\.css/);
  assert.match(layout, /metadata/);
  assert.match(layout, /PPC Portfolio Clarity/);
});

test("root route preserves the public product landing page in native React", () => {
  const page = readFileSync(new URL("../app/page.js", import.meta.url), "utf8");
  assert.match(page, /landing\.module\.css/);
  assert.match(page, /Build your stock basket/);
  assert.match(page, /Program every allocation/);
  assert.match(page, /href="\/overview"/);
  assert.match(page, /HOW IT WORKS/);
  assert.match(page, /WHAT PPC SHOWS YOU/);
  assert.match(page, /Stock-market words/);
  assert.match(page, /Rebalance/);
  assert.match(page, /assuranceTrack/);
  assert.match(page, /YOU APPROVE EVERY ACTION/);
  assert.doesNotMatch(page, /SAMPLE WORKSPACE/);
  assert.doesNotMatch(page, /data-demo-tab|role="tab"/);
});
