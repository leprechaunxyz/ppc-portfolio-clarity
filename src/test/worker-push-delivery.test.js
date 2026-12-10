import test from "node:test";
import assert from "node:assert/strict";
import { deliverQueuedPushes, ensurePushQueueTable, queuePushNotifications } from "../workers/ppc-clarity-data.js";

const user = "0x2222222222222222222222222222222222222222";
const endpoint = "https://push.example.test/send/endpoint-1";
const payload = { title: "AAPLC · Standard review", body: "Issuer reference changed.", url: "https://example.test/research/AAPLC" };

function makeQueueItem(id, overrides = {}) {
  return {
    id, user_id: user, event_key: "event-" + id, endpoint,
    payload: JSON.stringify(payload), status: "queued", attempts: 0,
    next_attempt_at: new Date(Date.now() - 1000).toISOString(),
    created_at: new Date(Date.now() - 1000).toISOString(),
    sent_at: null, last_error: null, ...overrides,
  };
}

function makeEnv({ subscriptions = [], queue = [], vapidKey = null, appBaseUrl = "https://baskfolio.example" } = {}) {
  const state = { subscriptions: subscriptions.map(x => ({ ...x })), queue: queue.map(x => ({ ...x })) };
  const DB = {
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        async all() {
          if (sql.includes("SELECT endpoint FROM alert_push_subscriptions WHERE user_id=?")) {
            return { results: state.subscriptions.filter(x => x.user_id === args[0]).map(({ endpoint }) => ({ endpoint })) };
          }
          if (sql.includes("SELECT * FROM alert_push_queue WHERE status IN")) {
            return { results: state.queue.filter(x => ["queued", "retry"].includes(x.status) && x.next_attempt_at <= args[0]) };
          }
          return { results: [] };
        },
        async first() {
          if (sql.includes("SELECT endpoint,p256dh,auth FROM alert_push_subscriptions WHERE user_id=? AND endpoint=?")) {
            return state.subscriptions.find(x => x.user_id === args[0] && x.endpoint === args[1]) || null;
          }
          return null;
        },
        async run() {
          if (sql.includes("INSERT OR IGNORE INTO alert_push_queue")) {
            const [, userId, eventKey, target, body, nextAttemptAt, createdAt] = args;
            const exists = state.queue.some(x => x.user_id === userId && x.event_key === eventKey && x.endpoint === target);
            if (!exists) state.queue.push({ id: args[0], user_id: userId, event_key: eventKey, endpoint: target, payload: body, status: "queued", attempts: 0, next_attempt_at: nextAttemptAt, created_at: createdAt, sent_at: null, last_error: null });
            return { meta: { changes: exists ? 0 : 1 } };
          }
          if (sql.includes("UPDATE alert_push_queue SET status='sent'")) {
            const item = state.queue.find(x => x.id === args[1]);
            if (item) Object.assign(item, { status: "sent", sent_at: args[0], last_error: null });
          } else if (sql.includes("UPDATE alert_push_queue SET status='expired'")) {
            const item = state.queue.find(x => x.id === args[1]);
            if (item) Object.assign(item, { status: "expired", last_error: args[0] });
          } else if (sql.includes("UPDATE alert_push_queue SET status='cancelled'")) {
            const item = state.queue.find(x => x.id === args[1]);
            if (item) Object.assign(item, { status: "cancelled", last_error: args[0] });
          } else if (sql.includes("UPDATE alert_push_queue SET status=?")) {
            const item = state.queue.find(x => x.id === args[4]);
            if (item) Object.assign(item, { status: args[0], attempts: args[1], next_attempt_at: args[2], last_error: args[3] });
          } else if (sql.includes("DELETE FROM alert_push_subscriptions")) {
            state.subscriptions = state.subscriptions.filter(x => !(x.user_id === args[0] && x.endpoint === args[1]));
          }
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  return { env: { DB, ...(vapidKey ? { PPC_VAPID_PRIVATE_KEY_TEXT: vapidKey } : {}), ...(appBaseUrl ? { PPC_APP_BASE_URL: appBaseUrl } : {}) }, state };
}

async function makeVapidPrivateKey() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64url");
}

async function makeSubscription() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  return {
    user_id: user, endpoint,
    p256dh: Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url"),
    auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url"),
  };
}

test("push queue inserts once per user, event and endpoint", async () => {
  const sub = await makeSubscription();
  const mock = makeEnv({ subscriptions: [sub] });
  const createdAt = new Date().toISOString();
  await ensurePushQueueTable(mock.env);
  await queuePushNotifications(mock.env, user, "event-1", payload, createdAt);
  await queuePushNotifications(mock.env, user, "event-1", payload, createdAt);
  assert.equal(mock.state.queue.length, 1);
  assert.equal(mock.state.queue[0].status, "queued");
  assert.deepEqual(JSON.parse(mock.state.queue[0].payload), payload);
});

