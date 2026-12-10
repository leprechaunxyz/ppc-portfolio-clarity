import test from "node:test";
import assert from "node:assert/strict";
import worker from "../workers/ppc-clarity-data.js";

const address = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const secret = "worker-service-secret";

function makeEnv({ counts = [], failures = [], providerConfigured = true } = {}) {
  const queries = [];
  const DB = {
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        async run() { queries.push({ sql, args }); return { meta: { changes: 0 } }; },
        async all() {
          queries.push({ sql, args });
          if (sql.includes("GROUP BY status")) return { results: counts };
          if (sql.includes("last_error") && sql.includes("ORDER BY created_at")) return { results: failures };
          return { results: [] };
        },
      };
      return statement;
    },
  };
  return { env: { PPC_SERVICE_SECRET: secret, DB, ...(providerConfigured ? { PPC_VAPID_PRIVATE_KEY_TEXT: "configured-test-key" } : {}) }, queries };
}

test("push delivery status is scoped to the authenticated wallet and includes queue failures", async () => {
  const mock = makeEnv({
    counts: [{ status: "queued", count: 2 }, { status: "sent", count: 5 }, { status: "failed", count: 1 }],
    failures: [{ status: "failed", last_error: "Provider returned HTTP 503", created_at: "2026-12-10T10:00:00.000Z" }],
  });
  const response = await worker.fetch(new Request("https://worker.example/push-delivery-status?address=" + address, {
    headers: { "x-ppc-service": secret },
  }), mock.env, {});
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload.counts, { queued: 2, retry: 0, sent: 5, failed: 1, expired: 0, cancelled: 0 });
  assert.equal(payload.providerConfigured, true);
  assert.equal(payload.recentFailures[0].error, "Provider returned HTTP 503");
  assert.ok(mock.queries.filter(item => item.sql.startsWith("SELECT")).every(item => item.args[0] === address));
});

test("push delivery status reports an unconfigured provider and rejects invalid or unauthenticated requests", async () => {
  const mock = makeEnv({ providerConfigured: false });
  const request = (url, authenticated = true) => new Request(url, {
    headers: authenticated ? { "x-ppc-service": secret } : {},
  });
  const valid = await worker.fetch(request("https://worker.example/push-delivery-status?address=" + address), mock.env, {});
  assert.equal((await valid.json()).providerConfigured, false);
  const invalid = await worker.fetch(request("https://worker.example/push-delivery-status?address=bad"), mock.env, {});
  assert.equal(invalid.status, 400);
  const unauthorized = await worker.fetch(request("https://worker.example/push-delivery-status?address=" + address, false), mock.env, {});
  assert.equal(unauthorized.status, 401);
});
