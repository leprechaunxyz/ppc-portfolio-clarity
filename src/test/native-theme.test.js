import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("workspace theme toggle persists and switches both light and dark modes", async () => {
  const layout = await readFile(new URL("../app/layout.js", import.meta.url), "utf8");
  const shell = await readFile(new URL("../app/components/AppShell.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const landing = await readFile(new URL("../app/page.js", import.meta.url), "utf8");
  const landingStyles = await readFile(new URL("../app/landing.module.css", import.meta.url), "utf8");
  const appkit = await readFile(new URL("../appkit.js", import.meta.url), "utf8");

  assert.match(layout, /<html lang="en" data-theme="light"(?:\\s+suppressHydrationWarning)?>/);
  assert.ok(shell.includes('localStorage.getItem("ppc:theme")'));
  assert.ok(shell.includes('localStorage.setItem("ppc:theme",next)'));
  assert.ok(shell.includes("document.documentElement.dataset.theme=next"));
  assert.ok(shell.includes("appKit.setThemeMode?.(next)"));
  assert.ok(shell.includes('className="theme-toggle"'));
  assert.ok(shell.includes("function toggleTheme()"));
  assert.ok(shell.includes("ppc:theme-changed"));
  assert.ok(appkit.includes('window.localStorage.getItem("ppc:theme") === "dark" ? "dark" : "light"'));
  assert.ok(appkit.includes("themeMode: initialThemeMode"));
  assert.match(styles, /#root \.app \.topbar\{[\s\S]*?position:sticky!important[\s\S]*?top:0!important/);
  assert.match(styles, /html\[data-theme="dark"\]\{[\s\S]*?color-scheme:dark/);
  assert.match(styles, /@media\(max-width:720px\)\{[\s\S]*?position:sticky;position:-webkit-sticky;top:0;z-index:40/);
  assert.ok(styles.includes('html[data-theme="light"] .theme-toggle'));
  assert.ok(styles.includes('html[data-theme="dark"] .theme-toggle'));
  assert.ok(styles.includes("--accent:#245bd6!important"));
  assert.ok(styles.includes("--accent:#8fb0ff!important"));
  assert.ok(styles.includes('.content section[style*="background"]'));
  assert.ok(styles.includes('.content input[style*="background"]'));
  assert.ok(landing.includes("function toggleTheme()"));
  assert.ok(landing.includes("className={styles.themeToggle}"));
  assert.ok(landing.includes("ppc:theme-changed"));
  assert.ok(landing.includes('import("../appkit.js")'));
  assert.ok(landingStyles.includes(':global(html[data-theme="dark"]) .home'));
});