test("queued push is delivered and marked sent", async () => {
  const sub = await makeSubscription();
  const mock = makeEnv({ subscriptions: [sub], queue: [makeQueueItem("push-1")], vapidKey: await makeVapidPrivateKey() });
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, endpoint);
    assert.equal(options.method, "POST");
    assert.equal(options.headers["Content-Encoding"], "aes128gcm");
    assert.ok(options.signal instanceof AbortSignal, "push delivery request must have a bounded abort signal");
    assert.ok(options.headers.Authorization.startsWith("vapid t="));
    const token = options.headers.Authorization.match(/vapid t=([^,]+)/)[1];
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    assert.equal(claims.sub, "https://baskfolio.example/");
    requests++;
    return new Response("", { status: 201 });
  };
  try {
    await ensurePushQueueTable(mock.env);
    await deliverQueuedPushes(mock.env);
    assert.equal(requests, 1);
    assert.equal(mock.state.queue[0].status, "sent");
    assert.ok(mock.state.queue[0].sent_at);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("expired push endpoint is removed and queue item is marked expired", async () => {
  const sub = await makeSubscription();
  const mock = makeEnv({ subscriptions: [sub], queue: [makeQueueItem("push-expired")], vapidKey: await makeVapidPrivateKey() });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("", { status: 410 });
  try {
    await deliverQueuedPushes(mock.env);
    assert.equal(mock.state.subscriptions.length, 0);
    assert.equal(mock.state.queue[0].status, "expired");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("temporary push failure retries with bounded exponential backoff", async () => {
  const sub = await makeSubscription();
  const mock = makeEnv({ subscriptions: [sub], queue: [makeQueueItem("push-retry")], vapidKey: await makeVapidPrivateKey() });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("temporary outage", { status: 503 });
  try {
    const before = Date.now();
    await deliverQueuedPushes(mock.env);
    const item = mock.state.queue[0];
    assert.equal(item.status, "retry");
    assert.equal(item.attempts, 1);
    assert.match(item.last_error, /Push service returned HTTP 503/);
    const delay = Date.parse(item.next_attempt_at) - before;
    assert.ok(delay >= 29 * 60 * 1000 && delay <= 31 * 60 * 1000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("push delivery stops after five failed attempts", async () => {
  const sub = await makeSubscription();
  const mock = makeEnv({ subscriptions: [sub], queue: [makeQueueItem("push-final", { status: "retry", attempts: 4 })], vapidKey: await makeVapidPrivateKey() });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("provider unavailable", { status: 503 });
  try {
    await deliverQueuedPushes(mock.env);
    assert.equal(mock.state.queue[0].status, "failed");
    assert.equal(mock.state.queue[0].attempts, 5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("push queue remains pending until VAPID credentials are configured", async () => {
  const sub = await makeSubscription();
  const mock = makeEnv({ subscriptions: [sub], queue: [makeQueueItem("push-unconfigured")] });
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw new Error("fetch must not be called"); };
  try {
    await deliverQueuedPushes(mock.env);
    assert.equal(requests, 0);
    assert.equal(mock.state.queue[0].status, "queued");
    assert.equal(mock.state.queue[0].attempts, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("queued push is cancelled without sending when the user removes the subscription before delivery", async () => {
  const mock = makeEnv({ subscriptions: [], queue: [makeQueueItem("push-unsubscribed")], vapidKey: await makeVapidPrivateKey() });
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw new Error("removed subscriptions must not receive delivery requests"); };
  try {
    await deliverQueuedPushes(mock.env);
    assert.equal(requests, 0);
    assert.equal(mock.state.queue[0].status, "cancelled");
    assert.match(mock.state.queue[0].last_error, /subscription no longer exists/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("queued push remains pending when the app URL is missing even if VAPID credentials exist", async () => {
  const sub = await makeSubscription();
  const mock = makeEnv({ subscriptions: [sub], queue: [makeQueueItem("push-no-app-url")], vapidKey: await makeVapidPrivateKey(), appBaseUrl: null });
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw new Error("fetch must not be called without a VAPID subject"); };
  try {
    await deliverQueuedPushes(mock.env);
    assert.equal(requests, 0);
    assert.equal(mock.state.queue[0].status, "queued");
    assert.equal(mock.state.queue[0].attempts, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
