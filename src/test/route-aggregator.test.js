import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeUniswapIndicativeQuote, fetchUniswapIndicativeQuote } from "../lib/uniswap-quote.js";
import { compareIndicativeRoutes, buildRouteSourceCoverage, buildRouteComparisonBasis, normalizeRouteEconomics, applyNetOutputEconomics } from "../lib/route-aggregator.js";

const sellToken = "0x0000000000000000000000000000000000000001";
const buyToken = "0x0000000000000000000000000000000000000002";
const request = { sellToken, buyToken, sellAmount:"1000000", taker:"0x0000000000000000000000000000000000000003" };
const payload = {
  requestId:"uniswap-request-1",
  routing:"CLASSIC",
  isTokenApprovalApplicable:true,
  classicGasUseEstimateUSD:"0.08",
  quote:{
    chainId:8453,
    input:{token:sellToken,amount:"1000000"},
    output:{token:buyToken,amount:"200000000000000000",minimumAmount:"198000000000000000"},
    route:[{protocol:"V3"}]
  }
};

test("normalizes a Base Uniswap indicative quote without treating it as executable",()=>{
  const quote=normalizeUniswapIndicativeQuote(payload,request);
  assert.equal(quote.providerId,"uniswap");
  assert.equal(quote.chainId,8453);
  assert.equal(quote.sellAmount,"1000000");
  assert.equal(quote.buyAmount,"200000000000000000");
  assert.equal(quote.minBuyAmount,"198000000000000000");
  assert.equal(quote.minOutputShortfallBps,"100");
  assert.deepEqual(quote.route.sources,["V3"]);
  assert.equal(quote.executionSupported,false);
  assert.equal(quote.notExecutable,true);
});

test("rejects wrong chain, pair, amount, route type and invalid min output",()=>{
  assert.throws(()=>normalizeUniswapIndicativeQuote({...payload,quote:{...payload.quote,chainId:1}},request),/other than Base/);
  assert.throws(()=>normalizeUniswapIndicativeQuote({...payload,quote:{...payload.quote,chainId:0}},request),/other than Base/);
  assert.throws(()=>normalizeUniswapIndicativeQuote({...payload,quote:{...payload.quote,input:{...payload.quote.input,token:buyToken}}},request),/different token pair/);
  assert.throws(()=>normalizeUniswapIndicativeQuote({...payload,quote:{...payload.quote,input:{...payload.quote.input,amount:"2"}}},request),/changed the requested/);
  assert.throws(()=>normalizeUniswapIndicativeQuote({...payload,routing:"DUTCH_V2"},request),/unsupported route type/);
  assert.throws(()=>normalizeUniswapIndicativeQuote({...payload,quote:{...payload.quote,output:{...payload.quote.output,minimumAmount:"300000000000000000"}}},request),/minimum output above/);
});

test("orders indicative routes by quoted output without calling the winner best execution",()=>{
  const routes=compareIndicativeRoutes([
    {provider:"A",quoteType:"indicative",chainId:8453,sellToken,sellAmount:"100",buyToken,buyAmount:"100",minBuyAmount:"99"},
    {provider:"B",quoteType:"indicative",chainId:8453,sellToken,sellAmount:"100",buyToken,buyAmount:"120",minBuyAmount:"118"}
  ]);
  assert.deepEqual(routes.map(x=>x.provider),["B","A"]);
});

test("route coverage exposes unavailable providers and does not imply full comparison",()=>{
  const coverage=buildRouteSourceCoverage(["0x","uniswap"],[
    {id:"0x",name:"0x Swap API",status:"fulfilled"},
    {id:"uniswap",name:"Uniswap Trading API",status:"rejected",reason:new Error("timeout")}
  ]);
  assert.equal(coverage.successfulProviderCount,1);
  assert.equal(coverage.complete,false);
  assert.equal(coverage.providers[1].status,"unavailable");
});

