import { verifyMessage } from "ethers";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE = "ppc_session";
const COOKIE_AGE = 60 * 60 * 24 * 7;
const CHALLENGE_AGE_MS = 5 * 60 * 1000;

const ACTIONS = {
  "": { path: "/reviews", methods: ["GET", "POST"], address: true },
  watchlist: { path: "/watchlist", methods: ["GET", "POST", "DELETE"], address: true },
  alerts: { path: "/alerts", methods: ["GET", "POST", "DELETE"], address: true },
  "alert-events": { path: "/alert-events", methods: ["GET", "POST"], address: true },
  "alert-events/read": { path: "/alert-events/read", methods: ["POST"], address: true },
  "notification-preferences": { path: "/notification-preferences", methods: ["GET", "POST"], address: true },
  "monitoring-status": { path: "/monitoring-status", methods: ["GET"], address: true },
  "email-preferences": { path: "/email-preferences", methods: ["GET", "POST"], address: true },
  "email-delivery-status": { path: "/email-delivery-status", methods: ["GET"], address: true },
  "push-public-key": { path: "/push-public-key", methods: ["GET"], address: false },
  "push-subscription": { path: "/push-subscriptions", methods: ["GET", "POST", "DELETE"], address: true },
  "push-delivery-status": { path: "/push-delivery-status", methods: ["GET"], address: true },
};

function normalizeAddress(value) {
  const address = String(value || "").trim();
  return /^0x[a-fA-F0-9]{40}$/.test(address) ? address.toLowerCase() : null;
}

function parseBody(body) {
  if (body && typeof body === "object" && !Array.isArray(body)) return body;
  if (typeof body === "string") {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function isTrustedMutationOrigin(req) {
  const origin = String(req.headers?.origin || "");
  if (!origin) return false;
  try {
    const requestUrl = new URL(req.url || "/", "https://" + String(req.headers?.host || "ppc.invalid"));
    const parsed = new URL(origin);
    const localDevelopment = ["localhost", "127.0.0.1", "[::1]"].includes(requestUrl.hostname);
    const allowedScheme = parsed.protocol === "https:" || (localDevelopment && parsed.protocol === "http:");
    return parsed.host.toLowerCase() === requestUrl.host.toLowerCase() &&
      parsed.protocol === requestUrl.protocol && allowedScheme;
  } catch {
    return false;
  }
}

export function buildSignInMessage({ address, nonce, issuedAt, expiresAt }) {
  return [
    "PPC Portfolio Clarity — Cloud Sync Sign-In",
    "Sign in to sync your private PPC research with this wallet.",
    "",
    "Wallet: " + address,
    "Nonce: " + nonce,
    "Issued At: " + issuedAt,
    "Expiration Time: " + expiresAt,
    "",
    "This is a message signature only. It does not authorize a transaction, token approval, or transfer.",
  ].join("\n");
}

function sign(value, secret) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export function createSessionToken(address, secret, now = Date.now()) {
  const issuedAt = Math.floor(now / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: address.toLowerCase(),
    iat: issuedAt,
    exp: issuedAt + COOKIE_AGE,
  })).toString("base64url");
  const body = "v1." + payload;
  return body + "." + sign(body, secret);
}

function getCookie(req) {
  const raw = req.headers?.cookie || "";
  const entry = raw.split(";").map(value => value.trim()).find(value => value.startsWith(COOKIE + "="));
  if (!entry) return "";
  try { return decodeURIComponent(entry.slice(COOKIE.length + 1)); }
  catch { return ""; }
}

export function readSession(req, secret, now = Date.now()) {
  if (!secret) return null;
  const parts = getCookie(req).split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const expected = Buffer.from(sign(parts[0] + "." + parts[1], secret));
  const supplied = Buffer.from(parts[2]);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const address = normalizeAddress(payload.sub);
    const nowSeconds = Math.floor(now / 1000);
    if (!address || !Number.isInteger(payload.iat) || !Number.isInteger(payload.exp)) return null;
    if (payload.iat > nowSeconds + 30 || payload.exp <= nowSeconds || payload.exp - payload.iat > COOKIE_AGE) return null;
    return { address, issuedAt: payload.iat, expiresAt: payload.exp };
  } catch {
    return null;
  }
}

