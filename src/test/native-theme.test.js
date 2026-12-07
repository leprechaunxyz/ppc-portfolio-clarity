import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("native Next.js layout enforces the light-only application theme", async () => {
  const layout = await readFile(new URL("../app/layout.js", import.meta.url), "utf8");
  const shell = await readFile(new URL("../app/components/AppShell.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(layout, /<html lang="en" data-theme="light" suppressHydrationWarning>/);
  assert.doesNotMatch(layout, /document\.documentElement\.dataset\.theme/);
  assert.doesNotMatch(layout, /localStorage\.getItem\(["']ppc:theme["']\)/);
  assert.match(shell, /const applyTheme=\(\)=>\{document\.documentElement\.dataset\.theme=["']light["'];\};/);
  assert.doesNotMatch(shell, /localStorage\.getItem\(["']ppc:theme["']\)/);
  assert.match(styles, /color-scheme:\s*light/);
});
