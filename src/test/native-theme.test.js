import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("workspace theme toggle persists and switches both light and dark modes", async () => {
  const layout = await readFile(new URL("../app/layout.js", import.meta.url), "utf8");
  const shell = await readFile(new URL("../app/components/AppShell.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

  assert.match(layout, /<html lang="en" data-theme="light">/);
  assert.match(shell, /localStorage\.getItem\("ppc:theme"\)/);
  assert.match(shell, /localStorage\.setItem\("ppc:theme",next\)/);
  assert.match(shell, /document\.documentElement\.dataset\.theme=next/);
  assert.match(shell, /appKit\.setThemeMode\?\.\(next\)/);
  assert.match(shell, /appKit\.setThemeMode\?\.\(stored\)/);
  assert.match(shell, /className="theme-toggle top-theme-toggle"/);
  assert.match(shell, /className="top-demo-link" href="\/#demo"/);
  assert.match(styles, /#root \.app \.topbar\{[\s\S]*?position:sticky!important[\s\S]*?top:0!important/);
  assert.match(styles, /html\[data-theme="dark"\]\{[\s\S]*?color-scheme:dark/);
  assert.match(styles, /html\[data-theme="dark"\] \.topbar/);
  assert.match(styles, /html\[data-theme="dark"\] \.content section\[style\*="background"\]/);
});
