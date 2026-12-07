import { classifyAgentIntentWithHistory, validateResolvedTradeIntent } from "../lib/agent-intent.js";
import { fetchCoinbaseTokenRegistry } from "../lib/token-registry.js";

const DEFAULT_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

function normalizeAssetLookup(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\\b(?:incorporated|inc|corporation|corp|company|co|limited|ltd|plc|stock|equity|token)\\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

async function resolveTradeAsset(intent, selectedAddress) {
  const registry = await fetchCoinbaseTokenRegistry();
  const requested = normalizeAssetLookup(intent.assetQuery);
  if (!requested) return { error: "Which verified tokenized stock do you want to trade?" };

  const selected = registry.tokens.find(token => token.address === selectedAddress.toLowerCase());
  if (selected && [selected.name, selected.symbol].some(value => normalizeAssetLookup(value) === requested)) {
    return { asset: selected };
  }

  const matches = registry.tokens.filter(token =>
    normalizeAssetLookup(token.symbol) === requested || normalizeAssetLookup(token.name) === requested
  );
  if (matches.length !== 1) {
    return { error: matches.length > 1
      ? "That asset name matches more than one verified token. Please specify its exact ticker."
      : "I couldn't match that asset to the verified Base tokenized-stock registry. Please use its exact ticker or issuer name." };
  }
  return { asset: matches[0] };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") return res.status(200).json({ configured: Boolean(process.env.OPENAI_API_KEY), model: DEFAULT_MODEL, intentParserAvailable: true, routingConfigured: Boolean(process.env.ZERO_EX_API_KEY) });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const symbol = String(req.body?.symbol || "").trim().toUpperCase();
  const company = String(req.body?.company || symbol).trim().slice(0, 120);
  const address = String(req.body?.tokenAddress || "").trim();
  const question = String(req.body?.question || "Collate recent company news, identify material developments and explain what should be verified next.").trim().slice(0, 2000);
  const history = (Array.isArray(req.body?.history) ? req.body.history : []).slice(-10).map(item => ({
    role: item?.role === "assistant" ? "assistant" : "user",
    content: String(item?.content || "").trim().slice(0, 2000),
    intentKind: item?.role === "assistant" && ["clarify", "prepare_trade"].includes(item?.intent?.kind) ? item.intent.kind : null,
  })).filter(item => item.content);
  if (!/^[A-Z0-9.]{1,12}$/.test(symbol) || !company || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
    return res.status(400).json({ error: "Select a tracked company with a valid Base token contract before starting an investigation." });
  }

  let intent = classifyAgentIntentWithHistory(question, history, { selectedAsset: { name: company, symbol }, chainId: 8453 });
  if (intent.kind === "prepare_trade") {
    try {
      const resolution = await resolveTradeAsset(intent, address);
      if (resolution.error) {
        intent = { ...intent, kind: "clarify", missingFields: ["asset"], clarification: resolution.error };
      } else {
        const asset = resolution.asset;
        const validation = validateResolvedTradeIntent(intent, {
          ...asset,
          chainId: 8453,
          tradable: Array.isArray(asset.pausedFeatures) && asset.pausedFeatures.length === 0,
        });
        if (!validation.valid) {
          intent = { ...intent, kind: "clarify", missingFields: ["asset"], clarification: validation.reason };
        } else {
          intent = { ...intent, resolvedAsset: { address: validation.asset.address, symbol: asset.symbol, name: asset.name } };
        }
      }
    } catch {
      intent = { ...intent, kind: "clarify", missingFields: ["asset"], clarification: "The verified Base stock registry is temporarily unavailable. I won't guess an asset address; please try again shortly." };
    }
  }
  if (intent.kind !== "research") {
    const analysis = intent.kind === "clarify"
      ? "I understand that you want to make a trade, but I need one more detail before I can continue. " + intent.clarification + " No quote or transaction has been created."
      : "I have resolved your request to " + intent.resolvedAsset.name + " (" + intent.resolvedAsset.symbol + ") in the verified Base stock registry. Continue to the Trade workspace to request a route and review it. No quote, approval, signature or transaction has been created.";
    return res.status(200).json({
      analysis,
      intent: { ...intent, stage: intent.kind === "prepare_trade" ? "asset_resolved" : "clarification", executionAllowed: false },
      sources: [],
      filings: [],
      model: "PPC trade-intent parser",
      generatedAt: new Date().toISOString()
    });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(503).json({ error: "The investigation agent is not configured yet. Add OPENAI_API_KEY to the preview runtime before running AI investigations." });
  }
  try {
    const protocol = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
    const host = String(req.headers.host || "");
    if (!host) throw new Error("Request host is unavailable.");
    const feedResponse = await fetch(protocol + "://" + host + "/api/news?symbols=" + encodeURIComponent(symbol), { headers: { accept: "application/json" }, cache: "no-store" });
    const feed = await feedResponse.json().catch(() => ({}));
    if (!feedResponse.ok) throw new Error(feed.error || "Issuer research sources are unavailable.");
    const sources = (Array.isArray(feed.items) ? feed.items : []).slice(0, 16).map(item => ({
      title: String(item.title || "").slice(0, 400),
      publisher: String(item.source || item.publisher || "External publisher").slice(0, 120),
      publishedAt: item.publishedAt || null,
      url: item.url || ""
    })).filter(item => item.title && /^https:\/\//.test(item.url));
    const filings = (Array.isArray(feed.filings) ? feed.filings : []).slice(0, 10).map(item => ({
      title: String(item.title || item.company || "SEC filing").slice(0, 300),
      form: item.form || "",
      filedAt: item.filedAt || null,
      url: item.url || ""
    })).filter(item => /^https:\/\//.test(item.url));
    if (!sources.length && !filings.length) {
      return res.status(200).json({ analysis: "No publisher articles or SEC filings were returned for this company in the current source check. Try again later or broaden the research question.", sources: [], filings: [], sourceStatus: feed.diagnostics || null, model: DEFAULT_MODEL });
    }
    const instructions = [
      "You are the research analyst for Portfolio Clarity, a tokenized-equity intelligence and non-custodial trading workspace.",
      "Prepare a concise, evidence-led investigation brief using only the supplied source records.",
      "This is an ongoing stock-specific chat: answer the current question directly, use the supplied conversation history for continuity, and do not repeat the full brief unless asked.",
      "Separate confirmed facts from allegations, interpretation and open questions. Never invent facts, source details, market prices or causal links.",
      "Explain plausible issuer and equity implications, then separately explain what those developments could mean for the corresponding token. Do not imply token price moves are guaranteed or that a token is identical to a share.",
      "Historical impact: only claim that similar positive or negative news previously affected the stock or token if historical event and price data is actually supplied. It is not supplied here; explicitly state that no empirical historical event study can be made from this input and recommend the data needed.",
      "Prioritize materiality, likely transmission channels, risks, counter-evidence, confidence and the next verification steps.",
      "Cite source records inline by their exact URL. Flag missing, stale or incomplete source coverage. Do not turn a research question into an order or imply that the user has authorized a trade."
    ].join(" ");
    const userInput = JSON.stringify({ company, symbol, tokenAddress: address, conversationHistory: history, currentQuestion: question, sourceCoverage: feed.diagnostics || null, publisherArticles: sources, secFilings: filings });
    const aiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: "Bearer " + process.env.OPENAI_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ model: DEFAULT_MODEL, store: false, instructions, input: userInput })
    });
    const result = await aiResponse.json().catch(() => ({}));
    if (!aiResponse.ok) throw new Error(result.error?.message || "The AI research provider returned HTTP " + aiResponse.status);
    const analysis = result.output_text || (result.output || []).flatMap(item => item.content || []).filter(item => item.type === "output_text").map(item => item.text).join("\n");
    if (!analysis) throw new Error("The AI provider returned an empty investigation brief.");
    return res.status(200).json({ analysis, sources, filings, sourceStatus: feed.diagnostics || null, model: DEFAULT_MODEL, generatedAt: new Date().toISOString() });
  } catch (error) {
    return res.status(502).json({ error: error?.message || "Could not generate the investigation brief." });
  }
}