test("Uniswap adapter keeps its API key server-side and requests Base-only indicative AMM quotes",async()=>{
  let captured;
  const result=await fetchUniswapIndicativeQuote({
    request,
    apiKey:"server-secret-test",
    fetchImpl:async(url,options)=>{
      captured={url,options};
      return {ok:true,json:async()=>payload};
    }
  });
  assert.equal(captured.url,"https://trade-api.gateway.uniswap.org/v1/quote");
  assert.equal(captured.options.headers["x-api-key"],"server-secret-test");
  const body=JSON.parse(captured.options.body);
  assert.equal(body.tokenInChainId,8453);
  assert.equal(body.tokenOutChainId,8453);
  assert.deepEqual(body.protocols,["V2","V3","V4"]);
  assert.equal(body.permitAmount,"EXACT");
  assert.equal(result.executionSupported,false);
});


test("Uniswap indicative quote requests are bounded by an abort timeout", async () => {
  const keepAlive = setTimeout(() => {}, 100);
  try {
    await assert.rejects(() => fetchUniswapIndicativeQuote({
      request,
      apiKey: "server-secret-test",
      timeoutMs: 10,
      fetchImpl: async (_url, options) => new Promise((resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
      }),
    }), /timeout/i);
  } finally {
    clearTimeout(keepAlive);
  }
});

test("route economics preserves native network fees, USD estimates and token-denominated provider fees without mixing units",()=>{
  const economics=normalizeRouteEconomics({providerId:"0x",provider:"0x Swap API",buyToken,sellToken,buyAmount:"200",minBuyAmount:"198",totalNetworkFeeWei:"180000000",fees:{integratorFee:{amount:"25",token:buyToken}}});
  assert.deepEqual(economics.networkFee,{amount:"180000000",unit:"wei",asset:"ETH",source:"0x"});
  assert.deepEqual(economics.providerFees,[{type:"integratorFee",amount:"25",token:buyToken}]);
  assert.equal(economics.netOutputComparable,false);
  const uni=normalizeRouteEconomics({providerId:"uniswap",buyToken,buyAmount:"200",minBuyAmount:"198",estimatedGasUsd:"0.08"});
  assert.equal(uni.estimatedGasUsd,"0.08");
  assert.equal(uni.networkFee,null);
});

test("route comparison excludes mismatched request economics and ranks minimum output on equal quotes",()=>{
  const routes=compareIndicativeRoutes([
    {provider:"A",quoteType:"indicative",chainId:8453,sellToken,buyToken,sellAmount:"100",buyAmount:"120",minBuyAmount:"118"},
    {provider:"B",quoteType:"indicative",chainId:8453,sellToken,buyToken,sellAmount:"100",buyAmount:"120",minBuyAmount:"119"},
    {provider:"wrong pair",quoteType:"indicative",chainId:8453,sellToken,buyToken:sellToken,sellAmount:"100",buyAmount:"999",minBuyAmount:"990"}
  ]);
  assert.deepEqual(routes.map(x=>x.provider),["B","A"]);
});

test("net output subtracts gas only with fresh reference pricing and verified fee semantics",()=>{
  const quote={providerId:"uniswap",sellToken,buyToken,sellAmount:"1000000",buyAmount:"200000000000000000",minBuyAmount:"198000000000000000",estimatedGasUsd:"0.08",routeEconomics:normalizeRouteEconomics({providerId:"uniswap",sellToken,buyToken,sellAmount:"1000000",buyAmount:"200000000000000000",minBuyAmount:"198000000000000000",estimatedGasUsd:"0.08"})};
  const result=applyNetOutputEconomics(quote,{assetAddress:buyToken,assetNavPrice:"100",assetMultiplier:"0.01",assetNavUpdatedAt:new Date().toISOString(),assetDecimals:18,outputDecimals:18});
  assert.equal(result.netOutputComparable,true);
  assert.equal(BigInt(result.netOutputAmount)<BigInt(quote.buyAmount),true);
  assert.equal(result.priceReference,"Company reference price × share amount");
  const stale=applyNetOutputEconomics(quote,{assetAddress:buyToken,assetNavPrice:"100",assetMultiplier:"0.01",assetNavUpdatedAt:"2020-01-01T00:00:00.000Z",assetDecimals:18,outputDecimals:18});
  assert.equal(stale.netOutputComparable,false);
  assert.match(stale.netOutputReason,/more than 24 hours old/);
});

