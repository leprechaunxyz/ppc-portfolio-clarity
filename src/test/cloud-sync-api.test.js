import test from "node:test";
import assert from "node:assert/strict";
import { Wallet } from "ethers";
import {
  buildSignInMessage,
  createCloudSyncApiHandler,
  createSessionToken,
  readSession,
} from "../lib/cloud-sync-api.js";
import { invokeLegacyApi } from "../app/api/_legacy-adapter.js";

const ENV = {
  PPC_DATA_WORKER_URL: "https://ppc-clarity-data.example.workers.dev",
  PPC_DATA_WORKER_SECRET: "worker-service-secret",
  PPC_AUTH_SECRET: "session-signing-secret",
};
const jsonResponse = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status, headers: { "content-type": "application/json" },
});
function mockResponse() {
  return {
    headers: {}, statusCode: 200, body: undefined,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(value) { this.body = value; },
  };
}
function request(method, url, body, cookie, origin = "https://ppc.example") {
  const headers = { host: "ppc.example" };
  if (origin) headers.origin = origin;
  if (cookie) headers.cookie = cookie;
  return { method, url, body, headers };
}
const parse = response => JSON.parse(String(response.body));

test("challenge creates a short-lived nonce in the Cloudflare Worker and returns a signable message", async () => {
  const wallet = Wallet.createRandom();
  let captured;
  const handler = createCloudSyncApiHandler({
    env: ENV, clock: () => Date.parse("2026-12-06T16:00:00.000Z"),
    fetchImpl: async (url, options) => {
      captured = { url: String(url), options };
      return jsonResponse({ ok: true });
    },
  });
  const res = mockResponse();
  await handler(request("POST", "/api/reviews?action=challenge", { address: wallet.address }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(captured.url, ENV.PPC_DATA_WORKER_URL + "/challenge");
  assert.equal(captured.options.headers["x-ppc-service"], ENV.PPC_DATA_WORKER_SECRET);
  const payload = JSON.parse(captured.options.body);
  assert.equal(payload.address, wallet.address.toLowerCase());
  assert.equal(typeof payload.expiresAt, "number");
  const challenge = parse(res);
  assert.equal(challenge.nonce.length, 48);
  assert.match(challenge.message, /PPC Portfolio Clarity/);
  assert.match(challenge.message, new RegExp(wallet.address.toLowerCase()));
  assert.equal(Date.parse(challenge.expiresAt) - Date.parse(challenge.issuedAt), 5 * 60 * 1000);
});

test("valid wallet signature consumes the nonce and creates a secure HttpOnly session cookie", async () => {
  const wallet = Wallet.createRandom();
  const calls = [];
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return jsonResponse(String(url).endsWith("/challenge/consume") ? { valid: true } : { ok: true });
    },
  });
  const challengeResponse = mockResponse();
  await handler(request("POST", "/api/reviews?action=challenge", { address: wallet.address }), challengeResponse);
  const challenge = parse(challengeResponse);
  const signature = await wallet.signMessage(challenge.message);
  const verifyResponse = mockResponse();
  await handler(request("POST", "/api/reviews?action=verify", {
    address: wallet.address, nonce: challenge.nonce, signature,
    issuedAt: challenge.issuedAt, expiresAt: challenge.expiresAt,
  }), verifyResponse);
  assert.equal(verifyResponse.statusCode, 200);
  assert.deepEqual(parse(verifyResponse), { authenticated: true, address: wallet.address.toLowerCase() });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, ENV.PPC_DATA_WORKER_URL + "/challenge/consume");
  assert.deepEqual(JSON.parse(calls[1].options.body), { address: wallet.address.toLowerCase(), nonce: challenge.nonce });
  const cookie = verifyResponse.headers["set-cookie"];
  assert.match(cookie, /^ppc_session=v1\./);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  const cookiePair = cookie.split(";")[0];
  const sessionResponse = mockResponse();
  await handler(request("GET", "/api/reviews?action=session", undefined, cookiePair), sessionResponse);
  assert.deepEqual(parse(sessionResponse), { authenticated: true, address: wallet.address.toLowerCase() });
});

test("a signature from a different wallet is rejected without consuming the challenge", async () => {
  const owner = Wallet.createRandom();
  const attacker = Wallet.createRandom();
  let consumeCalls = 0;
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async url => {
      if (String(url).endsWith("/challenge/consume")) consumeCalls++;
      return jsonResponse(String(url).endsWith("/challenge/consume") ? { valid: true } : { ok: true });
    },
  });
  const challengeResponse = mockResponse();
  await handler(request("POST", "/api/reviews?action=challenge", { address: owner.address }), challengeResponse);
  const challenge = parse(challengeResponse);
  const signature = await attacker.signMessage(challenge.message);
  const res = mockResponse();
  await handler(request("POST", "/api/reviews?action=verify", {
    address: owner.address, nonce: challenge.nonce, signature,
    issuedAt: challenge.issuedAt, expiresAt: challenge.expiresAt,
  }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(consumeCalls, 0);
});

