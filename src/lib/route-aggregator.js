const INTEGER = /^[0-9]+$/;
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const MAX_UINT256 = (1n << 256n) - 1n;
function validUint256(value) { const text=String(value ?? ""); return text.length <= 78 && INTEGER.test(text) && BigInt(text) > 0n && BigInt(text) <= MAX_UINT256; }

function collectProviderFees(value, path = "provider", depth = 0, output = []) {
  if (value === null || value === undefined || value === false || value === 0 || value === "0" || value === "") return output;
  if (Array.isArray(value)) {
    if (value.length) output.push({ type:path, amount:"unknown", token:null });
    return output;
  }
  if (typeof value !== "object") {
    output.push({ type:path, amount:"unknown", token:null });
    return output;
  }
  if (depth > 3) {
    if (Object.keys(value).length) output.push({ type:path, amount:"unknown", token:null });
    return output;
  }
  const rawAmount = value.amount;
  const amount = String(rawAmount ?? "").trim();
  const token = String(value.token || "").toLowerCase();
  if (amount && amount !== "0") {
    output.push({ type:path, amount, token:ADDRESS.test(token)?token:null });
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === "amount" || key === "token" || child === null || child === undefined || child === false || child === 0 || child === "0" || child === "") continue;
    const childPath = path === "provider" ? key : path + "." + key;
    if (child && typeof child === "object") {
      collectProviderFees(child, childPath, depth + 1, output);
    } else if (/fee|amount/i.test(key)) {
      output.push({ type:childPath, amount:"unknown", token:null });
    }
  }
  return output;
}

export function normalizeRouteEconomics(quote, options = {}) {
  const networkFeeText = String(quote?.totalNetworkFeeWei ?? "");
  const networkFeeWei = networkFeeText.length <= 78 && INTEGER.test(networkFeeText) && BigInt(networkFeeText) > 0n
    ? String(quote.totalNetworkFeeWei) : null;
  const gasUsd = /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(String(quote?.estimatedGasUsd ?? ""))
    ? String(quote.estimatedGasUsd) : null;
  const providerFees = collectProviderFees(options.providerFees || quote?.fees || {});
  return {
    networkFee: networkFeeWei ? { amount:networkFeeWei, unit:"wei", asset:"ETH", source:quote.providerId || "provider" } : null,
    estimatedGasUsd:gasUsd,
    providerFees,
    outputAmount:String(quote?.buyAmount || ""),
    minimumOutputAmount:String(quote?.minBuyAmount || ""),
    outputToken:String(quote?.buyToken || "").toLowerCase(),
    netOutputComparable:false,
    comparisonLimitation:"Provider costs are retained in their original denominations. A verified output-token price and consistent fee valuation are required before calculating net output across providers."
  };
}

export function compareIndicativeRoutes(quotes) {
  const valid = (Array.isArray(quotes) ? quotes : [])
    .filter((quote) => quote && quote.quoteType === "indicative" && validUint256(quote.buyAmount) && validUint256(quote.minBuyAmount) && BigInt(quote.minBuyAmount) <= BigInt(quote.buyAmount))
    .slice(0, 10);
  if (valid.length > 1) {
    const first = valid[0];
    const consistent = valid.filter((quote) =>
      Number(quote.chainId) === Number(first.chainId) &&
      String(quote.sellToken).toLowerCase() === String(first.sellToken).toLowerCase() &&
      String(quote.buyToken).toLowerCase() === String(first.buyToken).toLowerCase() &&
      Boolean(quote.exactOutput) === Boolean(first.exactOutput) &&
      (first.exactOutput ? String(quote.buyAmount) === String(first.buyAmount) : String(quote.sellAmount) === String(first.sellAmount))
    );
    valid.splice(0, valid.length, ...consistent);
  }
  const netComparable=valid.length>0&&valid.every((quote)=>quote.routeEconomics?.netOutputComparable===true&&/^\d+$/.test(String(quote.routeEconomics.netOutputAmount||"")));
  return valid.sort((a, b) => {
    if (a.exactOutput && b.exactOutput) {
      const leftInput=BigInt(a.sellAmount), rightInput=BigInt(b.sellAmount);
      if(leftInput!==rightInput)return leftInput<rightInput?-1:1;
    }
    if(netComparable){const leftNet=BigInt(a.routeEconomics.netOutputAmount);const rightNet=BigInt(b.routeEconomics.netOutputAmount);if(leftNet!==rightNet)return leftNet>rightNet?-1:1;}
    const left = BigInt(a.buyAmount);
    const right = BigInt(b.buyAmount);
    if (left !== right) return left > right ? -1 : 1;
    const leftMin = BigInt(a.minBuyAmount);
    const rightMin = BigInt(b.minBuyAmount);
    return leftMin === rightMin ? String(a.provider).localeCompare(String(b.provider)) : leftMin > rightMin ? -1 : 1;
  });
}


export function buildRouteComparisonBasis({netComparable=false,coverageComplete=false}={}) {
  const coverageNote=coverageComplete
    ? ""
    : " One or more configured providers were unavailable; this comparison covers only providers that returned a price.";
  if(netComparable){
    return "Trade options are ranked by estimated amount after the Base network fee, using only providers that returned a price. For stock-linked tokens, the company reference price multiplied by the share amount is only a comparison value. It is not the price people are currently trading at. Some provider charges are not included because PPC cannot confirm how they are applied."+coverageNote+" This is not a guaranteed trade price.";
  }
  return "Trade options are ordered by the estimated amount shown by providers that returned a price. Some fees or prices could not be compared safely."+coverageNote+" This is not a guaranteed trade price.";
}

