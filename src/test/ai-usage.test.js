import test from "node:test";
import assert from "node:assert/strict";
import worker from "../workers/ppc-clarity-data.js";

const SECRET = "worker-service-secret";
const CLIENT_KEY = "a".repeat(64);

function createDatabase() {
  const rows = new Map();
  return {
    prepare(sql) {
      return {
        bind(...values) {
          if (sql.startsWith("CREATE TABLE IF NOT EXISTS ai_usage_limits")) {
            return { run: async () => ({ success: true }) };
          }
          if (sql.startsWith("INSERT INTO ai_usage_limits")) {
            return {
              run: async () => {
                const [key, hourWindow, dayWindow, updatedAt] = values;
                const previous = rows.get(key);
                rows.set(key, {
                  hour_window: hourWindow,
                  hour_count: previous?.hour_window === hourWindow ? previous.hour_count + 1 : 1,
                  day_window: dayWindow,
                  day_count: previous?.day_window === dayWindow ? previous.day_count + 1 : 1,
                  updated_at: updatedAt,
                });
                return { success: true };
              },
            };
          }
          if (sql.startsWith("DELETE FROM ai_usage_limits")) {
            return { run: async () => ({ success: true }) };
          }
          if (sql.startsWith("SELECT hour_count,day_count FROM ai_usage_limits")) {
            return { first: async () => rows.get(values[0]) || null };
          }
          throw new Error("Unexpected SQL: " + sql);
        },
      };
    },
  };
}

async function check(env, clientKey = CLIENT_KEY, secret = SECRET) {
  return worker.fetch(new Request("https://worker.example/ai-usage", {
    method: "POST",
    headers: { "content-type": "application/json", "x-ppc-service": secret },
    body: JSON.stringify({ clientKey }),
  }), env, {});
}

test("AI usage limiter enforces hourly and daily quotas per hashed client key", async () => {
  const env = { PPC_SERVICE_SECRET: SECRET, PPC_AI_MAX_PER_HOUR: "2", PPC_AI_MAX_PER_DAY: "5", DB: createDatabase() };
  const first = await check(env);
  assert.equal(first.status, 200);
  assert.equal((await first.json()).allowed, true);

  const second = await check(env);
  assert.equal(second.status, 429);
  const payload = await second.json();
  assert.equal(payload.allowed, false);
  assert.equal(payload.hourlyLimit, 2);

  const dailyEnv = { PPC_SERVICE_SECRET: SECRET, PPC_AI_MAX_PER_HOUR: "10", PPC_AI_MAX_PER_DAY: "2", DB: createDatabase() };
  assert.equal((await check(dailyEnv, "c".repeat(64))).status, 200);
  const dailyExceeded = await check(dailyEnv, "c".repeat(64));
  assert.equal(dailyExceeded.status, 429);
  assert.equal((await dailyExceeded.json()).dailyRemaining, 0);
});

test("AI usage limiter isolates clients and rejects malformed or unauthenticated requests", async () => {
  const env = { PPC_SERVICE_SECRET: SECRET, DB: createDatabase() };
  const invalid = await check(env, "not-a-digest");
  assert.equal(invalid.status, 400);

  const unauthorized = await check(env, CLIENT_KEY, "wrong-secret");
  assert.equal(unauthorized.status, 401);

  const firstClient = await check(env, CLIENT_KEY);
  const otherClient = await check(env, "b".repeat(64));
  assert.equal(firstClient.status, 200);
  assert.equal(otherClient.status, 200);
  const firstPayload = await firstClient.json();
  const otherPayload = await otherClient.json();
  assert.equal(firstPayload.hourlyRemaining, 29);
  assert.equal(firstPayload.dailyRemaining, 149);
  assert.equal(otherPayload.hourlyRemaining, 29);
  assert.equal(otherPayload.dailyRemaining, 149);
});
