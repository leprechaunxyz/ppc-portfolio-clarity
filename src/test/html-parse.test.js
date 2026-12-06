import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("native Next.js root layout imports the global design system and metadata", () => {
  const layout = readFileSync(new URL("../app/layout.js", import.meta.url), "utf8");
  assert.match(layout, /globals\.css/);
  assert.match(layout, /metadata/);
  assert.match(layout, /PPC Portfolio Clarity/);
});

test("root route enters the native React overview instead of an HTML entrypoint", () => {
  const page = readFileSync(new URL("../app/page.js", import.meta.url), "utf8");
  assert.match(page, /redirect\(["']\/overview["']\)/);
});
