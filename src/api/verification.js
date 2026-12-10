import { fetchKeldrinAssetCheck } from "../lib/keldrin-verification.js";

const ADDRESS = /^0x[a-f0-9]{40}$/i;
const MAX_ADDRESSES = 20;
const CONCURRENCY = 4;

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const addresses = [...new Set(String(req.query?.addresses || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean))];
  if (!addresses.length || addresses.length > MAX_ADDRESSES || addresses.some(address => !ADDRESS.test(address))) {
    return res.status(400).json({ error: "Provide between 1 and " + MAX_ADDRESSES + " valid Base contract addresses." });
  }

  const results = new Array(addresses.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < addresses.length) {
      const index = cursor++;
      try { results[index] = await fetchKeldrinAssetCheck(addresses[index]); }
      catch {
        results[index] = {
          address: addresses[index], status: "insufficient_information", identityResult: "unknown",
          counts: { pass: 0, review: 0, fail: 0, unknown: 1, info: 0 },
          checks: [], checkedAt: new Date().toISOString(), coverageLevel: null,
          error: "Keldrin verification could not be reached. No pass is inferred.",
        };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, addresses.length) }, worker));
  return res.status(200).json({ source: "Keldrin verified asset checks", sourceUrl: "https://usekeldrin.co", fetchedAt: new Date().toISOString(), results });
}
