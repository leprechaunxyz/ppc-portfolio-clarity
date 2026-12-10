import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("native Next.js workspace honors the saved light or dark theme", async () => {
  const layout = await readFile(new URL("../app/layout.js", import.meta.url), "utf8");
  const shell = await readFile(new URL("../app/components/AppShell.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const settings = await readFile(new URL("../app/components/NativePage.js", import.meta.url), "utf8");
  const appkit = await readFile(new URL("../appkit.js", import.meta.url), "utf8");

  assert.match(layout, /<html lang="en" data-theme="light" suppressHydrationWarning>/);
  assert.match(layout, /localStorage\.getItem\("ppc:theme"\)==="dark"\?"dark":"light"/);
  assert.match(layout, /root\.style\.colorScheme=theme/);
  assert.ok(layout.indexOf("<head><script") < layout.indexOf("<body>"), "saved theme bootstrap must execute in the head before the body can paint");
  assert.match(shell, /localStorage\.getItem\("ppc:theme"\)==="dark"\?"dark":"light"/);
  assert.match(shell, /document\.documentElement\.dataset\.theme=theme/);
  assert.match(shell, /appKit\.setThemeMode\?\.\(theme\)/);
  assert.match(shell, /window\.addEventListener\("ppc:theme-changed",applyTheme\)/);
  assert.match(appkit, /window\.localStorage\.getItem\("ppc:theme"\) === "dark" \? "dark" : "light"/);
  assert.match(appkit, /themeMode: initialThemeMode/);
  assert.match(settings, /localStorage\.setItem\("ppc:theme",theme\)/);
  assert.match(settings, /new Event\("ppc:theme-changed"\)/);
  assert.match(styles, /@media\(min-width:721px\)\{[\s\S]*?\.main>\.topbar\{[\s\S]*?position:sticky!important;top:0!important/);
  assert.match(styles, /html\[data-theme="dark"\] \.topbar \.topactions>button\[aria-pressed\]/);
});
