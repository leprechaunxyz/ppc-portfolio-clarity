import { verifyMessage } from "ethers";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE = "ppc_session";
const COOKIE_AGE = 60 * 60 * 24 * 7;
const workerUrl = () => String(process.env.PPC_DATA_WORKER_URL || "").replace(/\/$/, "");
const secret = () => process.env.PPC_DATA_WORKER_SECRET || "";
const authSecret = () => process.env.PPC_AUTH_SECRET || "";

function send(res, status, data, extra = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [key, value] of Object.entries(extra)) res.setHeader(key, value);
  res.end(JSON.stringify(data));
}
function cookieValue(req) {
  const raw = req.headers.cookie || "";
  const match = raw.split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE + "="));
  return match ? decodeURIComponent(match.slice(COOKIE.length + 1)) : "";
}
function sign(value) {
  return createHmac("sha256", authSecret()).update(value).digest("base64url");
}
function issueSession(address) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ sub: address.toLowerCase(), iat: now, exp: now + COOKIE_AGE })).toString("base64url");
  const body = "v1." + payload;
  return body + "." + sign(body);
}
function readSession(req) {
  if (!authSecret()) return null;
  const token = cookieValue(req);
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return nul��󞀀