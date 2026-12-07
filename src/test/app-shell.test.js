import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shell = readFileSync(new URL("../app/components/AppShell.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("workspace shell remains shared while route content remounts for a subtle enter transition", () => {
  assert.match(shell, /<div className="app">/);
  assert.match(shell, /<div className="content" key=\{pathname\}>\{children\}<\/div>/);
  assert.match(styles, /\.content\{animation:pageIn/);
  assert.match(styles, /@keyframes pageIn/);
});

test("workspace route transitions respect reduced-motion preferences", () => {
  assert.match(styles, /@media\(prefers-reduced-motion:reduce\)\{\.content\{animation:none\}\}/);
});

test("landing hero remains centered and shares the workspace blue accent", () => {
  const landing = readFileSync(new URL("../app/landing.module.css", import.meta.url), "utf8");
  const globalStyles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(landing, /--accent:#245bd6/);
  assert.match(landing, /\.hero\{[^}]*justify-items:center[^}]*text-align:center/);
  assert.match(landing, /\.copy\{[^}]*align-items:center/);
  assert.match(globalStyles, /--brand:#245bd6/);
});

test("desktop sidebar, mobile navigation and per-route page scroll positions are restored", () => {
  assert.match(shell, /rememberedPageScroll = new Map\(\)/);
  assert.match(shell, /writePageScroll\(pathname,window\.scrollY\)/);
  assert.match(shell, /writeSidebarScroll\(sidebarRef\.current\)/);
  assert.match(shell, /mobileMenuScroll\.current = mobilePanelRef\.current\.scrollTop/);
  assert.match(shell, /mobilePanelRef\.current\.scrollTop=mobileMenuScroll\.current/);
});