test("authenticated Worker requests are scoped to the signed-in wallet, not client-supplied addresses", async () => {
  const owner = Wallet.createRandom();
  const other = Wallet.createRandom();
  const token = createSessionToken(owner.address, ENV.PPC_AUTH_SECRET);
  const cookie = "ppc_session=" + token;
  let captured;
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async (url, options) => {
      captured = { url: String(url), options };
      return jsonResponse({ ok: true });
    },
  });
  const res = mockResponse();
  await handler(request("POST", "/api/reviews?action=watchlist", {
    address: other.address, tokenAddress: "0x1111111111111111111111111111111111111111",
    symbol: "TEST", issuerName: "Test Inc.",
  }, cookie), res);
  assert.equal(res.statusCode, 200);
  assert.equal(captured.url, ENV.PPC_DATA_WORKER_URL + "/watchlist");
  assert.equal(captured.options.headers["x-ppc-service"], ENV.PPC_DATA_WORKER_SECRET);
  assert.deepEqual(JSON.parse(captured.options.body), {
    address: owner.address.toLowerCase(),
    tokenAddress: "0x1111111111111111111111111111111111111111",
    symbol: "TEST", issuerName: "Test Inc.",
  });
});

test("GET Worker requests override any address query with the signed-in wallet", async () => {
  const owner = Wallet.createRandom();
  const other = Wallet.createRandom();
  const cookie = "ppc_session=" + createSessionToken(owner.address, ENV.PPC_AUTH_SECRET);
  let capturedUrl;
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async url => {
      capturedUrl = new URL(String(url));
      return jsonResponse({ watchlist: [] });
    },
  });
  const res = mockResponse();
  await handler(request("GET", "/api/reviews?action=watchlist&address=" + other.address, undefined, cookie), res);
  assert.equal(res.statusCode, 200);
  assert.equal(capturedUrl.pathname, "/watchlist");
  assert.equal(capturedUrl.searchParams.get("address"), owner.address.toLowerCase());
});

test("private Cloud Sync actions reject requests without a valid signed session", async () => {
  let workerCalls = 0;
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async () => { workerCalls++; return jsonResponse({}); },
  });
  const res = mockResponse();
  await handler(request("GET", "/api/reviews?action=watchlist"), res);
  assert.equal(res.statusCode, 401);
  assert.equal(workerCalls, 0);
});

test("Cloud Sync rejects cross-origin and origin-less mutation requests before contacting storage", async () => {
  let workerCalls = 0;
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async () => { workerCalls++; return jsonResponse({ ok: true }); },
  });
  const cookie = "ppc_session=" + createSessionToken(Wallet.createRandom().address, ENV.PPC_AUTH_SECRET);
  for (const origin of ["https://attacker.example", "http://ppc.example", null]) {
    const res = mockResponse();
    await handler(request("POST", "/api/reviews?action=watchlist", { tokenAddress: "0x1111111111111111111111111111111111111111" }, cookie, origin), res);
    assert.equal(res.statusCode, 403);
  }
  assert.equal(workerCalls, 0);
});

test("tampered and expired session cookies are rejected", () => {
  const wallet = Wallet.createRandom();
  const now = Date.parse("2026-12-06T16:00:00.000Z");
  const token = createSessionToken(wallet.address, ENV.PPC_AUTH_SECRET, now - 8 * 24 * 60 * 60 * 1000);
  assert.equal(readSession({ headers: { cookie: "ppc_session=" + token } }, ENV.PPC_AUTH_SECRET, now), null);
  const valid = createSessionToken(wallet.address, ENV.PPC_AUTH_SECRET, now);
  const tampered = valid.slice(0, -1) + (valid.endsWith("a") ? "b" : "a");
  assert.equal(readSession({ headers: { cookie: "ppc_session=" + tampered } }, ENV.PPC_AUTH_SECRET, now), null);
});

test("missing Worker or signing secrets fail closed without exposing private data", async () => {
  const handler = createCloudSyncApiHandler({ env: { PPC_DATA_WORKER_URL: ENV.PPC_DATA_WORKER_URL } });
  const res = mockResponse();
  await handler(request("GET", "/api/reviews?action=session"), res);
  assert.equal(res.statusCode, 503);
  assert.match(parse(res).error, /not configured/i);
});