test("does not rank tokenized-stock net output when issuer multiplier is missing",()=>{
  const quote={providerId:"uniswap",sellToken,buyToken,sellAmount:"1000000",buyAmount:"200000000000000000",minBuyAmount:"198000000000000000",estimatedGasUsd:"0.08",routeEconomics:normalizeRouteEconomics({providerId:"uniswap",sellToken,buyToken,sellAmount:"1000000",buyAmount:"200000000000000000",minBuyAmount:"198000000000000000",estimatedGasUsd:"0.08"})};
  const result=applyNetOutputEconomics(quote,{assetAddress:buyToken,assetNavPrice:"100",assetMultiplier:null,assetNavUpdatedAt:new Date().toISOString(),outputDecimals:18});
  assert.equal(result.netOutputComparable,false);
  assert.match(result.netOutputReason,/company reference price is missing/);
});

test("unknown provider fee denomination blocks net-output comparison",()=>{
  const economics=normalizeRouteEconomics({providerId:"0x",buyToken,sellToken,buyAmount:"200",minBuyAmount:"198",totalNetworkFeeWei:"180000000",fees:{integratorFee:{amount:"25"}}});
  assert.deepEqual(economics.providerFees,[{type:"integratorFee",amount:"25",token:null}]);
  const quote={providerId:"0x",sellToken,buyToken,sellAmount:"100",buyAmount:"200",minBuyAmount:"198",routeEconomics:economics};
  const result=applyNetOutputEconomics(quote,{assetAddress:buyToken,assetNavPrice:"100",assetMultiplier:"1",assetNavUpdatedAt:new Date().toISOString(),outputDecimals:18,ethUsd:{answer:"300000000000",decimals:8}});
  assert.equal(result.netOutputComparable,false);
  assert.match(result.netOutputReason,/Provider fee treatment is not independently verified/);
});

test("does not double-count provider fees when fee inclusion semantics are unknown",()=>{
  const quote={...payload,providerId:"0x",routeEconomics:normalizeRouteEconomics({...payload,providerId:"0x",fees:{integratorFee:{amount:"1",token:buyToken}}})};
  const result=applyNetOutputEconomics(quote,{assetAddress:buyToken,assetNavPrice:"100",assetMultiplier:"1",assetNavUpdatedAt:new Date().toISOString(),assetDecimals:18,outputDecimals:18,ethUsd:{answer:"300000000000",decimals:8}});
  assert.equal(result.netOutputComparable,false);
  assert.match(result.netOutputReason,/not independently verified/);
});

test("ranks routes by estimated net output only when every provider has comparable economics",()=>{
  const a={provider:"A",quoteType:"indicative",chainId:8453,sellToken,buyToken,sellAmount:"100",buyAmount:"200",minBuyAmount:"190",routeEconomics:{netOutputComparable:true,netOutputAmount:"180"}};
  const b={provider:"B",quoteType:"indicative",chainId:8453,sellToken,buyToken,sellAmount:"100",buyAmount:"195",minBuyAmount:"194",routeEconomics:{netOutputComparable:true,netOutputAmount:"188"}};
  assert.deepEqual(compareIndicativeRoutes([a,b]).map(x=>x.provider),["B","A"]);
  b.routeEconomics.netOutputComparable=false;
  assert.deepEqual(compareIndicativeRoutes([a,b]).map(x=>x.provider),["A","B"]);
});

test("trade quote API uses normalized Coinbase registry NAV fields for valuation",()=>{
  const source=readFileSync(new URL("../api/trade-quote.js",import.meta.url),"utf8");
  assert.match(source,/asset\.navUpdatedAt/);
  assert.match(source,/asset\.navPrice/);
  assert.doesNotMatch(source,/asset\.nav_price/);
});


