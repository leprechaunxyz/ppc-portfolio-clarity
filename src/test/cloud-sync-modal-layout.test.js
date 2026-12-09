import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("compact Cloud Sync header reserves space for the absolute close button", () => {
  const source = readFileSync(resolve(root, "app", "components", "CloudSync.js"), "utf8");
  assert.ok(source.includes("...(compact?{paddingRight:32}:{})"));
  assert.ok(source.includes('aria-label="Close Cloud Sync"'));
  assert.ok(source.includes('aria-modal={compact?"true":undefined}'));
});
