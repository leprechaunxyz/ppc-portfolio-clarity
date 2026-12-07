import { readSession } from "../../../lib/cloud-sync-api.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MESSAGES = 24;
const MAX_INPUT_CHARS = 6000;
const MAX_BODY_CHARS = 150000;

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function extractText(payload) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  const chunks = [];
  for (const item of payload.output || []) {
    for (const part of item.content || []) {
      if (part.type === "output_text" && typeof part.text === "string") chunks.push(part.text);
    }
  }
  return chunks.join("\n").trim();
}

export async function POST(request) {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return json({ error: "Cross-origin requests are not allowed." }, 403);
      }
    } catch {
      return json({ error: "Invalid request origin." }, 403);
    }
  }

  const authSecret = process.env.PPC_AUTH_SECRET;
  if (!authSecret) return json({ error: "Wallet sign-in is not configured on this deployment." }, 503);
  const session = readSession({ headers: { cookie: request.headers.get("cookie") || "" } }, authSecret);
  if (!session) return json({ error: "Connect your wallet and sign in with Cloud Sync to use PPC AI." }, 401);

  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return json({ error: "Send a JSON request." }, 415);
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return json({
      error: "AI chat is not configured on this deployment yet. Add OPENAI_API_KEY to the server environment to enable it.",
      code: "AI_NOT_CONFIGURED",
    }, 503);
  }

  let raw;
  try {
    raw = await request.text();
    if (raw.length > MAX_BODY_CHARS) return json({ error: "Conversation is too large. Start a new chat or shorten the context." }, 413);
  } catch {
    return json({ error: "Could not read the request." }, 400);
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON request." }, 400);
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > MAX_MESSAGES) {
    return json({ error: "Send between 1 and " + MAX_MESSAGES + " conversation messages." }, 400);
  }

  const messages = [];
  for (const message of body.messages) {
    if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
      return json({ error: "Conversation messages must contain a user or assistant role and text content." }, 400);
    }
    const content = message.content.trim();
    if (!content || content.length > MAX_INPUT_CHARS) {
      return json({ error: "Each message must contain 1 to " + MAX_INPUT_CHARS + " characters." }, 400);
    }
    messages.push({ role: message.role, content });
  }

  if (messages[messages.length - 1].role !== "user") {
    return json({ error: "The latest conversation message must be from you." }, 400);
  }

  const instructions = [
    "You are PPC's investment research copilot for digital assets and tokenized equities on Base.",
    "Be analytical, concise, explicit about uncertainty, and distinguish facts, assumptions, and hypotheses.",
    "You do not have live web browsing or direct access to market feeds in this chat. Never invent current prices, filings, news, on-chain activity, citations, or source URLs. If the user asks for current facts, explain what needs to be checked against a primary source.",
    "When analyzing information supplied in the conversation, treat it as user-provided context unless its provenance is explicit. Identify missing evidence and suggest concrete verification steps.",
    "You may help compare assets, evaluate theses, explain risks, structure diligence, and prepare trade considerations. You must never claim to have connected a wallet, signed, approved, submitted, or executed a transaction.",
    "Never ask for seed phrases, private keys, passwords, or wallet recovery material. Do not provide personalized certainty or guarantee investment outcomes.",
    "Use clear headings and bullets when they improve readability. Ask one focused clarification only when necessary."
  ].join("\n");

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.PPC_AI_MODEL || "gpt-4.1-mini",
        instructions,
        input: messages,
        max_output_tokens: 1200,
        store: false,
      }),
      signal: AbortSignal.timeout(45000),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = response.status === 429
        ? "AI capacity is temporarily limited. Please try again shortly."
        : "The AI service could not complete this response. Please try again.";
      return json({ error: message, code: response.status === 429 ? "AI_RATE_LIMITED" : "AI_UPSTREAM_ERROR" }, response.status === 429 ? 429 : 502);
    }

    const answer = extractText(payload);
    if (!answer) return json({ error: "The AI returned an empty response. Please try again." }, 502);
    return json({ answer, model: payload.model || process.env.PPC_AI_MODEL || "gpt-4.1-mini" });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    return json({ error: timedOut ? "The AI response timed out. Please try again." : "The AI service is temporarily unavailable.", code: timedOut ? "AI_TIMEOUT" : "AI_UNAVAILABLE" }, 502);
  }
}
