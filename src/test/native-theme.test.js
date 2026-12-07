import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("native Next.js workspace honors the saved light or dark theme", async () => {
  const layout = await readFile(new URL("../app/layout.js", import.meta.url), "utf8");
  const shell = await readFile(new URL("../app/components/AppShell.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const settings = await readFile(new URL("../app/components/NativePage.js", import.meta.url), "utf8");

  assert.match(layout, /<html lang="en" data-theme="light" suppressHydrationWarning>/);
  assert.match(shell, /localStorage\.getItem\("ppc:theme"\)==="dark"\?"dark":"light"/);
  assert.match(shell, /document\.documentElement\.dataset\.theme=theme/);
  assert.match(shell, /appKit\.setThemeMode\?\.\(theme\)/);
  assert.match(shell, /window\.addEventListener\("ppc:theme-changed",applyTheme\)/);
  assert.match(settings, /localStorage\.setItem\("ppc:theme",theme\)/);
  assert.match(settings, /new Event\("ppc:theme-changed"\)/);
  assert.match(styles, /@media\(min-width:721px\)\{[\s\S]*?\.main>\.topbar\{[\s\S]*?position:sticky!important;top:0!important/);
  assert.match(styles, /html\[data-theme="dark"\] \.topbar \.topactions>button\[aria-pressed\]/);
});


test("AI chat follows the dark theme and keeps the newest message in view", async () => {
  const chat = await readFile(new URL("../app/components/InvestigationChat.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(chat, /className="ppc-ai-chat"/);
  assert.match(chat, /New chat/);
  assert.match(chat, /bottomRef\.current\?\.scrollIntoView/);
  assert.match(chat, /event\.key==="Enter"&&!event\.shiftKey/);
  assert.match(styles, /html\[data-theme="dark"\] \.content \.page \.ppc-ai-chat/);
  assert.match(styles, /\.ppc-ai-chat textarea::placeholder/);
});
