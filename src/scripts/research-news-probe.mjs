import { readFileSync } from "node:fs";
import { buildResearchSentiment } from "../lib/research-sentiment.js";

const file = process.env.NEWS_PROBE_FILE || "/tmp/ppc-news-probe.json";
let data = {};
try {
  data = JSON.parse(readFileSync(file, "utf8"));
} catch {}

const items = Array.isArray(data.items) ? data.items : [];
const filings = Array.isArray(data.filings) ? data.filings : [];
const diagnostics = data.diagnostics || {};
const failureCodes = Array.isArray(diagnostics.failureCodes) ? diagnostics.failureCodes.join(",") : "none";
const now = Date.now();

console.log(
  `Research live probe: HTTP ${process.env.NEWS_HTTP_STATUS || "unknown"}; ` +
  `curlExit=${process.env.NEWS_CURL_STATUS || "unknown"}; ` +
  `publisherItems=${items.length}; SEC filings=${filings.length}; ` +
  `partial=${Boolean(data.partial)}; failureCodes=${failureCodes}; source=${data.source || "unknown"}`
);

for (const windowDays of [7, 30]) {
  const result = buildResearchSentiment({ items, filings, windowDays, now });
  const score = result.score === null ? "insufficient" : `${result.score}/100`;
  console.log(
    `Research sentiment ${windowDays}D: ${result.label}; score=${score}; ` +
    `sources=${result.count}; primary=${result.primaryCount}; ` +
    `positive=${result.positive}; negative=${result.negative}; neutral=${result.neutral}; ` +
    `trend=${result.trend}; latest=${result.latestAt || "none"}; ` +
    `reason=${result.insufficientReason || "none"}`
  );
  if (result.score === null) {
    console.log(`::warning::Research ${windowDays}D sentiment remains insufficient: ${result.insufficientReason}`);
  } else {
    console.log(`PASS Research ${windowDays}D sentiment is evidence-backed.`);
  }
}

if (items.length === 0) {
  console.log("::warning::Research publisher-news coverage is not accepted: no live publisher items were returned. Keep the provider-health issue open.");
} else {
  console.log("PASS Research endpoint returned live publisher-news items.");
}
