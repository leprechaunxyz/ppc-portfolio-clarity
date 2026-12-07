import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("native Next.js layout uses the single light theme", async () => {
  const layout = await readFile(new URL("../app/layout.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(layout, /<html lang="en" data-theme="light">/);
  assert.doesNotMatch(layout, /data-theme="dark"/);
  assert.match(styles, /color-scheme:\s*light/);
});
