import test from "node:test";
import assert from "node:assert/strict";
import worker from "../workers/ppc-clarity-data.js";

function createChallengeDb() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async run() {
              if (sql.startsWith("DELETE FROM auth_challenges WHERE expires_at <")) {
                const [now] = values;
                for (const [nonce, row] of rows) if (row.expires_at < now) rows.delete(nonce);
                return { success: true };
              }
              if (sql.startsWith("INSERT INTO auth_challenges")) {
                const [nonce, address, expires_at] = values;
                if (rows.has(nonce)) throw new Error("duplicate nonce");
                rows.set(nonce, { nonce, address, expires_at });
                return { success: true };
              }
              throw new Error("Unexpected D1 run query: " + sql);
            },
            async first() {
              if (!sql.includes("DELETE FROM auth_challenges") || !sql.includes("RETURNING nonce")) {
                throw new Error("Expected atomic challenge-consumption query");
              }
              const [nonce, address, now] = values;
              const row = rows.get(nonce);
              if (!row || row.address !== address || row.expires_at <= now) return null;
              rows.delete(nonce);
              return { nonce };
            },
          };
        },
      };
    },
  };
}

function serviceRequest(path, body, secret = "test-service-secret") {
  return new Request("https://data.example" + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-ppc-service": secret },
    body: JSON.stringify(body),
  });
}

const envFor = DB => ({ DB, PPC_SERVICE_SECRET: "test-service-secret" });

test("Cloud Sync challenge can be consumed only once under concurrent verification", async () => {
  const DB = createChallengeDb();
  const env = envFor(DB);
  const address = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const nonce = "single-use-nonce";
  const expiresAt = Date.now() + 60_000;

  const created = await worker.fetch(serviceRequest("/challenge", { address, nonce, expiresAt }), env);
  assert.equal(created.status, 200);
  assert.deepEqual(await created.json(), { ok: true });
  assert.equal(DB.rows.size, 1);

  const responses = await Promise.all([
    worker.fetch(serviceRequest("/challenge/consume", { address, nonce }), env),
    worker.fetch(serviceRequest("/challenge/consume", { address, nonce }), env),
  ]);
  const results = await Promise.all(responses.map(response => response.json()));

  assert.deepEqual(responses.map(response => response.status).sort(), [200, 401]);
  assert.equal(results.filter(result => result.valid === true).length, 1);
  assert.equal(results.filter(result => result.valid === false).length, 1);
  assert.equal(DB.rows.size, 0);
});

test("Cloud Sync challenge cannot be consumed by another wallet or after expiry", async () => {
  const DB = createChallengeDb();
  const env = envFor(DB);
  const address = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const otherAddress = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const nonce = "wallet-bound-nonce";

  const created = await worker.fetch(serviceRequest("/challenge", {
    address, nonce, expiresAt: Date.now() + 60_000,
  }), env);
  assert.equal(created.status, 200);

  const wrongWallet = await worker.fetch(serviceRequest("/challenge/consume", {
    address: otherAddress, nonce,
  }), env);
  assert.equal(wrongWallet.status, 401);
  assert.equal(DB.rows.size, 1);

  const consumed = await worker.fetch(serviceRequest("/challenge/consume", {
    address, nonce,
  }), env);
  assert.equal(consumed.status, 200);

  const expiredNonce = "expired-wallet-bound-nonce";
  DB.rows.set(expiredNonce, { nonce: expiredNonce, address, expires_at: Date.now() - 1 });
  const expired = await worker.fetch(serviceRequest("/challenge/consume", {
    address, nonce: expiredNonce,
  }), env);
  assert.equal(expired.status, 401);
  assert.equal(DB.rows.has(expiredNonce), true);
});
