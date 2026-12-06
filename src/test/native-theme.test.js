import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("native Next.js layout uses the dark theme that matches the migrated workspace", async () => {
  const layout = await readFile(new URL("../app/layout.js", import.meta.url), "utf8");
  assert.match(layout, /<html lang="en" data-theme="dark">/);
  assert.doesNotMatch(layout, /data-theme="light"/);
});
