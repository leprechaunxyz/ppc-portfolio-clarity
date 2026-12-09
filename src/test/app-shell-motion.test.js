import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("workspace resets page scroll on route changes while preserving sidebar and mobile-menu scroll", () => {
  const shell = read("../app/components/AppShell.js");
  assert.doesNotMatch(shell, /ppc:page-scroll:|rememberedPageScroll|writePageScroll/);
  assert.match(shell, /ppc:sidebar-scroll/);
  assert.match(shell, /window\.history\.scrollRestoration="manual"/);
  assert.match(shell, /window\.scrollTo\(\{top:0,left:0,behavior:"instant"\}\)/);
  assert.match(shell, /mobileMenuScroll\.current=event\.currentTarget\.scrollTop/);
});

test("workspace applies scroll-triggered reveal motion and respects reduced motion", () => {
  const shell = read("../app/components/AppShell.js");
  const styles = read("../app/globals.css");
  assert.match(shell, /new IntersectionObserver/);
  assert.match(shell, /classList\.add\("scroll-reveal"\)/);
  assert.match(styles, /\.scroll-reveal\.is-revealed/);
});

test("landing page sections remain visible without relying on scroll animation", () => {
  const page = read("../app/page.js");
  const styles = read("../app/landing.module.css");
  assert.match(page, /data-landing-reveal/);
  assert.match(page, /Create a basket of stock-linked tokens/);
  assert.match(page, /Stock-market words/);
  assert.match(page, /new IntersectionObserver/);
  assert.match(page, /landing-reveal-ready/);
  assert.match(styles, /\.landing-reveal-ready \.home \[data-landing-reveal\]\{opacity:0/);
  assert.doesNotMatch(styles, /(?<!landing-reveal-ready )\.home \[data-landing-reveal\]\{opacity:0/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
});

test("mobile landing assurance points wrap into a centered static group", () => {
  const styles = read("../app/landing.module.css");
  assert.match(styles, /@media\(max-width:560px\)\{\s*\.assurance\{width:100%;overflow:visible;justify-content:center\}/);
  assert.match(styles, /\.assuranceTrack\{width:100%;max-width:100%;flex-wrap:wrap;justify-content:center;gap:6px 9px;animation:none;transform:none\}/);
  assert.match(styles, /\.assuranceTrack>span:nth-child\(n\+6\)\{display:none\}/);
});


test("mobile launcher is a round fixed bottom-center button outside the top bar", () => {
  const shell = read("../app/components/AppShell.js");
  const styles = read("../app/globals.css");
  const topbar = shell.slice(shell.indexOf('<div className="topbar">'), shell.indexOf('<div className="content"'));
  const launcher = shell.indexOf('className={`mobile-nav-fab');
  const mainClose = shell.indexOf('</main>', shell.indexOf('<div className="topbar">'));
  const backdrop = shell.indexOf('className={`mobile-nav-backdrop');
  assert.doesNotMatch(topbar, /mobile-nav-fab/, "the top bar must not contain the hamburger");
  assert.ok(launcher > mainClose && launcher < backdrop, "the launcher is a sibling below the main workspace");
  assert.match(styles, /\.mobile-nav-fab\{[\s\S]*?position:fixed!important;left:50%!important;right:auto!important;top:auto!important/);
  assert.match(styles, /bottom:calc\(8px \+ env\(safe-area-inset-bottom, 0px\)\)!important/);
  assert.match(styles, /width:48px!important;height:48px!important;flex:0 0 48px!important/);
});

test("mobile top bar contains the logo on the left and account/connect controls on the right", () => {
  const shell = read("../app/components/AppShell.js");
  const topbar = shell.slice(shell.indexOf('<div className="topbar">'), shell.indexOf('<div className="content"'));
  assert.ok(topbar.indexOf('className="topbrand"') < topbar.indexOf('className="topactions"'));
  assert.match(topbar, /<div className="topactions"><DemoModeToggle\/><WalletConnect\/><CloudSync compact\/><\/div>/);
  assert.doesNotMatch(topbar, /mobile-nav-fab/);
});


test("narrow mobile command bar keeps navigation, demo, wallet and Cloud Sync controls compact", () => {
  const demo = read("../app/components/DemoModeToggle.js");
  const wallet = read("../app/components/WalletConnect.js");
  const styles = read("../app/globals.css");
  assert.match(demo, /className="demo-mode-toggle"/);
  assert.match(wallet, /className="wallet-connect-wrap"/);
  assert.match(wallet, /className="wallet-connect-trigger"/);
  assert.match(styles, /@media\(max-width:420px\)\{[\s\S]*?\.main>\.topbar>\.topactions\{gap:3px!important;min-width:0!important;flex:1 1 auto!important;flex-shrink:1!important\}/);
  assert.match(styles, /\.topactions \.cloudsync-trigger span\{display:none!important\}/);
  assert.match(styles, /\.topactions \.wallet-connect-trigger\{display:block!important;max-width:80px!important/);
});


test("narrow mobile Base network-switch control remains visible beside a compact wallet account control", () => {
  const styles = read("../app/globals.css");
  assert.match(styles, /\.topactions \.wallet-connect-wrap>button:first-child:not\(\.wallet-connect-trigger\)\{display:grid!important;place-items:center!important;flex:0 0 34px!important;width:34px!important/);
  assert.match(styles, /\.topactions \.wallet-connect-wrap>button:first-child:not\(\.wallet-connect-trigger\)::after\{content:"Base";font-size:8px/);
  assert.match(styles, /\.topactions \.wallet-connect-trigger\{display:block!important;max-width:80px!important/);
});


test("mobile workspace dialog has explicit accessible launcher relationship and close control", () => {
  const shell = read("../app/components/AppShell.js");
  assert.match(shell, /aria-haspopup="dialog" aria-controls="mobile-workspace-navigation"/);
  assert.match(shell, /<section id="mobile-workspace-navigation"[^>]*role="dialog"/);
  assert.match(shell, /aria-label="Close workspace navigation" onClick=\{\(\)=>setMenuOpen\(false\)\}/);
});


test("mobile workspace dialog surfaces and close control respect the Dark theme", () => {
  const styles = read("../app/globals.css");
  assert.match(styles, /html\[data-theme="dark"\] \.mobile-nav-panel\{\s*background:var\(--surface\)!important;border-color:var\(--line2\)!important/);
  assert.match(styles, /html\[data-theme="dark"\] \.mobile-nav-head button\{\s*background:var\(--surface2\)!important;color:var\(--text\)!important/);
  assert.match(styles, /html\[data-theme="dark"\] \.mobile-nav-icon\{\s*background:#223858!important;color:#b7ceff!important/);
  assert.match(styles, /html\[data-theme="dark"\] \.mobile-nav-fade\{\s*background:linear-gradient\(transparent,var\(--surface\)\)!important/);
});


test("mobile navigation card descriptions retain readable Dark-theme contrast", () => {
  const styles = read("../app/globals.css");
  assert.match(styles, /html\[data-theme="dark"\] \.mobile-nav-card small\{color:var\(--muted\)!important\}/);
  assert.match(styles, /html\[data-theme="dark"\] \.mobile-nav-card\.active small\{color:#c7dcff!important\}/);
});
