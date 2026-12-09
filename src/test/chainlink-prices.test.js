import test from "node:test";
import assert from "node:assert/strict";
import { fetchBaseUsdReferences } from "../lib/chainlink-prices.js";

const feedData=(answer,updatedAt,round=10)=>"0x"+[round,answer,updatedAt,updatedAt,round].map(v=>BigInt(v).toString(16).padStart(64,"0")).join("");
test("reads Base Chainlink ETH/USD and USDC/USD with onchain decimals and freshness",async()=>{
  const calls=[];
  const now=2000000000;
  const result=await fetchBaseUsdReferences({nowSeconds:now,rpcUrls:["https://rpc.test"],fetchImpl:async(url,options)=>{
    const body=JSON.parse(options.body);calls.push(body.params[0]);
    const isEth=body.params[0].to=== "0x71041dddad3595f9ced3dccfbe3d1f4b0a16bb70";
    const data=body.params[0].data;
    if(data==="0x313ce567")return {ok:true,json:async()=>({result:"0x8"})};
    return {ok:true,json:async()=>({result:feedData(isEth?"300000000000":"100000000",now-60)})};
  }});
  assert.equal(result.ethUsd.answer,"300000000000");
  assert.equal(result.usdcUsd.answer,"100000000");
  assert.equal(result.ethUsd.decimals,8);
  assert.equal(calls.length,4);
});
test("fails closed on stale Chainlink feeds",async()=>{
  await assert.rejects(()=>fetchBaseUsdReferences({nowSeconds:2000000000,rpcUrls:["https://rpc.test"],fetchImpl:async(url,options)=>{
    const body=JSON.parse(options.body);const data=body.params[0].data;
    if(data==="0x313ce567")return {ok:true,json:async()=>({result:"0x8"})};
    return {ok:true,json:async()=>({result:feedData("300000000000",1999990000)})};
  }}),/stale/);
});

test("rejects negative signed Chainlink answers",async()=>{
  const negative=(1n<<256n)-1n;
  await assert.rejects(()=>fetchBaseUsdReferences({nowSeconds:2000000000,rpcUrls:["https://rpc.test"],fetchImpl:async(url,options)=>{
    const body=JSON.parse(options.body);const data=body.params[0].data;
    if(data==="0x313ce567")return {ok:true,json:async()=>({result:"0x8"})};
    return {ok:true,json:async()=>({result:feedData(negative,1999999990)})};
  }}),/invalid answer or round/);
});


test("rejects future-dated Chainlink observations instead of treating them as fresh",async()=>{
  await assert.rejects(()=>fetchBaseUsdReferences({nowSeconds:2000000000,rpcUrls:["https://rpc.test"],fetchImpl:async(_url,options)=>{
    const body=JSON.parse(options.body);const data=body.params[0].data;
    if(data==="0x313ce567")return {ok:true,json:async()=>({result:"0x8"})};
    return {ok:true,json:async()=>({result:feedData("300000000000",2000000001)})};
  }}),/stale/);
});

test("rejects a Chainlink round whose answeredInRound is behind roundId",async()=>{
  const inconsistent="0x"+[12,"300000000000",1999999990,1999999990,11].map(v=>BigInt(v).toString(16).padStart(64,"0")).join("");
  await assert.rejects(()=>fetchBaseUsdReferences({nowSeconds:2000000000,rpcUrls:["https://rpc.test"],fetchImpl:async(_url,options)=>{
    const body=JSON.parse(options.body);const data=body.params[0].data;
    if(data==="0x313ce567")return {ok:true,json:async()=>({result:"0x8"})};
    return {ok:true,json:async()=>({result:inconsistent})};
  }}),/invalid answer or round/);
});

test("rejects unsupported Chainlink decimal precision",async()=>{
  await assert.rejects(()=>fetchBaseUsdReferences({nowSeconds:2000000000,rpcUrls:["https://rpc.test"],fetchImpl:async(_url,options)=>{
    const body=JSON.parse(options.body);const data=body.params[0].data;
    if(data==="0x313ce567")return {ok:true,json:async()=>({result:"0x13"})};
    return {ok:true,json:async()=>({result:feedData("300000000000",1999999990)})};
  }}),/invalid answer or round/);
});

test("falls back to the next Base RPC endpoint when the first endpoint is unavailable",async()=>{
  const calls=[];
  const now=2000000000;
  const result=await fetchBaseUsdReferences({nowSeconds:now,rpcUrls:["https://rpc-one.test","https://rpc-two.test"],fetchImpl:async(url,options)=>{
    calls.push(url);
    if(url==="https://rpc-one.test")throw new Error("connection refused");
    const body=JSON.parse(options.body);const data=body.params[0].data;
    if(data==="0x313ce567")return {ok:true,json:async()=>({result:"0x8"})};
    const isEth=body.params[0].to==="0x71041dddad3595f9ced3dccfbe3d1f4b0a16bb70";
    return {ok:true,json:async()=>({result:feedData(isEth?"300000000000":"100000000",now-60)})};
  }});
  assert.equal(result.chainId,8453);
  assert.equal(result.ethUsd.answer,"300000000000");
  assert.equal(result.usdcUsd.answer,"100000000");
  assert.equal(calls.includes("https://rpc-two.test"),true);
});

test("rejects truncated latestRoundData responses",async()=>{
  await assert.rejects(()=>fetchBaseUsdReferences({nowSeconds:2000000000,rpcUrls:["https://rpc.test"],fetchImpl:async(_url,options)=>{
    const body=JSON.parse(options.body);const data=body.params[0].data;
    if(data==="0x313ce567")return {ok:true,json:async()=>({result:"0x8"})};
    return {ok:true,json:async()=>({result:"0x1234"})};
  }}),/truncated/);
});