function send(res, status, data, headers = {}) {
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "private, no-store, max-age=0");
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  if (typeof res.status === "function") {
    const response = res.status(status);
    if (status === 204) return response.end();
    if (typeof response.json === "function") return response.json(data);
  }
  res.statusCode = status;
  return res.end(status === 204 ? "" : JSON.stringify(data));
}

function getWorkerConfig(env) {
  const base = String(env.PPC_DATA_WORKER_URL_PRODUCTION || env.PPC_DATA_WORKER_URL || "").replace(/\/$/, "");
  const serviceSecret = String(env.PPC_DATA_WORKER_SECRET_PRODUCTION || env.PPC_DATA_WORKER_SECRET || "");
  const authSecret = String(env.PPC_AUTH_SECRET_PRODUCTION || env.PPC_AUTH_SECRET || "");
  if (!base || !serviceSecret || !authSecret) return null;
  let parsed;
  try { parsed = new URL(base); } catch { return null; }
  if (parsed.protocol !== "https:") return null;
  return { base, serviceSecret, authSecret };
}

async function callWorker(fetchImpl, config, path, method, data, addressInQuery = false) {
  const url = new URL(config.base + path);
  if (addressInQuery && data?.address) url.searchParams.set("address", data.address);
  const options = {
    method,
    headers: {
      accept: "application/json",
      "x-ppc-service": config.serviceSecret,
    },
  };
  if (method !== "GET" && method !== "HEAD") {
    options.headers["content-type"] = "application/json";
    options.body = JSON.stringify(data || {});
  }
  const response = await fetchImpl(url.toString(), options);
  const rawPayload = await response.text();
  let payload;
  try {
    payload = rawPayload ? JSON.parse(rawPayload) : null;
  } catch {
    payload = null;
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    const contentType = response.headers.get("content-type") || "unknown content type";
    payload = { error: "Cloud Sync storage returned an invalid response (HTTP " + response.status + ", " + contentType + ")." };
  }
  return { status: response.status, payload };
}

async function safeCallWorker(fetchImpl, config, path, method, data, addressInQuery = false) {
  try {
    return await callWorker(fetchImpl, config, path, method, data, addressInQuery);
  } catch {
    return { status: 502, payload: { error: "Cloud Sync storage is temporarily unavailable." } };
  }
}

