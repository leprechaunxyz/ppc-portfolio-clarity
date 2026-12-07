const ACTIONS = [
  { side: "buy", pattern: /\b(?:buy|purchase)\b/i },
  { side: "sell", pattern: /\bsell\b/i },
  { side: "swap", pattern: /\b(?:swap|exchange)\b/i },
];

const NON_EXECUTION_QUESTIONS = /^\s*(?:should i|would you|could i|can i|do you think|is it (?:a good idea|wise|safe|time)|what if|how much|explain|tell me|compare|research|analy[sz]e|look into)\b/i;
const NEGATED_TRADE_REQUEST = /\b(?:do not|don't|never|won't|will not)\s+(?:want to\s+)?(?:buy|purchase|sell|swap|exchange)\b/i;
const TRADE_ACTION_CONTEXT = /\b(?:for me|execute|place|make|carry out|go ahead and|i want to|i'd like to|can you|could you|please|now)\b/i;

function cleanAssetQuery(value) {
  return String(value || "")
    .replace(/[.!?,;]+$/g, "")
    .replace(/\b(?:for me|please|now|using the best route|via the dex aggregator|using\s+(?:USDC|USDT|USDbC|WETH|ETH|DAI))\b.*$/i, "")
    .replace(/^(?:(?:the|my)\s+)?/i, "")
    .replace(/\s+(?:position|holding|shares?|stock|equity|token)$/i, "")
    .trim()
    .slice(0, 120);
}

function parseAmount(text, side) {
  const money = text.match(/(?:\$\s*([0-9]+(?:\.[0-9]+)?)|\b([0-9]+(?:\.[0-9]+)?)\s*(?:USD|USDC|USDT|USDbC)\b)/i);
  if (money) {
    const stablecoin = text.match(/\b(?:USDC|USDT|USDbC)\b/i)?.[0]?.toUpperCase();
    return { value: money[1] || money[2], denomination: money[1] ? "USD" : (stablecoin || "USD") };
  }
  const percent = text.match(/\b([0-9]+(?:\.[0-9]+)?)\s*%/);
  if (percent && side === "sell") return { value: percent[1], denomination: "PERCENT" };
  const units = text.match(/\b([0-9]+(?:\.[0-9]+)?)\s+(?:tokens?\s+of\s+)?([A-Z][A-Z0-9.]{1,11})\b/);
  if (units) return { value: units[1], denomination: units[2].toUpperCase() };
  return null;
}

function parseSpendToken(text, amount, context) {
  if (context.spendTokenOverride) return String(context.spendTokenOverride).trim().toUpperCase();
  const explicit = text.match(/\b(?:using|use|with|from|pay(?:ing)?\s+with)\s+(USDC|USDT|USDbC|WETH|ETH|DAI)\b/i);
  if (explicit) return explicit[1].toUpperCase();
  if (["USDC", "USDT", "USDBC"].includes(String(amount?.denomination || "").toUpperCase())) return String(amount.denomination).toUpperCase();
  return String(context.spendTokenSymbol || "").trim().toUpperCase();
}

function parseAssetQuery(text, selectedAsset, override) {
  if (override) return cleanAssetQuery(override);
  const explicit = text.match(/\b(?:of|into)\s+(?:the\s+)?(.+)$/i);
  if (explicit) {
    const query = cleanAssetQuery(explicit[1].replace(/\bworth\s*$/i, ""));
    if (query && !/^(?:it|this|that|these|those|position|holding)$/i.test(query)) return query;
  }
  if (selectedAsset?.name || selectedAsset?.symbol) {
    return String(selectedAsset.name || selectedAsset.symbol).slice(0, 120);
  }
  return "";
}

export function classifyAgentIntent(userText, context = {}) {
  const text = String(userText || "").trim();
  if (!text || NON_EXECUTION_QUESTIONS.test(text) || NEGATED_TRADE_REQUEST.test(text)) {
    return { kind: "research", explicitTradeIntent: false };
  }
  const action = ACTIONS.find(item => item.pattern.test(text));
  const imperative = /^(?:please\s+)?(?:buy|purchase|sell|swap|exchange)\b/i.test(text)
    || TRADE_ACTION_CONTEXT.test(text);
  if (!action || !imperative) return { kind: "research", explicitTradeIntent: false };

  const amount = context.amountOverride || parseAmount(text, action.side);
  const assetQuery = parseAssetQuery(text, context.selectedAsset, context.assetQueryOverride);
  const chainId = Number(context.chainId || 8453);
  const spendTokenSymbol = parseSpendToken(text, amount, context);
  const missingFields = [];

  if (!amount) missingFields.push("amount");
  if (!assetQuery) missingFields.push("asset");
  if (action.side === "buy" && !spendTokenSymbol) missingFields.push("spendToken");
  if (action.side === "buy" && spendTokenSymbol && spendTokenSymbol !== "USDC") missingFields.push("supportedSpendToken");
  if (action.side === "buy" && amount && !["USD", "USDC"].includes(amount.denomination)) missingFields.push("spendAmount");
  if (action.side === "sell" && (amount?.denomination === "USD" || amount?.denomination === "PERCENT")) missingFields.push("tokenAmountOrPercentage");
  if (action.side === "swap") missingFields.push("supportedAction");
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
    return { kind: "clarify", ...base, missingFields, clarification: buildClarification(missingFields) };
  }
  return { kind: "prepare_trade", ...base, executionAllowed: false };
}

