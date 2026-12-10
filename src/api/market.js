import marketCore from "../lib/market-core.cjs";
import { getMarketUpstreamFailure } from "../lib/market-upstream-error.js";
const { normalizeMarketPairs } = marketCore;

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const requested = [...new Set(String(req.query?.addresses || "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => /^0x[a-fA-F0-9]{40}$/.test(value))
    .map((value) => value.toLowerCase()))].slice(0, 30);

  if (!requested.length) return res.status(200).json({
    pairs: [], requestedAddresses: [], fetchedAt: new Date().toISOString(), source: "DexScreener",
  });

  try {
    // Retry only transient upstream failures. A bounded retry prevents one
    // short provider/network wobble from blanking an entire 30-token batch.
    // Long Retry-After values are returned rather than holding a serverless
    // request open while the provider is explicitly throttling us.
    let response;
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        response = await fetch("https://api.dexscreener.com/latest/dex/tokens/" + requested.join(","), {
          signal: AbortSignal.timeout(10000),
          headers: { Accept: "application/json" },
        });
        if (response.ok) break;
        const upstreamError = new Error("DexScreener returned HTTP " + response.status);
        upstreamError.upstreamStatus = response.status;
        upstreamError.retryAfter = response.headers.get("retry-after");
        const retryable = response.status === 429 || [500, 502, 503, 504].includes(response.status);
        if (!retryable || attempt === 2) throw upstreamError;
        const retrySeconds = Number(upstreamError.retryAfter);
        const delay = response.status === 429
          ? (Number.isFinite(retrySeconds) && retrySeconds >= 0 && retrySeconds <= 1 ? Math.max(250, retrySeconds * 1000) : 0)
          : 250 * (attempt + 1);
        if (!delay) throw upstreamError;
        await new Promise(resolve => setTimeout(resolve, delay));
        lastError = upstreamError;
      } catch (error) {
        lastError = error;
        const retryable = !Number.isInteger(error?.upstreamStatus)
          || error.upstreamStatus === 429
          || [500, 502, 503, 504].includes(error.upstreamStatus);
        if (!retryable || attempt === 2 || error?.upstreamStatus === 429) throw error;
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
    if (!response?.ok) throw lastError || new Error("DexScreener request failed");
    const payload = await response.json();
    const fetchedAt = new Date().toISOString();
    const pairs = normalizeMarketPairs(payload.pairs || [], requested, fetchedAt);
    return res.status(200).json({
      fetchedAt, requestedAddresses: requested, pairs, source: "DexScreener",
      note: "DEX prices and liquidity are market observations, not issuer NAV or executable quotes. Quote-side price changes are withheld when they cannot be derived reliably.",
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    const failure = getMarketUpstreamFailure(error?.upstreamStatus, error?.retryAfter);
    // Retain a sanitized diagnostic record so future provider incidents can be attributed.
    // Do not log token addresses, request query strings, or credentials.
    console.error("[market-api] upstream request failed", {
      provider: "DexScreener",
      code: failure.code,
      upstreamStatus: Number.isInteger(Number(error?.upstreamStatus)) ? Number(error.upstreamStatus) : null,
      timeout: error?.name === "TimeoutError" || error?.name === "AbortError",
      requestedCount: requested.length,
      errorName: error?.name || "UnknownError",
      detail: error?.name === "TimeoutError" ? "Upstream request timed out" : error?.name === "AbortError" ? "Upstream request aborted" : error?.upstreamStatus ? "Upstream returned HTTP " + Number(error.upstreamStatus) : "Upstream fetch or response processing failed",
    });
    if (failure.retryAfterSeconds != null) res.setHeader("Retry-After", String(failure.retryAfterSeconds));
    return res.status(failure.status).json({
      fetchedAt: new Date().toISOString(), requestedAddresses: requested, pairs: [],
      source: "DexScreener", code: failure.code, error: failure.error,
      ...(failure.retryAfterSeconds == null ? {} : { retryAfterSeconds: failure.retryAfterSeconds }),
      detail: error instanceof Error ? error.message : "Unknown upstream error",
    });
  }
}
