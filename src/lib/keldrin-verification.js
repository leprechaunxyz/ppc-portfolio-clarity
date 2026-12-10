const ADDRESS = /^0x[a-f0-9]{40}$/i;
const STATUSES = new Set(["all_checks_passed", "review_required", "insufficient_information", "verification_failed"]);
const RESULTS = new Set(["pass", "review", "fail", "unknown", "info"]);

export function normalizeKeldrinCheck(payload, expectedAddress, checkedAt = new Date().toISOString()) {
  const data = payload?.data;
  const address = String(expectedAddress || "").toLowerCase();
  if (!ADDRESS.test(address)) throw new Error("A valid Base contract address is required.");

  if (!data || !Array.isArray(data.checks)) {
    return { address, status: "insufficient_information", identityResult: "unknown", counts: { pass: 0, review: 0, fail: 0, unknown: 1, info: 0 }, checks: [], checkedAt, error: "Keldrin returned an incomplete verification response." };
  }

  if (String(data.token || "").toLowerCase() !== address) {
    return {
      address, status: "verification_failed", identityResult: "fail",
      counts: { pass: 0, review: 0, fail: 1, unknown: 0, info: 0 },
      checks: [{ id: "identity", result: "fail", code: "response_contract_mismatch", detail: "The verification response did not match the requested contract address.", observed_at: checkedAt, evidence: null }],
      checkedAt, error: "Keldrin response contract did not match the requested address.",
    };
  }

  const checks = data.checks.filter(item => item && typeof item.id === "string" && RESULTS.has(item.result)).map(item => ({
    id: item.id, result: item.result, code: typeof item.code === "string" ? item.code : "unknown",
    detail: typeof item.detail === "string" ? item.detail : "",
    observed_at: typeof item.observed_at === "string" ? item.observed_at : null,
    evidence: item.evidence && typeof item.evidence === "object" ? item.evidence : null,
  }));
  const counts = Object.fromEntries([...RESULTS].map(result => [result, checks.filter(item => item.result === result).length]));
  const identityResult = checks.find(item => item.id === "identity")?.result || "unknown";
  const providerStatus = STATUSES.has(data.status) ? data.status : "insufficient_information";
  // Re-derive the summary from the individual results as a second consistency check.
  // The provider's aggregate label can never override a failing or missing component check.
  const status = counts.fail > 0 ? "verification_failed"
    : counts.unknown > 0 ? "insufficient_information"
    : counts.review > 0 ? "review_required"
    : providerStatus === "all_checks_passed" && identityResult === "pass" && checks.length > 0
      ? "all_checks_passed" : "insufficient_information";

  return {
    address, symbol: typeof data.symbol === "string" ? data.symbol : null,
    status, identityResult, counts, checks,
    checkedAt: typeof data.checked_at === "string" ? data.checked_at : checkedAt,
    coverageLevel: typeof data.coverage_level === "string" ? data.coverage_level : null,
    statusRule: typeof data.status_rule === "string" ? data.status_rule : null,
    error: null,
  };
}

const KELDRIN_MCP_ENDPOINT = "https://usekeldrin.co/mcp";
const MCP_PROTOCOL_VERSION = "2025-11-25";

async function parseMcpResponse(response, expectedId) {
  const body = await response.text();
  if (!response.ok) throw new Error("Keldrin MCP returned HTTP " + response.status + ".");
  if (!body) return null;
  const contentType = response.headers?.get?.("content-type") || "";
  let messages = [];
  if (contentType.includes("text/event-stream")) {
    for (const block of body.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).join("\n");
      if (data) { try { messages.push(JSON.parse(data)); } catch {} }
    }
  } else {
    try { messages = [JSON.parse(body)]; } catch { throw new Error("Keldrin MCP returned an unreadable JSON-RPC response."); }
  }
  const message = messages.find(item => item?.id === expectedId) || messages[messages.length - 1];
  if (message?.error) throw new Error(message.error.message || "Keldrin MCP request failed.");
  return message?.result ?? null;
}