test("firm quote exposes a local freshness cap without claiming provider-supplied expiry", async () => {
  const { normalizeZeroExFirmQuote, BASE_ALLOWANCE_HOLDER } = await import("../lib/zeroex-quote.js");
  const response = {
    liquidityAvailable:true,
    sellToken,
    buyToken,
    sellAmount:"100",
    buyAmount:"200",
    minBuyAmount:"199",
    route:{fills:[{from:sellToken,to:buyToken,source:"Uniswap",proportionBps:"10000"}]},
    issues:{balance:{actual:"100",expected:"100",token:sellToken}},
    tokenMetadata:{buyToken:{buyTaxBps:"0"},sellToken:{sellTaxBps:"0"}},
    allowanceTarget:BASE_ALLOWANCE_HOLDER,
    transaction:{to:BASE_ALLOWANCE_HOLDER,data:"0x1234",value:"0",gas:"250000",gasPrice:"1000000"},
    zid:"firm-quote-test"
  };
  const firm=normalizeZeroExFirmQuote(response,{sellToken,buyToken,sellAmount:"100"});
  assert.equal(firm.validityBasis,"PPC local freshness cap; provider response does not expose a verified expiry timestamp.");
  assert.ok(Date.parse(firm.issuedAt)>0);
  assert.ok(Date.parse(firm.expiresAt)>Date.parse(firm.issuedAt));
  assert.ok(Date.parse(firm.expiresAt)-Date.parse(firm.issuedAt)<=30050);
});


test("execution adapter registry labels only configured 0x as executable", async () => {
  const { listExecutionAdapters, bindFirmQuoteToExecutionAdapter } = await import("../lib/trade-execution-adapters.js");
  assert.deepEqual(listExecutionAdapters({ZERO_EX_API_KEY:"configured"}).map(item=>[item.id,item.configured]),[["0x",true]]);
  assert.deepEqual(listExecutionAdapters({}).map(item=>[item.id,item.configured]),[["0x",false]]);
});

test("firm quote binding pins provider, Base request, wallet, and verified AllowanceHolder target", async () => {
  const { bindFirmQuoteToExecutionAdapter } = await import("../lib/trade-execution-adapters.js");
  const spender="0x0000000000001ff3684f28c67538d4d072c22734";
  const request={chainId:8453,sellToken,buyToken,sellAmount:"100",taker:"0x0000000000000000000000000000000000000003"};
  const quote={quoteType:"firm",chainId:8453,sellToken,buyToken,sellAmount:"100",allowanceTarget:spender,transaction:{to:spender,data:"0x1234",value:"0"}};
  const bound=bindFirmQuoteToExecutionAdapter({quote,providerId:"0x",request,env:{ZERO_EX_API_KEY:"configured"}});
  assert.equal(bound.providerId,"0x");
  assert.equal(bound.executionAdapterId,"0x-allowance-holder");
  assert.equal(bound.executionBinding.taker,request.taker);
  assert.equal(bound.adapterCapabilities.userSignatureRequired,true);
  assert.equal(bound.adapterCapabilities.autonomousExecution,false);
  assert.throws(()=>bindFirmQuoteToExecutionAdapter({quote,providerId:"uniswap",request,env:{ZERO_EX_API_KEY:"configured"}}),/No configured, verified execution adapter/);
  assert.throws(()=>bindFirmQuoteToExecutionAdapter({quote,providerId:"0x",request:{...request,sellAmount:"101"},env:{ZERO_EX_API_KEY:"configured"}}),/does not match/);
  assert.throws(()=>bindFirmQuoteToExecutionAdapter({quote:{...quote,transaction:{...quote.transaction,to:buyToken}},providerId:"0x",request,env:{ZERO_EX_API_KEY:"configured"}}),/verified execution adapter/);
  assert.throws(()=>bindFirmQuoteToExecutionAdapter({quote,providerId:"0x",request,env:{}}),/No configured, verified execution adapter/);
});

test("trade route comparison discloses unavailable cross-provider price impact instead of inferring it from issuer NAV", () => {
  const source = readFileSync(new URL("../app/trade/page.js", import.meta.url), "utf8");
  assert.match(source, /Some services do not provide enough information to estimate how much the price may change during a trade/);
  assert.match(source, /PPC will not guess/);
});

test("trade route valuation identifies issuer NAV as a reference, not a DEX market price",()=>{
  const economics=readFileSync(new URL("../lib/route-aggregator.js",import.meta.url),"utf8");
  const ui=readFileSync(new URL("../app/trade/page.js",import.meta.url),"utf8");
  assert.match(economics,/the company reference price multiplied by the share amount is only a comparison value/);
  assert.match(ui,/quote\.valuationDisclosure&&<p/);
  assert.doesNotMatch(ui,/priceReference\?\.includes\("Coinbase"\)/);
});


