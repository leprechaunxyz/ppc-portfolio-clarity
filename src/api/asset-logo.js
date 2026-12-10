const SYMBOL = /^[A-Z0-9][A-Z0-9.-]{0,14}C$/i;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export async function fetchCoinbaseTokenLogo(symbol, fetchImpl = fetch) {
  const ticker = String(symbol || "").trim();
  if (!SYMBOL.test(ticker)) { const error = new Error("A verified Coinbase tokenized-stock symbol is required."); error.statusCode = 400; throw error; }
  const url = "https://api.coinbase.com/v1/tokenized-stocks/images/" + encodeURIComponent(ticker) + ".png";
  const response = await fetchImpl(url, {
    method: "GET",
    redirect: "follow",
    headers: { Accept: "image/avif,image/webp,image/png,image/*" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) { const error = new Error("Coinbase could not resolve the token logo (HTTP " + response.status + ")."); error.statusCode = response.status === 404 ? 404 : 502; throw error; }
  const contentType = String(response.headers?.get?.("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("image/")) { const error = new Error("Coinbase returned a non-image token logo response."); error.statusCode = 502; throw error; }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) { const error = new Error("Coinbase returned an empty or oversized token logo."); error.statusCode = 502; throw error; }
  return { bytes, contentType };
}

export default async function handler(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  try {
    const { bytes, contentType } = await fetchCoinbaseTokenLogo(req.query?.symbol);
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(bytes.byteLength));
    return res.status(200).end(bytes);
  } catch (error) {
    const status = Number.isInteger(error?.statusCode) ? error.statusCode : 502;
    res.setHeader("Cache-Control", status === 404 ? "public, max-age=300, s-maxage=300" : "no-store");
    return res.status(status).json({ error: error?.message || "Token logo unavailable." });
  }
}
