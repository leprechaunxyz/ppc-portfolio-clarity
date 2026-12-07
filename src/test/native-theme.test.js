import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("native Next.js layout defaults to light and restores the saved dashboard theme before paint", async () => {
  const layout = await readFile(new URL("../app/layout.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(layout, /<html lang="en" suppressHydrationWarning>/);
  assert.match(layout, /localStorage\.getItem\(["']ppc:theme["']\)/);
  assert.match(layout, /\?["']dark["']:["']light["']/);
  assert.match(layout, /document\.documentElement\.dataset\.theme=["']light["']/);
  assert.match(styles, /color-scheme:\s*light/);
});
