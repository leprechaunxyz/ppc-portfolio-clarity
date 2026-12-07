import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shell = readFileSync(new URL("../app/components/AppShell.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("workspace shell remains shared while route content remounts for a subtle enter transition", () => {
  assert.match(shell, /<div className="app">/);
  assert.match(shell, /<div className="content" key=\{pathname\}>\{children\}<\/div>/);
  assert.match(styles, /\.content\{animation:pageIn/);
  assert.match(styles, /@keyframes pageIn/);
});

test("workspace route transitions respect reduced-motion preferences", () => {
  assert.match(styles, /@media\(prefers-reduced-motion:reduce\)\{\.content\{animation:none\}\}/);
});