test("every Cloud Sync client action maps to its matching Cloudflare Worker endpoint", async () => {
  const wallet = Wallet.createRandom();
  const other = Wallet.createRandom();
  const cookie = "ppc_session=" + createSessionToken(wallet.address, ENV.PPC_AUTH_SECRET);
  const cases = [
    ["", "GET", "/reviews"],
    ["", "POST", "/reviews"],
    ["watchlist", "GET", "/watchlist"],
    ["watchlist", "POST", "/watchlist"],
    ["watchlist", "DELETE", "/watchlist"],
    ["alerts", "GET", "/alerts"],
    ["alerts", "POST", "/alerts"],
    ["alerts", "DELETE", "/alerts"],
    ["alert-events", "GET", "/alert-events"],
    ["alert-events", "POST", "/alert-events"],
    ["alert-events/read", "POST", "/alert-events/read"],
    ["notification-preferences", "GET", "/notification-preferences"],
    ["notification-preferences", "POST", "/notification-preferences"],
    ["monitoring-status", "GET", "/monitoring-status"],
    ["email-preferences", "GET", "/email-preferences"],
    ["email-preferences", "POST", "/email-preferences"],
    ["email-delivery-status", "GET", "/email-delivery-status"],
    ["push-public-key", "GET", "/push-public-key"],
    ["push-subscription", "GET", "/push-subscriptions"],
    ["push-subscription", "POST", "/push-subscriptions"],
    ["push-subscription", "DELETE", "/push-subscriptions"],
  ];
  for (const [action, method, expectedPath] of cases) {
    let captured;
    const handler = createCloudSyncApiHandler({
      env: { ...ENV, PPC_DATA_WORKER_URL: "https://worker.example/v1/" },
      fetchImpl: async (url, options) => {
        captured = { url: new URL(String(url)), options };
        return jsonResponse({ ok: true });
      },
    });
    const query = action ? "?action=" + encodeURIComponent(action) : "";
    const body = method === "GET" ? undefined : { address: other.address, probe: action || "reviews" };
    const res = mockResponse();
    await handler(request(method, "/api/reviews" + query, body, cookie), res);
    assert.equal(res.statusCode, 200, action + " " + method);
    assert.equal(captured.url.pathname, "/v1" + expectedPath, action + " " + method);
    assert.equal(captured.options.headers["x-ppc-service"], ENV.PPC_DATA_WORKER_SECRET);
    if (method === "GET") {
      if (action === "push-public-key") assert.equal(captured.url.searchParams.has("address"), false);
      else assert.equal(captured.url.searchParams.get("address"), wallet.address.toLowerCase());
    } else {
      const forwarded = JSON.parse(captured.options.body);
      assert.equal(forwarded.address, wallet.address.toLowerCase());
      assert.equal(forwarded.probe, action || "reviews");
    }
  }
});

test("private evidence reviews are saved under the authenticated account and retain the investigated wallet", async () => {
  const owner = Wallet.createRandom();
  const investigatedWallet = Wallet.createRandom();
  const cookie = "ppc_session=" + createSessionToken(owner.address, ENV.PPC_AUTH_SECRET);
  let forwarded;
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async (url, options) => {
      assert.equal(new URL(String(url)).pathname, "/reviews");
      forwarded = JSON.parse(options.body);
      return jsonResponse({ ok: true, reviewedAt: "2026-12-06T16:00:00.000Z" });
    },
  });
  const res = mockResponse();
  await handler(request("POST", "/api/reviews", {
    address: investigatedWallet.address,
    walletAddress: investigatedWallet.address,
    symbol: "RKT",
    issuerName: "Rocket Companies",
    reviewKey: "source-sec-filing-123",
    sourceUrl: "https://www.sec.gov/Archives/edgar/data/example",
    sourceTitle: "Annual report",
    claimText: "Revenue disclosure",
    status: "challenged",
    rationale: "The filing does not support the cited claim.",
  }, cookie), res);
  assert.equal(res.statusCode, 200);
  assert.equal(forwarded.address, owner.address.toLowerCase());
  assert.equal(forwarded.walletAddress, investigatedWallet.address.toLowerCase());
  assert.equal(forwarded.symbol, "RKT");
  assert.equal(forwarded.reviewKey, "source-sec-filing-123");
  assert.equal(forwarded.status, "challenged");
});


test("legacy route adapter preserves JSON bodies written through res.end", async () => {
  const handler = createCloudSyncApiHandler({ env: ENV });
  const response = await invokeLegacyApi(
    handler,
    new Request("https://ppc.example/api/reviews?action=session")
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: false, address: null });
  assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.ok((response.headers.get("content-type") || "").includes("application/json"));
});

