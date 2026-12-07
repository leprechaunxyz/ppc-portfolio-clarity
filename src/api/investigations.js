import { createHmac } from "node:crypto";
import { classifyAgentIntentWithHistory, validateResolvedTradeIntent } from "../lib/agent-intent.js";
import { fetchCoinbaseTokenRegistry } from "../lib/token-registry.js";
import { resolveVerifiedTradeAsset } from "../lib/trade-asset-resolution.js";

const requestWindows = new Map();
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT = 12;

function trustedSameOrigin(req) {
  const origin = String(req.headers?.origin || "");
  const host = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "").split(",")[0].trim().toLowerCase();
  const protocol = String(req.headers?.["x-forwarded-proto"] || "https").split(",")[0].trim().toLowerCase();
  if (!origin || !host || !["https", "http"].includes(protocol)) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === host && parsed.protocol === protocol + ":";
  } catch {
    return false;
  }
}

function allowRequest(req, now = Date.now()) {
  const ip = String(req.headers?.["cf-connecting-ip"] || req.headers?.["x-forwarded-for"] || "unknown").split(",")[0].trim().slice(0, 80);
  const key = ip || "unknown";
  const current = requestWindows.get(key);
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    requestWindows.set(key, { startedAt: now, count: 1 });
    if (requestWindows.size > 5000) {
      for (const [entry, window] of requestWindows) if (now - window.startedAt >= RATE_WINDOW_MS) requestWindows.delete(entry);
    }
    return true;
  }
  if (current.count >= RATE_LIMIT) return false;
  current.count += 1;
  return true;
}

const DEFAULT_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