export function createCloudSyncApiHandler({
  fetchImpl = (...args) => fetch(...args),
  env = process.env,
  clock = () => Date.now(),
} = {}) {
  return async function reviewsHandler(req, res) {
    const method = String(req.method || "GET").toUpperCase();
    const url = new URL(req.url || "/api/reviews", "https://ppc.invalid");
    const action = url.searchParams.get("action") || "";

    if (method === "OPTIONS") {
      res.setHeader("allow", "GET, POST, DELETE, OPTIONS");
      return send(res, 204, null);
    }
    if (!["GET", "POST", "DELETE"].includes(method)) {
      res.setHeader("allow", "GET, POST, DELETE, OPTIONS");
      return send(res, 405, { error: "Method not allowed" });
    }
    if (method !== "GET" && !isTrustedMutationOrigin(req)) {
      return send(res, 403, { error: "Cloud Sync rejected a cross-origin or unverified mutation request." });
    }

    if (action === "logout") {
      if (method !== "POST") return send(res, 405, { error: "Method not allowed" });
      const requestUrl = new URL(req.url || "/api/reviews", "https://" + String(req.headers?.host || "ppc.invalid"));
      const secure = requestUrl.protocol === "https:" ? "; Secure" : "";
      const expiredCookie = COOKIE + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT" + secure;
      return send(res, 200, { authenticated: false, address: null }, { "set-cookie": expiredCookie });
    }

    const config = getWorkerConfig(env);
    if (!config) return send(res, 503, { error: "Cloud Sync service is not configured." });

    if (action === "session") {
      if (method !== "GET") return send(res, 405, { error: "Method not allowed" });
      const session = readSession(req, config.authSecret, clock());
      return send(res, 200, session
        ? { authenticated: true, address: session.address }
        : { authenticated: false, address: null });
    }

    if (action === "challenge") {
      if (method !== "POST") return send(res, 405, { error: "Method not allowed" });
      const address = normalizeAddress(parseBody(req.body).address);
      if (!address) return send(res, 400, { error: "A valid wallet address is required." });
      const now = clock();
      const nonce = randomBytes(24).toString("hex");
      const issuedAt = new Date(now).toISOString();
      const expiresAt = new Date(now + CHALLENGE_AGE_MS).toISOString();
      const challenge = await safeCallWorker(fetchImpl, config, "/challenge", "POST", {
        address, nonce, expiresAt: Date.parse(expiresAt),
      });
      if (challenge.status < 200 || challenge.status >= 300 || !challenge.payload?.ok) {
        return send(res, challenge.status >= 400 ? challenge.status : 502, {
          error: challenge.payload?.error || "Could not create a Cloud Sync sign-in challenge.",
        });
      }
      return send(res, 200, {
        message: buildSignInMessage({ address, nonce, issuedAt, expiresAt }),
        nonce, issuedAt, expiresAt,
      });
    }

    if (action === "verify") {
      if (method !== "POST") return send(res, 405, { error: "Method not allowed" });
      const body = parseBody(req.body);
      const address = normalizeAddress(body.address);
      const nonce = String(body.nonce || "");
      const signature = String(body.signature || "");
      const issuedAt = String(body.issuedAt || "");
      const expiresAt = String(body.expiresAt || "");
      const issuedMs = Date.parse(issuedAt);
      const expiresMs = Date.parse(expiresAt);
      const now = clock();
      if (!address || !/^[a-f0-9]{48}$/i.test(nonce) || !signature || !Number.isFinite(issuedMs) ||
          !Number.isFinite(expiresMs) || issuedMs > now + 30_000 || expiresMs <= now ||
          expiresMs <= issuedMs || expiresMs - issuedMs > CHALLENGE_AGE_MS + 5_000) {
        return send(res, 400, { error: "The sign-in challenge is invalid or expired. Please retry." });
      }
      const message = buildSignInMessage({ address, nonce, issuedAt, expiresAt });
      let recovered;
      try { recovered = normalizeAddress(verifyMessage(message, signature)); }
      catch { recovered = null; }
      if (recovered !== address) return send(res, 401, { error: "Wallet signature could not be verified." });

      const consumed = await safeCallWorker(fetchImpl, config, "/challenge/consume", "POST", { address, nonce });
      if (consumed.status < 200 || consumed.status >= 300 || consumed.payload?.valid !== true) {
        return send(res, 401, { error: "This sign-in challenge has expired or was already used. Please retry." });
      }

      const token = createSessionToken(address, config.authSecret, now);
      const cookie = COOKIE + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + COOKIE_AGE;
      return send(res, 200, { authenticated: true, address }, { "set-cookie": cookie });
    }

    const route = ACTIONS[action];
    if (!route) return send(res, 404, { error: "Cloud Sync action not found." });
    if (!route.methods.includes(method)) {
      res.setHeader("allow", route.methods.join(", ") + ", OPTIONS");
      return send(res, 405, { error: "Method not allowed" });
    }

    const session = readSession(req, config.authSecret, clock());
    if (!session) return send(res, 401, { error: "Sign in to access your saved PPC data." });

    let data = { address: session.address };
    if (method !== "GET") {
      const body = parseBody(req.body);
      data = { ...body, address: session.address };
      if (action === "" && data.walletAddress !== undefined) {
        const investigatedWallet = normalizeAddress(data.walletAddress);
        if (!investigatedWallet) return send(res, 400, { error: "A valid investigated wallet address is required." });
        data.walletAddress = investigatedWallet;
      }
    }
    const result = await safeCallWorker(fetchImpl, config, route.path, method, data, method === "GET" && route.address);
    return send(res, result.status, result.payload);
  };
}
