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
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-only-openai-key";
  let modelRequest;
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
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
      headers: { host: "ppc.example", "x-forwarded-proto": "https" },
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
      headers: { host: "ppc.example", "x-forwarded-proto": "https" },
      body: { company: "Example issuer", question: " " },
    }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.payload.error, /research question/);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