async function enforceAiUsageLimit(req,res) {
  const workerUrl=String(process.env.PPC_DATA_WORKER_URL||"").replace(/\/$/,"");
  const serviceSecret=String(process.env.PPC_DATA_WORKER_SECRET||"");
  const clientIp=String(req.headers?.["cf-connecting-ip"]||"").trim();
  if(process.env.NODE_ENV==="development")return true;
  if(!workerUrl||!serviceSecret||!clientIp){
    res.status(503).json({error:"AI usage protection is not configured for this deployment. Research is temporarily unavailable."});
    return false;
  }
  try{
    const clientKey=createHmac("sha256",serviceSecret).update(clientIp).digest("hex");
    const response=await fetch(workerUrl+"/ai-usage",{
      method:"POST",
      headers:{"content-type":"application/json","x-ppc-service":serviceSecret},
      body:JSON.stringify({clientKey}),
      signal:AbortSignal.timeout(5000)
    });
    const usage=await response.json().catch(()=>({}));
    if(response.status===429||usage.allowed===false){
      res.status(429).json({error:"AI research usage limit reached for this network. Please try again later."});
      return false;
    }
    if(!response.ok||usage.allowed!==true){
      res.status(503).json({error:"AI usage protection is temporarily unavailable. Please try again later."});
      return false;
    }
    return true;
  }catch{
    res.status(503).json({error:"AI usage protection is temporarily unavailable. Please try again later."});
    return false;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") return res.status(200).json({ configured: Boolean(process.env.OPENAI_API_KEY && process.env.PPC_DATA_WORKER_URL && process.env.PPC_DATA_WORKER_SECRET), usageProtectionConfigured: Boolean(process.env.PPC_DATA_WORKER_URL && process.env.PPC_DATA_WORKER_SECRET), model: DEFAULT_MODEL, intentParserAvailable: true, routingConfigured: Boolean(process.env.ZERO_EX_API_KEY) });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  if (!trustedSameOrigin(req)) return res.status(403).json({ error: "AI research requires a verified same-origin request." });
  if (!allowRequest(req)) return res.status(429).json({ error: "AI research is rate-limited. Please wait a few minutes before trying again." });
  const bodySize = Buffer.byteLength(JSON.stringify(req.body || {}), "utf8");
  if (bodySize > 24000) return res.status(413).json({ error: "The research request is too large. Shorten the conversation history and try again." });

  const symbol = String(req.body?.symbol || "").trim().toUpperCase().slice(0, 12);
  const company = String(req.body?.company || symbol).trim().slice(0, 120);
  const address = String(req.body?.tokenAddress || "").trim().toLowerCase();
  const question = String(req.body?.question || "").trim().slice(0, 2000);
  if (!question) return res.status(400).json({ error: "Enter a research question or an explicit trade request." });
  if (address && !/^0x[a-fA-F0-9]{40}$/.test(address)) return res.status(400).json({ error: "The selected token contract address is invalid." });
  if (symbol && !/^[A-Z0-9.]{1,12}$/.test(symbol)) return res.status(400).json({ error: "The selected ticker is invalid." });
  const history = (Array.isArray(req.body?.history) ? req.body.history : []).slice(-10).map(item => ({
    role: item?.role === "assistant" ? "assistant" : "user",
    content: String(item?.content || "").trim().slice(0, 2000),
    intentKind: item?.role === "assistant" && ["clarify", "prepare_trade"].includes(item?.intent?.kind) ? item.intent.kind : null,
    intentMissingFields: item?.role === "assistant" && Array.isArray(item?.intent?.missingFields) ? item.intent.missingFields.filter(field => typeof field === "string").slice(0, 10) : [],
  })).filter(item => item.content);
  let registry = null;
  let selectedAsset = null;
  if (address || symbol) {
    try {
      registry = await fetchCoinbaseTokenRegistry();
      selectedAsset = registry.tokens.find(token =>
        (address && String(token.address || "").toLowerCase() === address) ||
        (!address && symbol && String(token.symbol || "").toUpperCase() === symbol)
      ) || null;
      if (address && !selectedAsset) return res.status(400).json({ error: "The selected contract is not in the verified Base tokenized-stock registry." });
      if (selectedAsset && symbol && String(selectedAsset.symbol || "").toUpperCase() !== symbol) {
        return res.status(400).json({ error: "The selected ticker does not match the verified token contract." });
      }
    } catch (error) {
      if (address) return res.status(503).json({ error: "The verified Base asset registry is temporarily unavailable. Try again shortly." });
    }
  }

  let intent = classifyAgentIntentWithHistory(question, history, { selectedAsset: selectedAsset ? { name: selectedAsset.name, symbol: selectedAsset.symbol } : null, chainId: 8453 });
  if (intent.kind === "prepare_trade") {
    try {
      registry = registry || await fetchCoinbaseTokenRegistry();
      const resolution = resolveVerifiedTradeAsset(intent, registry.tokens, address);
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
  if (!(await enforceAiUsageLimit(req,res))) return;
  try {
    const protocol = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
    const host = String(req.headers.host || "");
    if (!host) throw new Error("Request host is unavailable.");
    const feedQuery = symbol ? "symbols=" + encodeURIComponent(symbol) : "q=" + encodeURIComponent(company || question);
    const feedResponse = await fetch(protocol + "://" + host + "/api/news?" + feedQuery, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(20000) });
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
      "The supplied publisher records contain headlines and metadata, not full article text; SEC records contain filing metadata and links, not the full filing body. Do not claim to have read full articles or filings or infer details beyond the supplied records. State when the linked source must be opened for full-text verification.",
      "This is an ongoing stock-specific chat: answer the current question directly, use the supplied conversation history for continuity, and do not repeat the full brief unless asked.",
      "Separate confirmed facts from allegations, interpretation and open questions. Never invent facts, source details, market prices or causal links.",
      "Explain plausible issuer and equity implications. Discuss token-specific transmission only when a verified Base token contract is supplied; otherwise state that no corresponding token was selected and do not infer one. Do not imply token price moves are guaranteed or that a token is identical to a share.",
      "Historical impact: only claim that similar positive or negative news previously affected the stock or token if historical event and price data is actually supplied. It is not supplied here; explicitly state that no empirical historical event study can be made from this input and recommend the data needed.",
      "Prioritize materiality, likely transmission channels, risks, counter-evidence, confidence and the next verification steps.",
      "Cite source records inline by their exact URL. Flag missing, stale or incomplete source coverage. Do not turn a research question into an order or imply that the user has authorized a trade."
    ].join(" ");
    const userInput = JSON.stringify({ company, symbol, tokenAddress: address || null, selectedAsset: selectedAsset ? { name: selectedAsset.name, symbol: selectedAsset.symbol, address: selectedAsset.address } : null, conversationHistory: history, currentQuestion: question, sourceCoverage: feed.diagnostics || null, publisherArticles: sources, secFilings: filings });
    const aiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: "Bearer " + process.env.OPENAI_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ model: DEFAULT_MODEL, store: false, instructions, input: userInput, max_output_tokens: 1800 }),
      signal: AbortSignal.timeout(45000)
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
