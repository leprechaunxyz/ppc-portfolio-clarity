export function getMarketUpstreamFailure(status, retryAfterHeader, now = Date.now()) {
  const rateLimited = Number(status) === 429;
  let retryAfterSeconds = null;

  if (rateLimited) {
    const raw = String(retryAfterHeader || "").trim();
    const numeric = Number(raw);
    if (raw && Number.isFinite(numeric) && numeric >= 0) {
      retryAfterSeconds = Math.max(1, Math.min(3600, Math.ceil(numeric)));
    } else if (raw) {
      const retryAt = Date.parse(raw);
      if (Number.isFinite(retryAt)) {
        retryAfterSeconds = Math.max(1, Math.min(3600, Math.ceil((retryAt - now) / 1000)));
      }
    }
    if (retryAfterSeconds == null) retryAfterSeconds = 60;
  }

  return {
    status: rateLimited ? 503 : 502,
    code: rateLimited ? "UPSTREAM_RATE_LIMITED" : "UPSTREAM_UNAVAILABLE",
    error: rateLimited
      ? "Market data provider is rate-limiting requests. Previously retrieved observations are retained with their original freshness; try again shortly."
      : "Market data is temporarily unavailable",
    retryAfterSeconds,
  };
}
