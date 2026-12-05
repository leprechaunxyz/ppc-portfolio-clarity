import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "parse5";

test("production landing HTML has no parser errors", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const errors = [];
  parse(html, { onParseError: (error) => errors.push(error) });
  assert.deepEqual(errors, []);
});
