import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const trade = readFileSync(new URL("../app/trade/page.js", import.meta.url), "utf8");
const research = readFileSync(new URL("../app/components/NativePage.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const newsApi = readFileSync(new URL("../api/news.js", import.meta.url), "utf8");
const sentiment = readFileSync(new URL("../lib/research-sentiment.js", import.meta.url), "utf8");

test("Buy and Sell actions keep blue/red semantic colors in both themes", () => {
  assert.match(trade, /className=\{"trade-side-button trade-side-"\+value\}/);
  assert.match(trade, /aria-pressed=\{side===value\}/);
  assert.match(styles, /\.content \.trade-side-button\.trade-side-buy\[aria-pressed="true"\]\{[\s\S]*background:#245bd6!important;[\s\S]*color:#fff!important/);
  assert.match(styles, /\.content \.trade-side-button\.trade-side-sell\[aria-pressed="true"\]\{[\s\S]*background:#c43d4b!important;[\s\S]*color:#fff!important/);
  assert.match(styles, /\.content \.trade-side-button\[aria-pressed="false"\]\{[\s\S]*background:var\(--surface2\)!important;[\s\S]*color:var\(--muted\)!important/);
  assert.doesNotMatch(styles, /\.content \.trade-side-button\.trade-side-buy\s*\{/);
  assert.doesNotMatch(styles, /\.content \.trade-side-button\.trade-side-sell\s*\{/);
  assert.match(styles, /\.trade-side-button:focus-visible/);
  assert.match(styles, /\.trade-side-button:disabled/);
  assert.match(research, /trade-action-link trade-action-buy/);
  assert.match(research, /trade-action-link trade-action-sell/);
  assert.ok(styles.includes(".trade-action-link.trade-action-buy{background:#245bd6;color:#fff}"));
  assert.ok(styles.includes(".trade-action-link.trade-action-sell{background:#c43d4b;color:#fff"));
});

test("Buy form sentiment is rendered immediately after the jurisdiction acknowledgement", () => {
  const acknowledgement = trade.indexOf("For this stock-linked token, I confirm");
  const sentimentPanel = trade.indexOf('aria-label="Market sentiment for selected token"');
  assert.ok(acknowledgement >= 0 && sentimentPanel > acknowledgement);
  assert.match(trade, /side === "buy" && asset/);
  assert.match(trade, /MARKET SENTIMENT/);
});

test("Buy sentiment is issuer-specific, 30-day, source-aware, and rejects unverified tickers", () => {
  assert.match(trade, /symbols:String\(asset\.symbol\), lookbackDays:"30"/);
  assert.match(trade, /diagnostics\.companiesMatched\s*\|\|\s*0/);
  assert.match(trade, /buildResearchSentiment\(\{ items, filings, windowDays:30 \}\)/);
  assert.match(newsApi, /companies = resolveCompanies\(await registryResponse\.json\(\), symbols, query\)/);
  assert.match(sentiment, /currentWindow\.count>=3&&signalCount>=2/);
  assert.match(trade, /No directional score is displayed/);
});

test("Buy sentiment distinguishes loading, insufficient evidence, and provider failure and aborts stale token requests", () => {
  assert.match(trade, /status:"loading"/);
  assert.match(trade, /status:result\.score === null \? "insufficient" : "ready"/);
  assert.match(trade, /status:"unavailable"/);
  assert.match(trade, /controller\.abort\(\)/);
  assert.match(trade, /marketSentiment\.address !== String\(asset\.address\)\.toLowerCase\(\)/);
});


test("Trade mirrors the shared connected-wallet account and clears on disconnect", () => {
  assert.match(trade, /ppc:connected-wallet-address/);
  assert.match(trade, /window\.addEventListener\("ppc:wallet-account-changed", onWalletAccountChanged\)/);
  assert.match(trade, /window\.addEventListener\("storage", onWalletStorageChanged\)/);
  assert.match(trade, /state\?\.isConnected && state\?\.address/);
  assert.match(trade, /window\.removeEventListener\("ppc:wallet-account-changed", onWalletAccountChanged\)/);
});
