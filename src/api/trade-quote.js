import { fetchCoinbaseTokenRegistry } from "../lib/token-registry.js";
import { evaluateRegistryAssetForTrade } from "../lib/asset-trade-eligibility.js";
import { evaluateRwaEligibility, getRwaCountryFromRequest, isEligibilityPolicyConfigured } from "../lib/rwa-eligibility.js";
import { getRwaCounterpartyScreeningStatus } from "../lib/rwa-counterparty-screening.js";
import { BASE_ALLOWANCE_HOLDER, normalizeZeroExPrice, normalizeZeroExFirmQuote } from "../lib/zeroex-quote.js";
import { verifyZeroExSignedResponse } from "../lib/zeroex-signature.js";
import { fetchUniswapIndicativeQuote } from "../lib/uniswap-quote.js";
import { fetchUniswapApproval, fetchUniswapClassicQuote, fetchUniswapClassicSwap } from "../lib/uniswap-execution.js";
import { compareIndicativeRoutes, buildRouteSourceCoverage, buildRouteComparisonBasis, normalizeRouteEconomics, applyNetOutputEconomics } from "../lib/route-aggregator.js";
import { fetchBaseUsdReferences } from "../lib/chainlink-prices.js";
import { bindFirmQuoteToExecutionAdapter, listExecutionAdapters } from "../lib/trade-execution-adapters.js";

const BASE_CHAIN_ID = 8453;
const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bdA02913".toLowerCase();
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const INTEGER = /^[0-9]+$/;
const ISSUER_NAV_DISCLOSURE = "The company reference price multiplied by the share amount is only a comparison value. It is not the price people are currently trading at.";

export function buildExecutionReadiness({ routingConfigured, eligibilityPolicyConfigured, counterpartyScreening } = {}) {
  const checks = [
    {
      id: "firmQuoteProvider",
      label: "0x firm-quote provider",
      configured: routingConfigured === true,
      detail: routingConfigured === true
        ? "Configured. A fresh firm quote and exact transaction checks are still required for every trade."
        : "The 0x firm-quote adapter is not configured on the server.",
    },
    {
      id: "issuerEligibility",
      label: "Issuer and jurisdiction policy",
      configured: eligibilityPolicyConfigured === true,
      detail: eligibilityPolicyConfigured === true
        ? "At least one current owner-approved asset policy is present. The selected contract and detected jurisdiction are still checked separately for each request."
        : "No valid, current owner-approved issuer policy is configured. Each supported token needs a policy bound to its exact Base contract and permitted jurisdictions.",
    },
    {
      id: "counterpartyScreening",
      label: "Approved counterparty screening",
      configured: counterpartyScreening?.configured === true,
      detail: String(counterpartyScreening?.reason || "An owner-approved screening provider has not been configured."),
      requiredChecks: Array.isArray(counterpartyScreening?.requiredChecks) ? [...counterpartyScreening.requiredChecks] : [],
    },
  ];
  return { ready: checks.every(check => check.configured), checks, perTradeChecksRequired: true };
}

