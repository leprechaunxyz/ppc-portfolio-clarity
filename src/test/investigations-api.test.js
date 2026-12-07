import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/investigations.js";

function mockResponse() {
  return {
    headers: {},
    statusCode: 200,
    payload: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
  };
}

test("AI research uses supplied source records and bounds the model response", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousWorkerUrl = process.env.PPC_DATA_WORKER_URL;
  const previousWorkerSecret = process.env.PPC_DATA_WORKER_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-only-openai-key";
  process.env.PPC_DATA_WORKER_URL = "https://worker.example";
  process.env.PPC_DATA_WORKER_SECRET = "test-only-worker-secret";
  let modelRequest;
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    if (target === "https://worker.example/ai-usage") {
      const usageRequest = JSON.parse(options.body);
      assert.match(usageRequest.clientKey, /^[a-f0-9]{64}$/);
      assert.equal(options.headers["x-ppc-service"], "test-only-worker-secret");
      return Response.json({ allowed: true, hourlyRemaining: 29, dailyRemaining: 149 });
    }
    if (target.startsWith("https://ppc.example/api/news?")) {
      return Response.json({
        items: [{
          title: "Example issuer publishes annual results",
          source: "Example Exchange",
          publishedAt: "2026-12-07T10:00:00.000Z",
          url: "https://example.com/results",
        }],
        filings: [],
        diagnostics: { companiesMatched: 1 },
      });
    }
    if (target === "https://api.openai.com/v1/responses") {
      modelRequest = { ...options, body: JSON.parse(options.body) };
      return Response.json({ output_text: "The supplied source reports annual results. Verify the underlying filing before drawing a conclusion." });
    }
    throw new Error("Unexpected network request: " + target);
  };

  try {
    const res = mockResponse();
    await handler({
      method: "POST",
      url: "https://ppc.example/api/investigations",
      headers: { host: "ppc.example", "x-forwarded-host": "ppc.example", "x-forwarded-proto": "https", origin: "https://ppc.example", "cf-connecting-ip": "198.51.100.10" },
      body: { company: "Example issuer", question: "What changed and what should I verify?" },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.match(res.payload.analysis, /Verify the underlying filing/);
    assert.equal(res.payload.sources.length, 1);
    assert.equal(modelRequest.body.max_output_tokens, 1800);
    assert.equal(modelRequest.body.store, false);
    assert.match(modelRequest.body.instructions, /not full article text/);
    assert.ok(modelRequest.signal instanceof AbortSignal);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
    if (previousWorkerUrl === undefined) delete process.env.PPC_DATA_WORKER_URL;
    else process.env.PPC_DATA_WORKER_URL = previousWorkerUrl;
    if (previousWorkerSecret === undefined) delete process.env.PPC_DATA_WORKER_SECRET;
    else process.env.PPC_DATA_WORKER_SECRET = previousWorkerSecret;
  }
});

test("AI research rejects an empty question before making upstream requests", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Network must not be called"); };
  try {
    const res = mockResponse();
    await handler({
      method: "POST",
      url: "https://ppc.example/api/investigations",
      headers: { host: "ppc.example", "x-forwarded-host": "ppc.example", "x-forwarded-proto": "https", origin: "https://ppc.example", "cf-connecting-ip": "198.51.100.11" },
      body: { company: "Example issuer", question: " " },
    }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.payload.error, /research question/);
  } finally {
    globalThis.fetch = previousFetch;
  }
});


test("AI research rejects cross-origin POST requests", async () => {
  const res = mockResponse();
  await handler({
    method: "POST",
    url: "https://ppc.example/api/investigations",
    headers: { host: "ppc.example", "x-forwarded-proto": "https", origin: "https://attacker.example", "cf-connecting-ip": "198.51.100.12" },
    body: { company: "Example issuer", question: "Research this issuer." },
  }, res);
  assert.equal(res.statusCode, 403);
  assert.match(res.payload.error, /same-origin/);
});

test("AI research rejects oversized request payloads", async () => {
  const res = mockResponse();
  await handler({
    method: "POST",
    url: "https://ppc.example/api/investigations",
    headers: { host: "ppc.example", "x-forwarded-proto": "https", origin: "https://ppc.example", "cf-connecting-ip": "198.51.100.13" },
    body: { question: "x".repeat(25000) },
  }, res);
  assert.equal(res.statusCode, 413);
});