export function buildRouteSourceCoverage(configuredProviders, results) {
  const configured = Array.isArray(configuredProviders) ? configuredProviders : [];
  const settled = Array.isArray(results) ? results : [];
  const providers = settled.map((item) => ({
    id: String(item.id || ""),
    name: String(item.name || item.id || ""),
    status: item.status === "fulfilled" ? "quoted" : "unavailable",
    reason: item.status === "rejected" ? String(item.reason?.message || "Price estimate unavailable").slice(0, 180) : null,
  }));
  const quoted = providers.filter((item) => item.status === "quoted");
  return {
    configuredProviderCount: configured.length,
    queriedProviderCount: providers.length,
    successfulProviderCount: quoted.length,
    complete: providers.length > 0 && providers.every((item) => item.status === "quoted") && providers.length === configured.length,
    providers,
    comparisonBasis: "Trade options are ordered by the amount each provider estimates you will receive, then by the minimum amount. Network fees and provider charges are shown separately because PPC cannot yet compare every cost in the same currency. This is not a guaranteed trade price.",
  };
}

// Chainlink Base Mainnet ETH/USD and USDC/USD feed addresses are configurable via Worker env overrides.
// Reference directories: https://docs.chain.link/data-feeds/price-feeds/addresses?network=base
function decimalToScaled(value,scale=18) {
  const text=String(value??"").trim();
  if(text.length>80||!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text))return null;
  const [whole,fraction=""]=text.split(".");
  if(fraction.length>scale)return null;
  return BigInt(whole)*(10n**BigInt(scale))+BigInt((fraction+"0".repeat(scale)).slice(0,scale)||"0");
}
function ceilDiv(a,b){return (a+b-1n)/b;}
function usdAnswer18(feed){
  if(!feed||String(feed.answer||"").length>78||!INTEGER.test(String(feed.answer||""))||!Number.isInteger(feed.decimals)||feed.decimals<0||feed.decimals>18)return null;
  const answer=BigInt(feed.answer);
  if(answer<=0n)return null;
  return feed.decimals<=18?answer*(10n**BigInt(18-feed.decimals)):answer/(10n**BigInt(feed.decimals-18));
}
export function applyNetOutputEconomics(quote,reference) {
  const base=quote?.routeEconomics||normalizeRouteEconomics(quote);
  const unavailable=(reason)=>({...base,netOutputComparable:false,netOutputAmount:null,networkFeeUsd:null,netOutputReason:reason});
  if(base.providerFees.length)return unavailable("Provider fee treatment is not independently verified; fee amounts are not subtracted to avoid double counting.");
  let gasUsd18=null;
  if(base.estimatedGasUsd){gasUsd18=decimalToScaled(base.estimatedGasUsd,18);}
  else if(base.networkFee?.amount){
    const ethUsd18=usdAnswer18(reference?.ethUsd);
    if(ethUsd18===null)return unavailable("A fresh Chainlink ETH/USD reference is unavailable.");
    gasUsd18=ceilDiv(BigInt(base.networkFee.amount)*ethUsd18,10n**18n);
  }
  if(gasUsd18===null||gasUsd18<=0n)return unavailable("A positive, valid network gas cost is unavailable.");
  let outputUsd18=null;
  let priceSource="";
  let priceUpdatedAt=null;
  let outputDecimals=Number(reference?.outputDecimals);
  if(String(quote.buyToken).toLowerCase()===String(reference?.assetAddress||"").toLowerCase()){
    const nav=decimalToScaled(reference?.assetNavPrice,18);
    const multiplier=decimalToScaled(reference?.assetMultiplier,18);
    const updated=Date.parse(reference?.assetNavUpdatedAt||"");
    const age=Date.now()-updated;
    if(nav===null||multiplier===null||nav<=0n||multiplier<=0n||!Number.isFinite(updated)||age<0||age>86400000)return unavailable("The company reference price is missing or more than 24 hours old.");
    outputUsd18=nav*multiplier/(10n**18n);
    priceSource="Company reference price × share amount";
    priceUpdatedAt=new Date(updated).toISOString();
  } else if(String(quote.buyToken).toLowerCase()===String(reference?.usdcAddress||"").toLowerCase()){
    outputUsd18=usdAnswer18(reference?.usdcUsd);
    if(outputUsd18===null)return unavailable("A fresh Chainlink USDC/USD reference is unavailable.");
    priceSource="Chainlink USDC/USD";
    priceUpdatedAt=new Date(Number(reference.usdcUsd.updatedAt)*1000).toISOString();
  } else return unavailable("No verified USD reference is configured for the output token.");
  if(!Number.isInteger(outputDecimals)||outputDecimals<0||outputDecimals>36||outputUsd18===null||outputUsd18<=0n)return unavailable("Output-token decimals or price reference are invalid.");
  const costRaw=ceilDiv(gasUsd18*(10n**BigInt(outputDecimals)),outputUsd18);
  const gross=BigInt(base.outputAmount||"0");
  const net=gross>costRaw?gross-costRaw:0n;
  const usdText=(gasUsd18/(10n**10n)).toString()+"."+(gasUsd18%(10n**10n)).toString().padStart(10,"0").replace(/0+$/,"");
  return {...base,networkFeeUsd:usdText,networkFeeOutputAmount:costRaw.toString(),netOutputAmount:net.toString(),netOutputComparable:true,netOutputReason:null,priceReference:priceSource,priceReferenceUpdatedAt:priceUpdatedAt,outputDecimals,netOutputBasis:"Gross provider output less estimated network gas valued using a fresh reference price. Provider fees excluded where fee semantics are not independently verified."};
}
