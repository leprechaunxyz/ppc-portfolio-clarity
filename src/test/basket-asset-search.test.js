import test from "node:test";
import assert from "node:assert/strict";
import { filterBasketAssets } from "../lib/basket-asset-search.js";

const assets=[
 {name:"Apple Inc.",symbol:"AAPL",address:"0x1"},
 {name:"NVIDIA Corporation",symbol:"NVDA",address:"0x2"},
 {name:"Amazon.com, Inc.",symbol:"AMZN",address:"0x3"},
];

test("returns the full registry for an empty or whitespace-only query",()=>{
 assert.equal(filterBasketAssets(assets,""),assets);
 assert.equal(filterBasketAssets(assets,"   ").length,3);
});
test("filters company names and tickers case-insensitively",()=>{
 assert.deepEqual(filterBasketAssets(assets,"nvidia").map(x=>x.symbol),["NVDA"]);
 assert.deepEqual(filterBasketAssets(assets,"aApL").map(x=>x.name),["Apple Inc."]);
});
test("trims the search query and preserves registry order",()=>{
 assert.deepEqual(filterBasketAssets(assets,"  inc  ").map(x=>x.symbol),["AAPL","AMZN"]);
});
test("returns an empty list for no matches and handles malformed input",()=>{
 assert.deepEqual(filterBasketAssets(assets,"not a company"),[]);
 assert.deepEqual(filterBasketAssets(null,"apple"),[]);
 assert.deepEqual(filterBasketAssets([{name:null,symbol:null}],""),[{name:null,symbol:null}]);
});
