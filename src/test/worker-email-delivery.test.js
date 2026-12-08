import test from "node:test";
import assert from "node:assert/strict";
import worker from "../workers/ppc-clarity-data.js";

const user = "0x2222222222222222222222222222222222222222";

function makeQueueEnv(items, cadence = "immediate", credentials = true, preference = {}) {
  const queue = items.map(item => ({ ...item }));
  const sentDigests = [];
  const preferenceUpdates = [];
  const DB = {
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        async all() {
          if (sql.includes("FROM alert_subscriptions s LEFT JOIN alert_preferences")) return { results: [] };
          if (sql.includes("FROM alert_email_queue WHERE status IN")) return { results: queue.filter(item => ["queued", "retry"].includes(item.status)) };
          return { results: [] };
        },
        async first() {
          if (sql.includes("SELECT email,enabled,cadence FROM alert_email_preferences")) return { cadence, email: preference.email ?? "investor@example.com", enabled: preference.enabled ?? true };
          return null;
        },
        async run() {
          if (sql.includes("UPDATE alert_email_queue SET status='cancelled'")) {
            const item = queue.find(row => row.id === args[1]);
            if (item) Object.assign(item, { status: "cancelled", last_error: args[0] });
          } else if (sql.includes("UPDATE alert_email_queue SET status='sent'")) {
            const item = queue.find(row => row.id === args[1]);
            if (item) Object.assign(item, { status: "sent", sent_at: args[0], last_error: null });
          } else if (sql.includes("UPDATE alert_email_queue SET status=?")) {
            const item = queue.find(row => row.id === args[4]);
            if (item) Object.assign(item, { status: args[0], attempts: args[1], next_attempt_at: args[2], last_error: args[3] });
          } else if (sql.includes("UPDATE alert_email_preferences SET last_digest_at")) {
            preferenceUpdates.push({ sentAt: args[0], userId: args[1] });
          }
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  return {
    env: { DB, ...(credentials ? { RESEND_API_KEY: "test-resend-key", PPC_EMAIL_FROM: "alerts@example.com" } : {}) },
    queue, sentDigests, preferenceUpdates,
  };
}

function queuedEmail(id, overrides = {}) {
  return {
    id, user_id: user, event_key: "event-" + id, to_email: "investor@example.com",
    subject: "AAPLC · Standard review", body: "Review the issuer update.",
    status: "queued", attempts: 0,
    next_attempt_at: "2026-12-08T13:00:00.000Z",
    created_at: "2026-12-08T13:00:00.000Z",
    ...overrides,
  };
}

function fiveMinuteSchedule() {
  return { scheduledTime: Date.UTC(2026, 11, 8, 14, 5, 0) };
}

test("the five-minute scheduled run delivers due email without waiting for the hourly company scan", async () => {
  const mock = makeQueueEnv([queuedEmail("mail-1")]);
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(options.headers.Authorization, "Bearer test-resend-key");
    assert.ok(options.signal instanceof AbortSignal, "email delivery request must have a bounded abort signal");
    requests++;
    return new Response(JSON.stringify({ id: "resend-1" }), { status: 200 });
  };
  try {
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    assert.equal(requests, 1);
    assert.equal(mock.queue[0].status, "sent");
    assert.ok(mock.queue[0].sent_at);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("daily email cadence batches due items for one wallet into one digest", async () => {
  const mock = makeQueueEnv([
    queuedEmail("mail-1", { subject: "AAPLC · Standard review", body: "Issuer NAV changed." }),
    queuedEmail("mail-2", { subject: "SNDKC · Elevated review focus", body: "Transfer controls changed." }),
  ], "daily");
  const originalFetch = globalThis.fetch;
  const payloads = [];
  globalThis.fetch = async (_url, options) => {
    payloads.push(JSON.parse(options.body));
    return new Response(JSON.stringify({ id: "resend-digest" }), { status: 200 });
  };
  try {
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    assert.equal(payloads.length, 1);
    assert.equal(payloads[0].subject, "PPC daily company-development digest");
    assert.match(payloads[0].text, /Issuer NAV changed/);
    assert.match(payloads[0].text, /Transfer controls changed/);
    assert.ok(mock.queue.every(item => item.status === "sent"));
    assert.equal(mock.preferenceUpdates.length, 1);
    assert.equal(mock.preferenceUpdates[0].userId, user);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a failed email is retried with bounded exponential backoff", async () => {
  const mock = makeQueueEnv([queuedEmail("mail-retry")]);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("temporary provider outage", { status: 503 });
  try {
    const before = Date.now();
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    const item = mock.queue[0];
    assert.equal(item.status, "retry");
    assert.equal(item.attempts, 1);
    assert.match(item.last_error, /Resend HTTP 503/);
    const delay = Date.parse(item.next_attempt_at) - before;
    assert.ok(delay >= 29 * 60 * 1000 && delay <= 31 * 60 * 1000, "first retry should be scheduled after approximately 30 minutes");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("email delivery stops after five failed attempts", async () => {
  const mock = makeQueueEnv([queuedEmail("mail-final", { attempts: 4, status: "retry" })]);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("provider unavailable", { status: 503 });
  try {
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    assert.equal(mock.queue[0].status, "failed");
    assert.equal(mock.queue[0].attempts, 5);
    assert.match(mock.queue[0].last_error, /Resend HTTP 503/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("queued email remains untouched when the Resend provider is not configured", async () => {
  const mock = makeQueueEnv([queuedEmail("mail-unconfigured")], "immediate", false);
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw new Error("fetch must not be called"); };
  try {
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    assert.equal(requests, 0);
    assert.equal(mock.queue[0].status, "queued");
    assert.equal(mock.queue[0].attempts, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("queued email is cancelled when the user opts out before delivery", async () => {
  const mock = makeQueueEnv([queuedEmail("mail-opt-out")], "immediate", true, { enabled: false });
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; return new Response("", { status: 200 }); };
  try {
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    assert.equal(requests, 0);
    assert.equal(mock.queue[0].status, "cancelled");
    assert.match(mock.queue[0].last_error, /disabled/);
  } finally { globalThis.fetch = originalFetch; }
});

test("queued email is cancelled when the saved destination changes before delivery", async () => {
  const mock = makeQueueEnv([queuedEmail("mail-address-change")], "immediate", true, { email: "new@example.com" });
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; return new Response("", { status: 200 }); };
  try {
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    assert.equal(requests, 0);
    assert.equal(mock.queue[0].status, "cancelled");
    assert.match(mock.queue[0].last_error, /destination changed/);
  } finally { globalThis.fetch = originalFetch; }
});

test("an ambiguous email send retries with the same Resend idempotency key and identical payload", async () => {
  const mock = makeQueueEnv([queuedEmail("mail-idempotent")]);
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    requests.push({
      key: options.headers["Idempotency-Key"],
      body: options.body,
    });
    if (requests.length === 1) throw new Error("connection closed after upstream acceptance");
    return new Response(JSON.stringify({ id: "resend-idempotent" }), { status: 200 });
  };
  try {
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    assert.equal(mock.queue[0].status, "retry");
    mock.queue[0].next_attempt_at = new Date(Date.now() - 1000).toISOString();
    await worker.scheduled(fiveMinuteSchedule(), mock.env, {});
    assert.equal(requests.length, 2);
    assert.ok(requests[0].key);
    assert.ok(requests[0].key.length <= 256);
    assert.equal(requests[1].key, requests[0].key);
    assert.equal(requests[1].body, requests[0].body);
    assert.equal(mock.queue[0].status, "sent");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