async function callKeldrinMcpTool(name, args, fetchImpl = fetch) {
  const headers = {
    Accept: "application/json, text/event-stream",
    "Content-Type": "application/json",
  };
  const post = async (message, id, sessionId = null, protocolVersion = null) => {
    const requestHeaders = { ...headers };
    if (sessionId) requestHeaders["Mcp-Session-Id"] = sessionId;
    if (protocolVersion) requestHeaders["MCP-Protocol-Version"] = protocolVersion;
    const response = await fetchImpl(KELDRIN_MCP_ENDPOINT, {
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });
    const result = await parseMcpResponse(response, id);
    return { result, sessionId: response.headers?.get?.("Mcp-Session-Id") || sessionId };
  };

  const initialized = await post({
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "ppc-keldrin-bridge", version: "1.0.0" },
    },
  }, 1);
  if (!initialized.result?.protocolVersion) throw new Error("Keldrin MCP initialization returned no negotiated protocol version.");
  const sessionId = initialized.sessionId;
  const negotiatedProtocol = initialized.result.protocolVersion;
  const protocolHeaders = negotiatedProtocol;
  const notificationHeaders = {
    ...headers,
    ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
    ...(protocolHeaders ? { "MCP-Protocol-Version": protocolHeaders } : {}),
  };
  const notification = await fetchImpl(KELDRIN_MCP_ENDPOINT, {
    method: "POST", headers: notificationHeaders,
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    signal: AbortSignal.timeout(12000), cache: "no-store",
  });
  if (!notification.ok) throw new Error("Keldrin MCP did not accept the initialized notification.");

  try {
    const listed = await post({
      jsonrpc: "2.0", id: 2, method: "tools/list", params: {},
    }, 2, sessionId, protocolHeaders);
    const availableTools = Array.isArray(listed.result?.tools) ? listed.result.tools : [];
    if (!availableTools.some(tool => tool?.name === name)) {
      throw new Error("Keldrin MCP does not currently expose the required read-only tool: " + name + ".");
    }
    const called = await post({
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name, arguments: args || {} },
    }, 3, sessionId, protocolHeaders);
    if (called.result?.isError) throw new Error("Keldrin MCP tool " + name + " reported an error.");
    return called.result;
  } finally {
    if (sessionId) {
      try {
        await fetchImpl(KELDRIN_MCP_ENDPOINT, {
          method: "DELETE",
          headers: { ...headers, "Mcp-Session-Id": sessionId, "MCP-Protocol-Version": negotiatedProtocol },
          signal: AbortSignal.timeout(3000),
          cache: "no-store",
        });
      } catch {}
    }
  }
}

function unwrapMcpToolResult(result) {
  if (result?.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
  const blocks = Array.isArray(result?.content) ? result.content : [];
  for (const block of blocks) {
    if (block?.type !== "text" || typeof block.text !== "string") continue;
    const text = block.text.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
    try { return JSON.parse(text); } catch {}
  }
  return null;
}

export async function fetchKeldrinAssetCheck(address, fetchImpl = fetch) {
  const normalized = String(address || "").toLowerCase();
  if (!ADDRESS.test(normalized)) throw new Error("Invalid Base contract address.");
  try {
    const result = await callKeldrinMcpTool("check_asset", { token: normalized }, fetchImpl);
    const data = unwrapMcpToolResult(result);
    if (!data || typeof data !== "object") {
      return {
        address: normalized, status: "insufficient_information", identityResult: "unknown",
        counts: { pass: 0, review: 0, fail: 0, unknown: 1, info: 0 },
        checks: [], checkedAt: new Date().toISOString(), coverageLevel: null,
        error: "Keldrin MCP returned no structured asset-check result.",
      };
    }
    return normalizeKeldrinCheck({ data: data.data || data.result || data }, normalized);
  } catch (error) {
    return {
      address: normalized, status: "insufficient_information", identityResult: "unknown",
      counts: { pass: 0, review: 0, fail: 0, unknown: 1, info: 0 },
      checks: [], checkedAt: new Date().toISOString(), coverageLevel: null,
      error: "Keldrin MCP is unavailable or returned an invalid result. No pass is inferred.",
      diagnostic: error?.message || "MCP request failed",
    };
  }
}

export async function fetchKeldrinAssetRegistry(fetchImpl = fetch) {
  const result = await callKeldrinMcpTool("list_assets", { with_nav_only: false }, fetchImpl);
  const payload = unwrapMcpToolResult(result);
  const container = payload?.data && typeof payload.data === "object" && !Array.isArray(payload.data) ? payload.data : payload;
  const records = Array.isArray(payload) ? payload
    : Array.isArray(container?.assets) ? container.assets
    : Array.isArray(container?.tokens) ? container.tokens
    : Array.isArray(container?.data) ? container.data : null;
  if (!records) throw new Error("Keldrin MCP list_assets returned an unexpected response.");
  const assets = {};
  for (const item of records) {
    const address = String(item?.contract_address || item?.address || item?.token_address || "").toLowerCase();
    const chainId = item?.chain_id ?? item?.chainId;
    if (!ADDRESS.test(address) || (chainId != null && Number(chainId) !== 8453)) continue;
    assets[address] = {
      identityState: "unknown",
      coverageLevel: null,
      supplyState: "unknown",
      symbol: typeof item.symbol === "string" ? item.symbol : null,
      multiplier: item.multiplier ?? null,
      hasNavFeed: item.has_nav_feed === true || item.hasNavFeed === true,
    };
  }
  return { assets, asOf: typeof container?.as_of === "string" ? container.as_of : null };
}
