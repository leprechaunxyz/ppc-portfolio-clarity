import { evaluateRwaEligibility, getRwaCountryFromRequest } from "../lib/rwa-eligibility.js";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const asset = String(req.query?.asset || "").trim();
  if (!ADDRESS.test(asset)) return res.status(400).json({ allowed: false, error: "A valid Base token address is required." });

  const result = evaluateRwaEligibility({
    countryHeader: getRwaCountryFromRequest(req.headers),
    assetAddress: asset,
    env: process.env,
  });

  return res.status(200).json({
    allowed: result.allowed,
    code: result.code,
    message: result.allowed ? "RWA routing is available for this asset in your detected jurisdiction." : result.reason,
  });
}
