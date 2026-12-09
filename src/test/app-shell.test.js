import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shell = readFileSync(new URL("../app/components/AppShell.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("workspace shell remains shared while route content remounts for a subtle enter transition", () => {
  assert.match(shell, /<div className="app">/);
  assert.match(shell, /<div className="content" key=\{pathname\}><PlainLanguageHelp \/>\{children\}<\/div>/);
  assert.match(styles, /\.content\{animation:pageIn/);
  assert.match(styles, /@keyframes pageIn/);
});

test("landing page does not initialize the wallet module; workspace theme sync remains enabled", () => {
  assert.match(shell, /if\(isWorkspace\)import\("\.\.\/\.\.\/appkit\.js"\)/);
  assert.match(shell, /\},\[isWorkspace\]\);/);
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

test("workspace navigation disables Next.js automatic scroll and restores after layout growth", () => {
  assert.equal((shell.match(/scroll=\{false\}/g) || []).length, 4);
  assert.match(shell, /pendingPageRestore\.current=\{pathname,top:target\}/);
  assert.match(shell, /new ResizeObserver\(restore\)/);
  assert.match(shell, /if\(pending\?\.pathname===pathname\)/);
});

test("new workspace routes start at the top while previously visited routes restore their own scroll", () => {
  assert.match(shell, /const destination=readPageScroll\(pathname\);\s*const target=destination===null\?0:destination;/);
  assert.doesNotMatch(shell, /const target=destination===null\?\(carried===null\?0:carried\):destination/);
  const exactRestoreGuard = "if(Math.abs(window.scrollY-pending.top)<=2)";
  assert.equal(shell.split(exactRestoreGuard).length - 1, 2);
  assert.match(shell, /writePageScroll\(pathname,window\.scrollY\)/);
});

test("dark sidebar footer retains theme surface and readable network copy", () => {
  assert.match(styles, /html\[data-theme="dark"\] \.sidebar>\.sidebarbottom\{background:#111c2c!important/);
  assert.match(styles, /html\[data-theme="dark"\] \.sidebar>\.sidebarbottom \.sidehint\{color:#9eafc5!important/);
});


test("Cloud Sync HUD portals above the app and locks the background while open", () => {
  const cloudSync = readFileSync(new URL("../app/components/CloudSync.js", import.meta.url), "utf8");
  assert.match(cloudSync, /createPortal\(/);
  assert.match(cloudSync, /appRoot\.inert=true/);
  assert.match(cloudSync, /appRoot\.setAttribute\("aria-hidden","true"\)/);
  assert.match(cloudSync, /document\.body\.style\.position="fixed"/);
  assert.match(cloudSync, /document\.body\.style\.overflow="hidden"/);
  assert.match(cloudSync, /backdropFilter:"blur\(10px\)"/);
});

test("Cloud Sync modal traps focus, handles Escape and restores scroll and focus", () => {
  const cloudSync = readFileSync(new URL("../app/components/CloudSync.js", import.meta.url), "utf8");
  assert.match(cloudSync, /event\.key==="Escape"/);
  assert.match(cloudSync, /event\.key!=="Tab"/);
  assert.match(cloudSync, /focusableSelector/);
  assert.match(cloudSync, /window\.scrollTo\(0,scrollY\)/);
  assert.match(cloudSync, /target\.focus\?\.\(\{preventScroll:true\}\)/);
  assert.match(cloudSync, /data-cloud-sync-close/);
});

test("Cloud Sync nested wallet consent keeps its own modal focus scope", () => {
  const cloudSync = readFileSync(new URL("../app/components/CloudSync.js", import.meta.url), "utf8");
  assert.match(cloudSync, /aria-labelledby="cloud-sync-consent-title"/);
  assert.match(cloudSync, /consentRef\.current/);
  assert.match(cloudSync, /consentTriggerRef\.current\?\.focus/);
  assert.match(cloudSync, /w3m-modal,appkit-modal,\[data-appkit-modal\]/);
  assert.match(cloudSync, /if\(walletModalOpen\(\)\)return/);
});