test("route comparison basis explicitly limits partial provider coverage to successful responses",()=>{
  const partialNet=buildRouteComparisonBasis({netComparable:true,coverageComplete:false});
  assert.match(partialNet,/estimated amount after the Base network fee/);
  assert.match(partialNet,/only providers that returned a price/);
  assert.match(partialNet,/not a guaranteed trade price/);
  const completeNet=buildRouteComparisonBasis({netComparable:true,coverageComplete:true});
  assert.doesNotMatch(completeNet,/providers were unavailable/);
  const partialGross=buildRouteComparisonBasis({netComparable:false,coverageComplete:false});
  assert.match(partialGross,/estimated amount shown by providers that returned a price/);
  assert.match(partialGross,/comparison covers only providers that returned a price/);
});


test("issuer NAV disclosure is returned and rendered only for stock-output quotes", () => {
  const api = readFileSync(new URL("../api/trade-quote.js", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../app/trade/page.js", import.meta.url), "utf8");
  assert.match(api, /valuationDisclosure:quotes\.some\(item=>item\.buyToken===assetAddress\)\?ISSUER_NAV_DISCLOSURE:null/);
  assert.match(ui, /quote\.valuationDisclosure&&<p/);
});


test("rejects Uniswap token amounts above the EVM uint256 maximum", () => {
  const oversized = ((1n << 256n)).toString();
  assert.throws(() => normalizeUniswapIndicativeQuote({
    ...payload,
    quote: { ...payload.quote, output: { ...payload.quote.output, amount: oversized } }
  }, request), /valid input, output and minimum-output amounts/);
});

test("route comparison ignores provider outputs outside uint256", () => {
  const oversized = ((1n << 256n)).toString();
  const routes = compareIndicativeRoutes([
    { provider:"valid", quoteType:"indicative", chainId:8453, sellToken, buyToken, sellAmount:"100", buyAmount:"120", minBuyAmount:"118" },
    { provider:"oversized", quoteType:"indicative", chainId:8453, sellToken, buyToken, sellAmount:"100", buyAmount:oversized, minBuyAmount:"119" }
  ]);
  assert.deepEqual(routes.map(item => item.provider), ["valid"]);
});


test("rejects oversized provider and oracle numeric strings before BigInt conversion", () => {
  const huge = "9".repeat(1000);
  const quote = {
    providerId:"uniswap", sellToken, buyToken, sellAmount:"1000000",
    buyAmount:"200000000000000000", minBuyAmount:"198000000000000000",
    estimatedGasUsd:huge,
    routeEconomics:normalizeRouteEconomics({
      providerId:"uniswap", sellToken, buyToken, sellAmount:"1000000",
      buyAmount:"200000000000000000", minBuyAmount:"198000000000000000",
      estimatedGasUsd:huge,
    }),
  };
  const result = applyNetOutputEconomics(quote, {
    assetAddress:buyToken, assetNavPrice:"100", assetMultiplier:"1",
    assetNavUpdatedAt:new Date().toISOString(), outputDecimals:18,
  });
  assert.equal(result.netOutputComparable, false);
  assert.match(result.netOutputReason,/valid network gas cost is unavailable/);
  const oracle = applyNetOutputEconomics({
    ...quote,
    estimatedGasUsd:null,
    routeEconomics:normalizeRouteEconomics({
      providerId:"0x", sellToken, buyToken, buyAmount:"200",
      minBuyAmount:"198", totalNetworkFeeWei:"180000000",
    }),
  }, {
    assetAddress:buyToken, assetNavPrice:"100", assetMultiplier:"1",
    assetNavUpdatedAt:new Date().toISOString(), outputDecimals:18,
    ethUsd:{answer:huge,decimals:8},
  });
  assert.equal(oracle.netOutputComparable,false);
  assert.ok(oracle.netOutputReason.includes("fresh Chainlink ETH/USD reference is unavailable"));
});


test("does not claim comparable net output when gas or oracle prices are zero", () => {
  const gasZero = {
    providerId:"uniswap", sellToken, buyToken, sellAmount:"1000000",
    buyAmount:"200000000000000000", minBuyAmount:"198000000000000000",
    estimatedGasUsd:"0",
    routeEconomics:normalizeRouteEconomics({
      providerId:"uniswap", sellToken, buyToken, sellAmount:"1000000",
      buyAmount:"200000000000000000", minBuyAmount:"198000000000000000",
      estimatedGasUsd:"0",
    }),
  };
  const gasResult = applyNetOutputEconomics(gasZero, {
    assetAddress:buyToken, assetNavPrice:"100", assetMultiplier:"1",
    assetNavUpdatedAt:new Date().toISOString(), outputDecimals:18,
  });
  assert.equal(gasResult.netOutputComparable,false);
  assert.match(gasResult.netOutputReason,/positive, valid network gas cost/);

  const oracleResult = applyNetOutputEconomics({
    providerId:"0x", sellToken, buyToken, sellAmount:"1000000",
    buyAmount:"200000000000000000", minBuyAmount:"198000000000000000",
    routeEconomics:normalizeRouteEconomics({
      providerId:"0x", sellToken, buyToken, buyAmount:"200000000000000000",
      minBuyAmount:"198000000000000000", totalNetworkFeeWei:"180000000",
    }),
  }, {
    assetAddress:buyToken, assetNavPrice:"100", assetMultiplier:"1",
    assetNavUpdatedAt:new Date().toISOString(), outputDecimals:18,
    ethUsd:{answer:"0",decimals:8},
  });
  assert.equal(oracleResult.netOutputComparable,false);
  assert.ok(oracleResult.netOutputReason.includes("fresh Chainlink ETH/USD reference is unavailable"));
});


test("unknown array, deeply nested and scalar provider fee metadata blocks net-output ranking",()=>{
  const baseQuote={providerId:"uniswap",sellToken,buyToken,sellAmount:"1000000",buyAmount:"200000000000000000",minBuyAmount:"198000000000000000",estimatedGasUsd:"0.08"};
  const reference={assetAddress:buyToken,assetNavPrice:"100",assetMultiplier:"1",assetNavUpdatedAt:new Date().toISOString(),outputDecimals:18};
  const arrayFees=normalizeRouteEconomics({...baseQuote,fees:{integratorFee:[{amount:"25",token:buyToken}]}});
  assert.deepEqual(arrayFees.providerFees,[{type:"integratorFee",amount:"unknown",token:null}]);
  const arrayResult=applyNetOutputEconomics({...baseQuote,routeEconomics:arrayFees},reference);
  assert.equal(arrayResult.netOutputComparable,false);
  assert.match(arrayResult.netOutputReason,/Provider fee treatment is not independently verified/);

  const deepFees=normalizeRouteEconomics({...baseQuote,fees:{routing:{details:{metadata:{integratorFee:{amount:"25",token:buyToken}}}}}});
  assert.ok(deepFees.providerFees.some((fee)=>fee.amount==="unknown"));
  assert.equal(applyNetOutputEconomics({...baseQuote,routeEconomics:deepFees},reference).netOutputComparable,false);

  const scalarFees=normalizeRouteEconomics({...baseQuote,fees:"25"});
  assert.deepEqual(scalarFees.providerFees,[{type:"provider",amount:"unknown",token:null}]);
  assert.equal(applyNetOutputEconomics({...baseQuote,routeEconomics:scalarFees},reference).netOutputComparable,false);
});

test("collects multiple explicit fee amounts instead of stopping at the first one",()=>{
  const economics=normalizeRouteEconomics({
    providerId:"0x",buyToken,sellToken,buyAmount:"200",minBuyAmount:"198",
    fees:{
      integratorFee:{amount:"25",token:buyToken},
      gasSurcharge:{amount:"10",token:buyToken},
    },
  });
  assert.deepEqual(economics.providerFees,[
    {type:"integratorFee",amount:"25",token:buyToken},
    {type:"gasSurcharge",amount:"10",token:buyToken},
  ]);
});
