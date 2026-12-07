import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("shared typography tokens load globally and establish readable body and metadata sizes", () => {
  const layout = read("../app/layout.js");
  const scale = read("../app/type-scale.css");
  assert.match(layout, /import ["']\.\/type-scale\.css["']/);
  assert.match(scale, /--type-body:0\.9375rem/);
  assert.match(scale, /--type-meta:0\.75rem/);
  assert.match(scale, /\.navitem\{font-size:14px\}/);
  assert.match(scale, /td\{font-size:13px\}/);
});

test("landing hero retains centered composition and enlarged navigation/CTA", () => {
  const styles = read("../app/landing.module.css");
  assert.match(styles, /\.hero\{[^}]*justify-items:center[^}]*text-align:center/);
  assert.match(styles, /\.nav nav a,\.baseLabel\{font-size:14px\}/);
  assert.match(styles, /\.launch,\.primary\{font-size:14px/);
});
