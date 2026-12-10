const SYMBOL = /^[A-Z0-9][A-Z0-9.-]{0,14}C$/i;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export async function fetchCoinbaseTokenLogo(symbol, fetchImpl = fetch) {
  const ticker = String(symbol || "").trim();
  if (!SYMBOL.test(ticker)) throw new Error("A verified Coinbase tokenized-stock symbol is required.");
  const url = "https://api.coinbase.com/v1/tokenized-stocks/images/" + encodeURIComponent(ticker) + ".png";
  const response = await fetchImpl(url, {
    method: "GET",
    redirect: "follow",
    headers: { Accept: "image/avif,image/webp,image/png,image/*" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Coinbase could not resolve the token logo (HTTP " + response.status + ").");
  const contentType = String(response.headers?.get?.("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("image/")) throw new Error("Coinbase returned a non-image token logo response.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error("Coinbase returned an empty or oversized token logo.");
  return { bytes, contentType };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  try {
    const { bytes, contentType } = await fetchCoinbaseTokenLogo(req.query?.symbol);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(bytes.byteLength));
    return res.status(200).send(bytes);
  } catch (error) {
    return res.status(404).json({ error: error?.message || "Token logo unavailable." });
  }
}
