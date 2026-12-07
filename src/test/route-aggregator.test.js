import test from "node:test";
import assert from "node:assert/strict";
import { normalizeUniswapIndicativeQuote, fetchUniswapIndicativeQuote } from "../lib/uniswap-quote.js";
import { compareIndicativeRoutes, buildRouteSourceCoverage } from "../lib/route-aggregator.js";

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
    {provider:"A",quoteType:"indicative",buyAmount:"100",minBuyAmount:"99"},
    {provider:"B",quoteType:"indicative",buyAmount:"120",minBuyAmount:"118"}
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
