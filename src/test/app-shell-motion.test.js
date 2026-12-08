import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("workspace restores page and sidebar scroll positions across internal navigation", () => {
  const shell = read("../app/components/AppShell.js");
  assert.match(shell, /ppc:page-scroll:/);
  assert.match(shell, /ppc:sidebar-scroll/);
  assert.match(shell, /window\.history\.scrollRestoration="manual"/);
  assert.match(shell, /window\.scrollTo\(\{top:pending\.top,left:0,behavior:"instant"\}\)/);
  assert.match(shell, /mobileMenuScroll\.current=event\.currentTarget\.scrollTop/);
});

test("workspace applies scroll-triggered reveal motion and respects reduced motion", () => {
  const shell = read("../app/components/AppShell.js");
  const styles = read("../app/globals.css");
  assert.match(shell, /new IntersectionObserver/);
  assert.match(shell, /classList\.add\("scroll-reveal"\)/);
  assert.match(styles, /\.scroll-reveal\.is-revealed/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
});

test("landing page reveals sections as they enter view and respects reduced motion", () => {
  const page = read("../app/page.js");
  const styles = read("../app/landing.module.css");
  assert.match(page, /data-landing-reveal/);
  assert.match(page, /new IntersectionObserver/);
  assert.match(styles, /\.home \[data-landing-reveal\]\.is-visible/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
});

test("mobile landing assurance points wrap into a centered static group", () => {
  const styles = read("../app/landing.module.css");
  assert.match(styles, /@media\(max-width:560px\)\{\s*\.assurance\{width:100%;overflow:visible;justify-content:center\}/);
  assert.match(styles, /\.assuranceTrack\{width:100%;max-width:100%;flex-wrap:wrap;justify-content:center;gap:6px 9px;animation:none;transform:none\}/);
  assert.match(styles, /\.assuranceTrack>span:nth-child\(n\+6\)\{display:none\}/);
});
