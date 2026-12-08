import assert from "node:assert/strict";
import { Wallet } from "ethers";

const base = String(process.env.PREVIEW_URL || "").replace(/\/$/, "");
if (!/^https:\/\//.test(base)) throw new Error("PREVIEW_URL must be an HTTPS origin.");

async function request(action, { method = "GET", body, cookie, origin = base } = {}) {
  const headers = {};
  if (method !== "GET") {
    headers.Origin = origin;
    headers["Content-Type"] = "application/json";
  }
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(base + "/api/reviews?action=" + encodeURIComponent(action), {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await response.text();
  let payload = {};
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error(action + " returned non-JSON HTTP " + response.status + " (" +
      (response.headers.get("content-type") || "unknown content type") + ")");
  }
  return { response, payload };
}

async function signIn(wallet) {
  const challenge = await request("challenge", {
    method: "POST",
    body: { address: wallet.address },
  });
  assert.equal(challenge.response.status, 200, "challenge must be created");
  assert.ok(challenge.payload.message && challenge.payload.nonce && challenge.payload.expiresAt);

  const verifyBody = {
    address: wallet.address,
    nonce: challenge.payload.nonce,
    signature: await wallet.signMessage(challenge.payload.message),
    issuedAt: challenge.payload.issuedAt,
    expiresAt: challenge.payload.expiresAt,
  };
  const verified = await request("verify", { method: "POST", body: verifyBody });
  assert.equal(verified.response.status, 200, "signed wallet challenge must verify");
  assert.equal(verified.payload.authenticated, true);
  assert.equal(verified.payload.address.toLowerCase(), wallet.address.toLowerCase());

  const setCookie = verified.response.headers.get("set-cookie") || "";
  const cookie = setCookie.split(";")[0];
  assert.match(cookie, /^ppc_session=.+$/, "verification must issue an HttpOnly session cookie");
  return { cookie, verifyBody };
}

async function getWatchlist(cookie) {
  const result = await request("watchlist", { cookie });
  assert.equal(result.response.status, 200, "watchlist read must be authorized");
  assert.ok(Array.isArray(result.payload.watchlist));
  return result.payload.watchlist;
}

const walletA = Wallet.createRandom();
const walletB = Wallet.createRandom();
const sessionA = await signIn(walletA);
assert.ok(sessionA.cookie);
const sessionStatus = await request("session", { cookie: sessionA.cookie });
assert.equal(sessionStatus.response.status, 200);
assert.equal(sessionStatus.payload.authenticated, true);
assert.equal(sessionStatus.payload.address.toLowerCase(), walletA.address.toLowerCase());
console.log("PASS wallet A challenge, signature verification and session cookie");

const initialA = await getWatchlist(sessionA.cookie);
assert.equal(initialA.length, 0, "new test wallet should start with an empty watchlist");

const tokenAddress = "0x0000000000000000000000000000000000000002";
const created = await request("watchlist", {
  method: "POST",
  cookie: sessionA.cookie,
  body: { tokenAddress, symbol: "PPCSMOKE", issuerName: "PPC Preview Smoke Test" },
});
assert.equal(created.response.status, 200);
assert.equal(created.payload.ok, true);
const afterCreateA = await getWatchlist(sessionA.cookie);
assert.equal(afterCreateA.length, 1);
assert.equal(afterCreateA[0].address.toLowerCase(), tokenAddress);
assert.equal(afterCreateA[0].symbol, "PPCSMOKE");
console.log("PASS wallet A watchlist write and read");

const sessionB = await signIn(walletB);
const initialB = await getWatchlist(sessionB.cookie);
assert.equal(initialB.length, 0, "wallet B must not see wallet A's watchlist");
console.log("PASS wallet B is isolated from wallet A's saved data");

const crossOrigin = await request("watchlist", {
  method: "POST",
  cookie: sessionA.cookie,
  origin: "https://untrusted-preview-origin.invalid",
  body: { tokenAddress: "0x0000000000000000000000000000000000000003", symbol: "BLOCKED", issuerName: "Must Not Persist" },
});
assert.equal(crossOrigin.response.status, 403, "cross-origin mutation must be rejected");

const replay = await request("verify", { method: "POST", body: sessionA.verifyBody });
assert.equal(replay.response.status, 401, "a consumed sign-in challenge must not be replayable");
console.log("PASS cross-origin mutation rejection and one-time challenge consumption");

const removed = await request("watchlist", {
  method: "DELETE",
  cookie: sessionA.cookie,
  body: { tokenAddress },
});
assert.equal(removed.response.status, 200);
assert.equal(removed.payload.ok, true);
assert.equal((await getWatchlist(sessionA.cookie)).length, 0);
assert.equal((await getWatchlist(sessionB.cookie)).length, 0);
console.log("PASS watchlist deletion and cross-wallet isolation after cleanup");

for (const session of [sessionA, sessionB]) {
  const logout = await request("logout", { method: "POST", cookie: session.cookie, body: {} });
  assert.equal(logout.response.status, 200, "logout must clear the server session");
  const expiredCookie = logout.response.headers.get("set-cookie") || "";
  assert.ok(expiredCookie.startsWith("ppc_session=;"), "logout must expire the HttpOnly session cookie");
}
const loggedOut = await request("session");
assert.equal(loggedOut.response.status, 200);
assert.equal(loggedOut.payload.authenticated, false);
assert.equal(loggedOut.payload.address, null);
console.log("PASS explicit logout and server-side session-cookie clearing");
