import test from "node:test";
import assert from "node:assert/strict";
import { normalizeZeroExPrice } from "../lib/zeroex-quote.js";

function quote(tokenMetadata) {
  return {
    liquidityAvailable:true,
    sellToken:"0x0000000000000000000000000000000000000001",
    buyToken:"0x0000000000000000000000000000000000000002",
    sellAmount:"100",
    buyAmount:"200",
    minBuyAmount:"199",
    route:{fills:[{from:"0x0000000000000000000000000000000000000001",to:"0x0000000000000000000000000000000000000002",source:"Test",proportionBps:"10000"}]},
    tokenMetadata
  };
}
const requested={sellToken:"0x0000000000000000000000000000000000000001",buyToken:"0x0000000000000000000000000000000000000002",sellAmount:"100"};

test("missing transfer-tax fields remain unknown rather than becoming zero",()=>{
  const result=normalizeZeroExPrice(quote({buyToken:{},sellToken:{}}),requested);
  assert.equal(result.tokenMetadata.buyTaxBps,null);
  assert.equal(result.tokenMetadata.sellTaxBps,null);
});

test("explicit zero transfer taxes remain distinguishable from unknown",()=>{
  const result=normalizeZeroExPrice(quote({buyToken:{buyTaxBps:0},sellToken:{sellTaxBps:0}}),requested);
  assert.equal(result.tokenMetadata.buyTaxBps,"0");
  assert.equal(result.tokenMetadata.sellTaxBps,"0");
});

test("missing provider token-tax metadata remains unavailable",()=>{
  const result=normalizeZeroExPrice(quote(undefined),requested);
  assert.equal(result.tokenMetadata,null);
});
