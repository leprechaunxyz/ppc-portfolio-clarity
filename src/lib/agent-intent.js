const ACTIONS = [
  { side: "buy", pattern: /\b(?:buy|purchase)\b/i },
  { side: "sell", pattern: /\bsell\b/i },
  { side: "swap", pattern: /\b(?:swap|exchange)\b/i },
];

const NON_EXECUTION_QUESTIONS = /^(?:\s*)(?:should i|would you|could i|can i|do you think|is it (?:a good idea|wise|safe|time)|what if|how much|explain|tell me|compare|research|analy[sz]e|look into)\b/i;
const TRADE_ACTION_CONTEXT = /\b(?:for me|execute|place|make|carry out|go ahead and|i want to|i'd like to|please|now)\b/i;

function cleanAssetQuery(value) {
  return String(value || "")
    .replace(/[.!?,;]+$/g, "")
    .replace(/\b(?:for me|please|now|using the best route|via the dex aggregator)\b.*$/i, "")
    .replace(/^(?:(?:the|my)\s+)?/i, "")
    .replace(/\s+(?:position|holding|shares?)$/i, "")
    .trim()
    .slice(0, 120);
}

function parseAmount(text, side) {
  const money = text.match(/(?:\$\s*([0-9]+(?:\.[0-9]+)?)|\b([0-9]+(?:\.[0-9]+)?)\s*(?:USD|USDC|USDT|USDbC)\b)/i);
  if (money) return { value: money[1] || money[2], denomination: money[1] ? "USD" : (text.match(/\b(?:USD|USDC|USDT|USDbC)\b/i)?.[0]?.toUpperCase() || "USD") };

  const percent = text.match(/\b([0-9]+(?:\.[0-9]+)?)\s*%/);
  if (percent && side === "sell") return { value: percent[1], denomination: "PERCENT" };

  const units = text.match(/\b([0-9]+(?:\.[0-9]+)?)\s+(?:tokens?\s+of\s+)?([A-Z][A-Z0-9.]{1,11})\b/);
  if (units) return { value: units[1], denomination: units[2].toUpperCase() };
  return null;
}

function parseAssetQuery(text, selectedAsset) {
  const explicit = text.match(/\b(?:of|into)\s+(?:the\s+)?(.+)$/i);
  if (explicit) {
    const query = cleanAssetQuery(explicit[1].replace(/\bworth\s*$/i, ""));
    if (query && !/^(?:it|this|that|these|those)$/i.test(query)) return query;
  }
  if (selectedAsset?.name || selectedAsset?.symbol) {
    return String(selectedAsset.name || selectedAsset.symbol).slice(0, 120);
  }
  return "";
}

export function classifyAgentIntent(userText, context = {}) {
  const text = String(userText || "").trim();
  if (!text || NON_EXECUTION_QUESTIONS.test(text)) {
    return { kind: "research", explicitTradeIntent: false };
  }

  const action = ACTIONS.find(item => item.pattern.test(text));
  const imperative = /^(?:please\s+)?(?:buy|purchase|sell|swap|exchange)\b/i.test(text)
    || TRADE_ACTION_CONTEXT.test(text);
  if (!action || !imperative) return { kind: "research", explicitTradeIntent: false };

  const amount = parseAmount(text, action.side);
  const assetQuery = parseAssetQuery(text, context.selectedAsset);
  const chainId = Number(context.chainId || 8453);
  const spendTokenSymbol = String(context.spendTokenSymbol || "").trim().toUpperCase();
  const missingFields = [];

  if (!amount) missingFields.push("amount");
  if (!assetQuery) missingFields.push("asset");
  if (action.side === "buy" && !spendTokenSymbol) missingFields.push("spendToken");
  if (action.side === "sell" && amount?.denomination === "USD") missingFields.push("tokenAmountOrPercentage");
  if (chainId !== 8453) missingFields.push("supportedChain");

  const base = {
    explicitTradeIntent: true,
    side: action.side,
    amount,
    assetQuery,
    chainId,
    spendTokenSymbol: spendTokenSymbol || null,
    userRequest: text.slice(0, 1000),
  };

  if (missingFields.length) {
    return {
      kind: "clarify",
      ...base,
      missingFields,
      clarification: buildClarification(missingFields),
    };
  }

  return { kind: "prepare_trade", ...base, executionAllowed: false };
}

function buildClarification(fields) {
  if (fields.includes("supportedChain")) return "PPC currently prepares trades on Base only. Would you like to continue on Base?";
  const prompts = {
    amount: "What exact amount would you like to trade?",
    asset: "Which tokenized stock do you mean?",
    spendToken: "Which Base token should be used to pay (for example, USDC)?",
    tokenAmountOrPercentage: "For a sale, specify the number of tokens or percentage of your position to sell.",
  };
  return "I need one more detail: " + fields.map(field => prompts[field] || field).join(" ");
}

export function validateResolvedTradeIntent(intent, asset) {
  if (!intent || intent.kind !== "prepare_trade" || intent.executionAllowed !== false) {
    return { valid: false, reason: "Only a non-executable prepare_trade intent can be resolved." };
  }
  if (!asset || !/^0x[a-fA-F0-9]{40}$/.test(String(asset.address || ""))) {
    return { valid: false, reason: "Asset must resolve to a verified token contract." };
  }
  if (Number(asset.chainId) !== 8453 || Number(intent.chainId) !== 8453) {
    return { valid: false, reason: "Only verified Base assets are supported in this initial flow." };
  }
  if (asset.tradable !== true) {
    return { valid: false, reason: "The asset is not verified as tradable." };
  }
  return { valid: true, asset: { address: asset.address.toLowerCase(), symbol: String(asset.symbol || "").toUpperCase(), chainId: 8453 } };
}