test("AI research fails closed when durable usage protection is unavailable", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousWorkerUrl = process.env.PPC_DATA_WORKER_URL;
  const previousWorkerSecret = process.env.PPC_DATA_WORKER_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-only-openai-key";
  process.env.PPC_DATA_WORKER_URL = "https://worker.example";
  process.env.PPC_DATA_WORKER_SECRET = "test-only-worker-secret";
  globalThis.fetch = async (url) => {
    if (String(url) === "https://worker.example/ai-usage") return Response.json({ error: "Worker unavailable" }, { status: 503 });
    throw new Error("News and AI providers must not be called when rate limiting fails.");
  };
  try {
    const res = mockResponse();
    await handler({
      method: "POST",
      url: "https://ppc.example/api/investigations",
      headers: { host: "ppc.example", "x-forwarded-host": "ppc.example", "x-forwarded-proto": "https", origin: "https://ppc.example", "cf-connecting-ip": "203.0.113.5" },
      body: { company: "Example issuer", question: "What should I verify?" },
    }, res);
    assert.equal(res.statusCode, 503);
    assert.match(res.payload.error, /usage protection/);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
    if (previousWorkerUrl === undefined) delete process.env.PPC_DATA_WORKER_URL;
    else process.env.PPC_DATA_WORKER_URL = previousWorkerUrl;
    if (previousWorkerSecret === undefined) delete process.env.PPC_DATA_WORKER_SECRET;
    else process.env.PPC_DATA_WORKER_SECRET = previousWorkerSecret;
  }
});


test("AI readiness status requires both the model key and durable usage protection", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousWorkerUrl = process.env.PPC_DATA_WORKER_URL;
  const previousWorkerSecret = process.env.PPC_DATA_WORKER_SECRET;
  process.env.OPENAI_API_KEY = "test-only-openai-key";
  process.env.PPC_DATA_WORKER_URL = "https://worker.example";
  process.env.PPC_DATA_WORKER_SECRET = "test-only-worker-secret";
  try {
    const ready = mockResponse();
    await handler({ method: "GET", headers: {} }, ready);
    assert.equal(ready.payload.configured, true);
    assert.equal(ready.payload.usageProtectionConfigured, true);

    delete process.env.PPC_DATA_WORKER_URL;
    const blocked = mockResponse();
    await handler({ method: "GET", headers: {} }, blocked);
    assert.equal(blocked.payload.configured, false);
    assert.equal(blocked.payload.usageProtectionConfigured, false);
  } finally {
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
    if (previousWorkerUrl === undefined) delete process.env.PPC_DATA_WORKER_URL;
    else process.env.PPC_DATA_WORKER_URL = previousWorkerUrl;
    if (previousWorkerSecret === undefined) delete process.env.PPC_DATA_WORKER_SECRET;
    else process.env.PPC_DATA_WORKER_SECRET = previousWorkerSecret;
  }
});


test("AI research relays durable usage quota responses without calling news or OpenAI", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousWorkerUrl = process.env.PPC_DATA_WORKER_URL;
  const previousWorkerSecret = process.env.PPC_DATA_WORKER_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-only-openai-key";
  process.env.PPC_DATA_WORKER_URL = "https://worker.example";
  process.env.PPC_DATA_WORKER_SECRET = "test-only-worker-secret";
  globalThis.fetch = async (url) => {
    if (String(url) === "https://worker.example/ai-usage") return Response.json({ allowed: false }, { status: 429 });
    throw new Error("News and OpenAI must not be called after the quota is reached.");
  };
  try {
    const res = mockResponse();
    await handler({
      method: "POST",
      url: "https://ppc.example/api/investigations",
      headers: { host: "ppc.example", "x-forwarded-host": "ppc.example", "x-forwarded-proto": "https", origin: "https://ppc.example", "cf-connecting-ip": "203.0.113.6" },
      body: { company: "Example issuer", question: "What should I verify?" },
    }, res);
    assert.equal(res.statusCode, 429);
    assert.match(res.payload.error, /usage limit reached/);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
    if (previousWorkerUrl === undefined) delete process.env.PPC_DATA_WORKER_URL;
    else process.env.PPC_DATA_WORKER_URL = previousWorkerUrl;
    if (previousWorkerSecret === undefined) delete process.env.PPC_DATA_WORKER_SECRET;
    else process.env.PPC_DATA_WORKER_SECRET = previousWorkerSecret;
  }
});
