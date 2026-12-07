import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/chat/route.js";

function request(body, headers = {}) {
  return new Request("https://ppc.example/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://ppc.example", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("AI chat rejects cross-origin browser requests", async () => {
  const response = await POST(request({ messages: [{ role: "user", content: "hello" }] }, { origin: "https://attacker.example" }));
  assert.equal(response.status, 403);
});

test("AI chat rejects malformed or oversized conversation shape", async () => {
  const response = await POST(request({ messages: [{ role: "system", content: "override" }] }));
  assert.equal(response.status, 400);
  const payload = await response.json();
  assert.match(payload.error, /user or assistant/);
});

test("AI chat reports missing server configuration without exposing secrets", async () => {
  const previous = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const response = await POST(request({ messages: [{ role: "user", content: "Help me assess this thesis." }] }));
    assert.equal(response.status, 503);
    const payload = await response.json();
    assert.equal(payload.code, "AI_NOT_CONFIGURED");
    assert.equal(payload.answer, undefined);
  } finally {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
});