export function classifyAgentIntentWithHistory(userText, history = [], context = {}) {
  const messages = Array.isArray(history) ? history : [];
  const lastAssistant = [...messages].reverse().find(item => item?.role === "assistant");
  const previousUser = [...messages].reverse().find(item => item?.role === "user");
  const reply = String(userText || "").trim();

  if (lastAssistant?.intentKind === "clarify" && previousUser?.content && reply) {
    const previous = classifyAgentIntent(previousUser.content, context);
    const pendingFields = Array.isArray(lastAssistant.intentMissingFields) && lastAssistant.intentMissingFields.length
      ? lastAssistant.intentMissingFields
      : (previous.missingFields || []);
    if (previous.kind === "clarify" || pendingFields.length) {
      const nextContext = { ...context };
      let resolved = false;
      const replyAmount = parseAmount(reply, previous.side);
      if (pendingFields.some(field => ["amount", "tokenAmountOrPercentage", "spendAmount", "swapInputToken"].includes(field)) && replyAmount) {
        nextContext.amountOverride = replyAmount;
        resolved = true;
      }
      const replyToken = reply.match(/^\s*(USDC|USDT|USDbC|WETH|ETH|DAI)\s*$/i)?.[1];
      if (pendingFields.some(field => ["spendToken", "supportedSpendToken"].includes(field)) && replyToken) {
        nextContext.spendTokenOverride = replyToken.toUpperCase();
        resolved = true;
      }
      if (pendingFields.includes("asset") && /^[A-Za-z0-9][A-Za-z0-9 .-]{1,80}$/.test(reply)) {
        nextContext.assetQueryOverride = reply;
        resolved = true;
      }
      if (resolved) return classifyAgentIntent(previous.userRequest || previousUser.content, nextContext);
    }
  }
  return classifyAgentIntent(reply, context);
}

function buildClarification(fields) {
  if (fields.includes("supportedChain")) return "PPC currently prepares trades on Base only. Would you like to continue on Base?";
  const prompts = {
    amount: "What exact amount would you like to trade?",
    asset: "Which tokenized stock do you mean?",
    spendToken: "Which Base token should be used to pay? The initial trading flow uses USDC.",
    supportedSpendToken: "The initial tokenized-stock trading flow supports USDC on Base only. Would you like to use USDC?",
    spendAmount: "For a buy, specify a USDC amount or a USD amount to spend using USDC.",
    tokenAmountOrPercentage: "Percentage-based and dollar-value sells are not available yet. Specify the exact number of stock-token units to sell.",
    supportedAction: "The initial trading flow supports buying or selling verified tokenized stocks against USDC, not arbitrary token swaps.",
  };
  return "I need one more detail: " + fields.map(field => prompts[field] || field).join(" ");
}

export function validateResolvedTradeIntent(intent, asset) {
  if (!intent || intent.kind !== "prepare_trade" || intent.executionAllowed !== false) {
    return { valid: false, reason: "Only a non-executable prepare_trade intent can be resolved." };
  }
  if (!["buy", "sell", "swap"].includes(intent.side)) return { valid: false, reason: "Trade side is not supported." };
  const amountValue = Number(intent.amount?.value);
  if (!Number.isFinite(amountValue) || amountValue <= 0) return { valid: false, reason: "Trade amount must be a positive finite number." };
  if (!asset || !/^0x[a-fA-F0-9]{40}$/.test(String(asset.address || ""))) return { valid: false, reason: "Asset must resolve to a verified token contract." };
  if (Number(asset.chainId) !== 8453 || Number(intent.chainId) !== 8453) return { valid: false, reason: "Only verified Base assets are supported in this initial flow." };
  if (asset.tradable !== true) return { valid: false, reason: "The asset is not verified as tradable." };
  return { valid: true, asset: { address: asset.address.toLowerCase(), symbol: String(asset.symbol || "").toUpperCase(), chainId: 8453 } };
}