test("legacy route adapter preserves empty 204 responses written through res.end", async () => {
  const handler = createCloudSyncApiHandler({ env: ENV });
  const response = await invokeLegacyApi(
    handler,
    new Request("https://ppc.example/api/reviews?action=session", { method: "OPTIONS" })
  );
  assert.equal(response.status, 204);
  assert.equal(await response.text(), "");
});


test("Cloud Sync reports status and content type when the data Worker returns non-JSON", async () => {
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async () => new Response("<html>not found</html>", {
      status: 404,
      headers: { "content-type": "text/html; charset=UTF-8" },
    }),
  });
  const res = mockResponse();
  await handler(request("POST", "/api/reviews?action=challenge", {
    address: Wallet.createRandom().address,
  }), res);
  assert.equal(res.statusCode, 404);
  assert.ok(parse(res).error.includes("HTTP 404, text/html; charset=UTF-8"));
});


test("logout clears the HttpOnly session cookie even if service configuration is unavailable", async () => {
  const handler = createCloudSyncApiHandler({ env: {} });
  const res = mockResponse();
  await handler(request("POST", "/api/reviews?action=logout", {}), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(parse(res), { authenticated: false, address: null });
  const cookie = res.headers["set-cookie"] || "";
  assert.ok(cookie.startsWith("ppc_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"));
  assert.ok(cookie.includes("Expires=Thu, 01 Jan 1970 00:00:00 GMT"));
  assert.ok(cookie.includes("Secure"));
});

test("logout rejects cross-origin requests and only accepts POST", async () => {
  const handler = createCloudSyncApiHandler({ env: ENV });
  const crossOrigin = mockResponse();
  await handler(request("POST", "/api/reviews?action=logout", {}, undefined, "https://untrusted.example"), crossOrigin);
  assert.equal(crossOrigin.statusCode, 403);
  assert.equal(crossOrigin.headers["set-cookie"], undefined);

  const wrongMethod = mockResponse();
  await handler(request("GET", "/api/reviews?action=logout"), wrongMethod);
  assert.equal(wrongMethod.statusCode, 405);
  assert.equal(wrongMethod.headers["set-cookie"], undefined);
});


test("asset alert subscriptions forward exact contract identity and remain wallet scoped", async () => {
  const owner = Wallet.createRandom();
  const other = Wallet.createRandom();
  const tokenAddress = "0x1111111111111111111111111111111111111111";
  const cookie = "ppc_session=" + createSessionToken(owner.address, ENV.PPC_AUTH_SECRET);
  const calls = [];
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return jsonResponse({ ok: true, symbol: "AAPL", enabled: options.method === "POST", minPriority: "all", tokenAddress });
    },
  });

  const enable = mockResponse();
  await handler(request("POST", "/api/reviews?action=alerts", {
    address: other.address, symbol: "AAPL", tokenAddress, enabled: true, minPriority: "all",
  }, cookie), enable);
  assert.equal(enable.statusCode, 200);
  assert.equal(calls[0].url, ENV.PPC_DATA_WORKER_URL + "/alerts");
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    address: owner.address.toLowerCase(), symbol: "AAPL", tokenAddress, enabled: true, minPriority: "all",
  });

  const disable = mockResponse();
  await handler(request("DELETE", "/api/reviews?action=alerts", {
    address: other.address, symbol: "AAPL", tokenAddress,
  }, cookie), disable);
  assert.equal(disable.statusCode, 200);
  assert.equal(calls[1].options.method, "DELETE");
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    address: owner.address.toLowerCase(), symbol: "AAPL", tokenAddress,
  });
});

test("push delivery status uses the authenticated wallet and read-only Worker route", async () => {
  const wallet = Wallet.createRandom();
  const cookie = "ppc_session=" + encodeURIComponent(createSessionToken(wallet.address, ENV.PPC_AUTH_SECRET));
  let captured;
  const handler = createCloudSyncApiHandler({
    env: ENV,
    fetchImpl: async (url, options) => {
      captured = { url: String(url), options };
      return jsonResponse({ counts: { queued: 1, retry: 0, sent: 2, failed: 0 }, providerConfigured: true });
    },
  });
  const res = mockResponse();
  await handler(request("GET", "/api/reviews?action=push-delivery-status", undefined, cookie), res);
  assert.equal(res.statusCode, 200);
  assert.equal(captured.url, ENV.PPC_DATA_WORKER_URL + "/push-delivery-status?address=" + wallet.address.toLowerCase());
  assert.equal(captured.options.method, "GET");
  assert.equal(captured.options.headers["x-ppc-service"], ENV.PPC_DATA_WORKER_SECRET);
  assert.deepEqual(parse(res).counts, { queued: 1, retry: 0, sent: 2, failed: 0 });
});
