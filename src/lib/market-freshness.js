export function getMarketFreshness(quote, now = Date.now()) {
  if (!quote) return { label:"No pool observation", tone:"unavailable", title:"No Base DEX pool observation was returned for this asset." };
  const timestamp = Date.parse(quote.retrievedAt || quote.observedAt || "");
  if (!Number.isFinite(timestamp) || timestamp > now) return { label:"Timestamp unavailable", tone:"unavailable", title:"The market-data retrieval timestamp is missing or invalid." };
  const age = Math.max(0, now - timestamp);
  const minutes = Math.floor(age / 60000);
  const retrieved = minutes < 1 ? "Retrieved just now" : "Retrieved " + minutes + "m ago";
  const tone = age <= 120000 ? "fresh" : age <= 300000 ? "stale" : "unavailable";
  return {
    label: tone === "fresh" ? retrieved : tone === "stale" ? "Stale · " + retrieved : "Outdated · " + retrieved,
    tone,
    title: "Market data retrieval time: " + new Date(timestamp).toLocaleString()
  };
}
