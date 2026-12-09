import test from "node:test";
import assert from "node:assert/strict";
import { buildWalletCurrentAllocation } from "../lib/basket-wallet-import.js";

const a="0x1111111111111111111111111111111111111111";
const b="0x2222222222222222222222222222222222222222";

test("uses recent DEX prices first and converts token balances into current weights",()=>{
 const result=buildWalletCurrentAllocation({
  holdings:[{address:a,symbol:"AAA",balance:2,referenceValue:100},{address:b,symbol:"BBB",balance:1,referenceValue:50}],
  marketPairs:[{address:a,priceUsd:20,liquidityUsd:1000},{address:b,priceUsd:10,liquidityUsd:500}]
 });
 assert.equal(result.totalValue,50);
 assert.equal(result.weights[a],80);
 assert.equal(result.weights[b],20);
 assert.equal(result.dexPricedCount,2);
 assert.equal(result.referencePricedCount,0);
});
test("falls back to fresh issuer reference values when a DEX price is unavailable",()=>{
 const result=buildWalletCurrentAllocation({holdings:[{address:a,symbol:"AAA",balance:2,referenceValue:80}],marketPairs:[]});
 assert.equal(result.totalValue,80);
 assert.equal(result.weights[a],100);
 assert.equal(result.referencePricedCount,1);
});
test("falls back to issuer reference value when a DEX pair has no usable liquidity",()=>{
 const result=buildWalletCurrentAllocation({holdings:[{address:a,symbol:"AAA",balance:2,referenceValue:80}],marketPairs:[{address:a,priceUsd:20,liquidityUsd:null}]});
 assert.equal(result.totalValue,80);
 assert.equal(result.referencePricedCount,1);
 assert.equal(result.dexPricedCount,0);
});
test("rejects a partial import when any holding has no usable price",()=>{
 assert.throws(()=>buildWalletCurrentAllocation({holdings:[{address:a,symbol:"AAA",balance:2,referenceValue:80},{address:b,symbol:"BBB",balance:1,referenceValue:null}],marketPairs:[]}),/did not import partial/);
});
test("rejects duplicate holdings and invalid contract addresses",()=>{
 assert.throws(()=>buildWalletCurrentAllocation({holdings:[{address:a,balance:1,referenceValue:10},{address:a,balance:2,referenceValue:20}]}),/duplicate/);
 assert.throws(()=>buildWalletCurrentAllocation({holdings:[{address:"not-an-address",balance:1,referenceValue:10}]}),/verified Base contract address/);
});
test("rejects empty portfolios and invalid balances",()=>{
 assert.throws(()=>buildWalletCurrentAllocation({holdings:[]}),/No supported holdings/);
 assert.throws(()=>buildWalletCurrentAllocation({holdings:[{address:a,balance:0,referenceValue:10}]}),/invalid token balance/);
});
test("normalizes imported weights to exactly 100 percent",()=>{
 const result=buildWalletCurrentAllocation({holdings:[{address:a,balance:1,referenceValue:1},{address:b,balance:1,referenceValue:1},{address:"0x3333333333333333333333333333333333333333",balance:1,referenceValue:1}]});
 assert.equal(Object.values(result.weights).reduce((sum,value)=>sum+value,0),100);
});