function policyStatus() {
  const eligibilityPolicyConfigured = isEligibilityPolicyConfigured(process.env);
  const routingConfigured = Boolean(process.env.ZERO_EX_API_KEY);
  const uniswapConfigured = Boolean(process.env.UNISWAP_API_KEY);
  const executionAdapters = listExecutionAdapters(process.env);
  const counterpartyScreening = getRwaCounterpartyScreeningStatus();
  const executionReadiness = buildExecutionReadiness({ routingConfigured, eligibilityPolicyConfigured, counterpartyScreening });
  return { routingConfigured, uniswapConfigured, quoteAggregationConfigured:routingConfigured || uniswapConfigured, eligibilityPolicyConfigured, counterpartyScreening, executionReadiness, tradingEnabled:executionReadiness.ready, uniswapExecutionAvailable:uniswapConfigured && eligibilityPolicyConfigured && counterpartyScreening.configured, executableProviders:executionAdapters.filter((adapter) => adapter.configured).map((adapter) => adapter.id), executionAdapters };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    return res.status(200).json({
      chainId: BASE_CHAIN_ID,
      providers:[{id:"0x",name:"0x Swap API",configured:Boolean(process.env.ZERO_EX_API_KEY),role:"indicative quotes and AllowanceHolder execution adapter"},{id:"uniswap",name:"Uniswap Trading API",configured:Boolean(process.env.UNISWAP_API_KEY),role:"independent Uniswap liquidity comparison and Classic execution adapter; compliance-gated"}],
      ...policyStatus(),
      supportedSpendTokens: [{ address: BASE_USDC, symbol: "USDC", decimals: 6 }],
    });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const body = req.body || {};
  const mode = String(body.mode || "price");
  if (!["price", "firm", "uniswap-approval", "uniswap-quote", "uniswap-swap"].includes(mode)) return res.status(400).json({ error: "Unsupported quote mode." });
  if (mode === "firm" && body.buyAmount) return res.status(400).json({ error:"Sell quotes target an exact USDC output. Firm execution for maximum-input quotes remains disabled until its allowance and execution adapter supports that bound." });
  if (mode.startsWith("uniswap-") && body.buyAmount) return res.status(400).json({ error:"Exact-output sell quotes are estimates only; Uniswap execution preparation is not enabled for this quote type." });
  if (mode === "firm" && String(body.providerId || "") !== "0x") return res.status(400).json({ error:"The selected quote source does not have a verified execution adapter. Select an explicitly execution-capable route before requesting a firm quote." });
  if (mode === "firm" && !process.env.ZERO_EX_API_KEY) return res.status(503).json({ error:"The selected 0x execution adapter is not configured. No provider-specific firm quote can be prepared." });
  if (mode.startsWith("uniswap-") && !process.env.UNISWAP_API_KEY) return res.status(503).json({ error:"The Uniswap Trading API is not configured. No Uniswap execution step can be prepared." });
  if (mode === "price" && !process.env.ZERO_EX_API_KEY && !process.env.UNISWAP_API_KEY) return res.status(503).json({ error:"No quote providers are configured. Add provider API keys as server-side Worker secrets." });
  const chainId = Number(body.chainId || BASE_CHAIN_ID);
  const sellToken = String(body.sellToken || "").toLowerCase();
  const buyToken = String(body.buyToken || "").toLowerCase();
  const sellAmount = String(body.sellAmount || "");
  const buyAmount = String(body.buyAmount || "");
  const exactOutput = Boolean(buyAmount);
  const taker = String(body.taker || "").toLowerCase();
  const assetAddress = String(body.assetAddress || "").toLowerCase();

  if (chainId !== BASE_CHAIN_ID || !ADDRESS.test(sellToken) || !ADDRESS.test(buyToken) || sellToken === buyToken || (!exactOutput && (!INTEGER.test(sellAmount) || sellAmount.length > 78 || BigInt(sellAmount) <= 0n || BigInt(sellAmount) > ((1n << 256n) - 1n))) || (exactOutput && (sellAmount || !INTEGER.test(buyAmount) || buyAmount.length > 78 || BigInt(buyAmount) <= 0n || BigInt(buyAmount) > ((1n << 256n) - 1n))) || !ADDRESS.test(taker)) {
    return res.status(400).json({ error: "A valid Base token pair, positive base-unit input or exact-output amount, and connected wallet address are required." });
  }
  if (![sellToken, buyToken].includes(assetAddress)) {
    return res.status(400).json({ error: "The tokenized-equity asset address must match one side of the requested pair." });
  }
  if (body.nonUsPersonAttested !== true) {
    return res.status(403).json({ error: "The issuer requires eligible non-U.S.-person status. Confirm the required eligibility attestation before requesting a trade route." });
  }
  if (["firm", "uniswap-approval", "uniswap-quote", "uniswap-swap"].includes(mode)) {
    const screening = getRwaCounterpartyScreeningStatus();
    if (!screening.configured) return res.status(403).json({ error: screening.reason, code: screening.code, requiredChecks: screening.requiredChecks });
  }

  try {
    const registry = await fetchCoinbaseTokenRegistry();
    if (registry.paginationComplete !== true) {
      return res.status(503).json({ error:"The issuer token registry could not be read completely. Trading is disabled until a complete registry snapshot is available." });
    }
    const asset = registry.tokens.find((token) => token.address === assetAddress);
    if (!asset) return res.status(403).json({ error: "This token is not present in the verified Coinbase Base tokenized-stock registry." });
    const registryEligibility = evaluateRegistryAssetForTrade(asset);
    if (!registryEligibility.allowed) {
      return res.status(403).json({ error:registryEligibility.reason, code:registryEligibility.code });
    }

    const paymentToken = sellToken === assetAddress ? buyToken : sellToken;
    if (paymentToken !== BASE_USDC) {
      return res.status(400).json({ error: "The initial Base trading route supports native USDC as the payment asset." });
    }

    const eligibility = evaluateRwaEligibility({
      countryHeader: getRwaCountryFromRequest(req.headers),
      assetAddress,
      env: process.env,
    });
    if (!eligibility.allowed) {
      return res.status(403).json({ error: eligibility.reason, code: eligibility.code });
    }

    if (mode === "uniswap-approval") {
      const approval = await fetchUniswapApproval({
        request:{walletAddress:taker,token:sellToken,amount:sellAmount,tokenOut:buyToken,chainId:BASE_CHAIN_ID},
        apiKey:process.env.UNISWAP_API_KEY,
      });
      return res.status(200).json({approval,providerId:"uniswap",asset:{address:asset.address,symbol:asset.symbol,name:asset.name,decimals:asset.decimals},eligibility:{allowed:true,country:eligibility.country}});
    }

    if (mode === "uniswap-quote") {
      const uniswapQuote = await fetchUniswapClassicQuote({
        request:{sellToken,buyToken,sellAmount,taker},
        apiKey:process.env.UNISWAP_API_KEY,
      });
      return res.status(200).json({uniswapQuote,providerId:"uniswap",asset:{address:asset.address,symbol:asset.symbol,name:asset.name,decimals:asset.decimals},eligibility:{allowed:true,country:eligibility.country}});
    }

    if (mode === "uniswap-swap") {
      const uniswapTransaction = await fetchUniswapClassicSwap({
        quoteState:body.quoteState,
        signature:body.signature,
        request:{sellToken,buyToken,sellAmount,taker},
        apiKey:process.env.UNISWAP_API_KEY,
      });
      return res.status(200).json({uniswapTransaction,providerId:"uniswap",asset:{address:asset.address,symbol:asset.symbol,name:asset.name,decimals:asset.decimals},eligibility:{allowed:true,country:eligibility.country}});
    }

    if (mode === "price") {
      const configuredProviders = [...(process.env.ZERO_EX_API_KEY ? ["0x"] : []), ...(process.env.UNISWAP_API_KEY ? ["uniswap"] : [])];
      const jobs = [];
      if (process.env.ZERO_EX_API_KEY) jobs.push((async () => {
        const params = new URLSearchParams({chainId:String(BASE_CHAIN_ID),sellToken,buyToken,...(exactOutput?{buyAmount}:{sellAmount}),taker,slippagePpm:"10000"});
        const providerUrl = "https://api.0x.org/swap/allowance-holder/price?" + params.toString();
        const response = await fetch(providerUrl,{headers:{"0x-api-key":process.env.ZERO_EX_API_KEY,"0x-version":"v2",accept:"application/json","accept-signature":"sig=()"},cache:"no-store",signal:AbortSignal.timeout(8000)});
        const raw = new Uint8Array(await response.arrayBuffer());
        let payload = {};
        if (raw.length) { try { payload = JSON.parse(new TextDecoder().decode(raw)); } catch {} }
        if (!response.ok) throw new Error("0x quote failed (" + response.status + "): " + String(payload.reason || payload.message || "Provider request failed").slice(0,160));
        await verifyZeroExSignedResponse({requestUrl:providerUrl,method:"GET",status:response.status,headers:response.headers,body:raw});
        return {id:"0x",name:"0x Swap API",quote:{...normalizeZeroExPrice(payload,{sellToken,buyToken,...(exactOutput?{buyAmount}:{sellAmount})}),providerId:"0x",executionSupported:!exactOutput}};
      })());
      if (process.env.UNISWAP_API_KEY) jobs.push((async () => ({id:"uniswap",name:"Uniswap Trading API",quote:await fetchUniswapIndicativeQuote({request:{sellToken,buyToken,...(exactOutput?{buyAmount}:{sellAmount}),taker},apiKey:process.env.UNISWAP_API_KEY})}))());
      const settled = await Promise.allSettled(jobs);
      const providerResults = settled.map((result,index) => result.status === "fulfilled" ? {id:result.value.id,name:result.value.name,status:"fulfilled",value:result.value.quote} : {id:configuredProviders[index],name:configuredProviders[index],status:"rejected",reason:result.reason});
      let usdReferences=null;
      try { usdReferences=await fetchBaseUsdReferences({env:process.env}); } catch {}
      const assetNavDate=asset.navUpdatedAt?Date.parse(asset.navUpdatedAt):NaN;
      const assetNavFresh=Number.isFinite(assetNavDate)&&Date.now()-assetNavDate>=0&&Date.now()-assetNavDate<=86400000;
      const quotes = compareIndicativeRoutes(providerResults.filter(item => item.status === "fulfilled").map(item => {
        const quote={...item.value,routeEconomics:normalizeRouteEconomics(item.value)};
        return {...quote,routeEconomics:applyNetOutputEconomics(quote,{
          ethUsd:usdReferences?.ethUsd,usdcUsd:usdReferences?.usdcUsd,
          assetAddress,assetNavPrice:assetNavFresh?asset.navPrice:null,
          assetNavUpdatedAt:asset.navUpdatedAt,assetMultiplier:asset.multiplier,
          assetDecimals:Number(asset.decimals),outputDecimals:quote.buyToken===assetAddress?Number(asset.decimals):6,
          usdcAddress:BASE_USDC
        })};
      }));
      const sourceCoverage = buildRouteSourceCoverage(configuredProviders,providerResults);
      const netComparable=quotes.length>0&&quotes.every(item=>item.routeEconomics?.netOutputComparable===true);
      sourceCoverage.comparisonBasis=buildRouteComparisonBasis({netComparable,coverageComplete:sourceCoverage.complete});
      if (!quotes.length) return res.status(502).json({error:"No configured liquidity provider returned a valid Base quote.",sourceCoverage});
      return res.status(200).json({quote:quotes[0],providerQuotes:quotes,sourceCoverage,asset:{address:asset.address,symbol:asset.symbol,name:asset.name,decimals:asset.decimals},paymentToken:{address:BASE_USDC,symbol:"USDC",decimals:6},eligibility:{allowed:true,country:eligibility.country},valuationDisclosure:quotes.some(item=>item.buyToken===assetAddress)?ISSUER_NAV_DISCLOSURE:null,executionProvider:"0x",bestExecutionClaim:false});
    }

    const params = new URLSearchParams({ chainId: String(BASE_CHAIN_ID), sellToken, buyToken, ...(exactOutput ? { buyAmount } : { sellAmount }), taker, slippagePpm: "10000" });
    const endpoint = "quote";
    const providerUrl = "https://api.0x.org/swap/allowance-holder/" + endpoint + "?" + params.toString();
    const providerResponse = await fetch(providerUrl, {
      headers: { "0x-api-key": process.env.ZERO_EX_API_KEY, "0x-version": "v2", accept: "application/json", "accept-signature": "sig=()" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const providerBody = new Uint8Array(await providerResponse.arrayBuffer());
    let providerPayload = {};
    if (providerBody.length) {
      try { providerPayload = JSON.parse(new TextDecoder().decode(providerBody)); } catch {}
    }
    if (!providerResponse.ok) {
      return res.status(502).json({ error: "The DEX routing provider could not return a " + (mode === "firm" ? "firm quote" : "price") + ".", providerStatus: providerResponse.status, providerMessage: String(providerPayload.reason || providerPayload.message || "Provider request failed").slice(0, 240) });
    }
    await verifyZeroExSignedResponse({
      requestUrl: providerUrl,
      method: "GET",
      status: providerResponse.status,
      headers: providerResponse.headers,
      body: providerBody,
    });

    if (mode === "firm" && providerPayload.issues?.allowance) {
      const target = String(providerPayload.allowanceTarget || "").toLowerCase();
      const spender = String(providerPayload.issues.allowance.spender || "").toLowerCase();
      if (!ADDRESS.test(target) || spender !== target || target !== BASE_ALLOWANCE_HOLDER) {
        return res.status(502).json({ error: "The provider allowance spender did not match the official Base AllowanceHolder." });
      }
      return res.status(409).json({
        error: "The exact token allowance is still required before a firm quote can be prepared.",
        approvalRequired: true,
        approvalSpender: target,
        approvalAmount: sellAmount,
        sellToken,
      });
    }

    if (mode === "firm") {
      const normalizedFirmQuote = normalizeZeroExFirmQuote(providerPayload, { sellToken, buyToken, sellAmount });
      const firmQuote = bindFirmQuoteToExecutionAdapter({ quote:normalizedFirmQuote, providerId:"0x", request:{chainId,sellToken,buyToken,sellAmount,taker}, env:process.env });
      return res.status(200).json({
        firmQuote,
        asset: { address: asset.address, symbol: asset.symbol, name: asset.name, decimals: asset.decimals },
        paymentToken: { address: BASE_USDC, symbol: "USDC", decimals: 6 },
        eligibility: { allowed: true, country: eligibility.country },
        sourceCoverage: { providerCount: 1, providers: ["0x Swap API"], routeSources: firmQuote.route.sources },
      });
    }

    const quote = normalizeZeroExPrice(providerPayload, { sellToken, buyToken, ...(exactOutput ? { buyAmount } : { sellAmount }) });
    return res.status(200).json({
      quote,
      asset: { address: asset.address, symbol: asset.symbol, name: asset.name, decimals: asset.decimals },
      paymentToken: { address: BASE_USDC, symbol: "USDC", decimals: 6 },
      eligibility: { allowed: true, country: eligibility.country },
      sourceCoverage: { providerCount: 1, providers: ["0x Swap API"], routeSources: quote.route.sources },
    });
  } catch (error) {
    return res.status(502).json({ error: error?.message || "Could not prepare the DEX quote." });
  }
}
