import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("mobile wallet handoff prefers deep links and keeps injected providers enabled", () => {
  const source = readFileSync(new URL("../appkit.js", import.meta.url), "utf8");
  assert.match(source, /experimental_preferUniversalLinks:\\s*false/);
  assert.match(source, /enableInjected:\\s*true/);
  assert.match(source, /enableEIP6963:\\s*true/);
});
