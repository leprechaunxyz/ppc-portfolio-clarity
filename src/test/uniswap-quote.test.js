import test from "node:test";
import assert from "node:assert/strict";
import { fetchUniswapIndicativeQuote } from "../lib/uniswap-quote.js";

const sellToken = "0x0000000000000000000000000000000000000001";
const buyToken = "0x0000000000000000000000000000000000000002";
const taker = "0x0000000000000000000000000000000000000003";

test("requests an exact USDC output for a sell quote and derives the required stock input", async () => {
  let requestBody;
  const quote = await fetchUniswapIndicativeQuote({
    request:{ sellToken, buyToken, buyAmount:"5000000000", taker },
    apiKey:"test-key",
    fetchImpl:async (_url, options) => {
      requestBody = JSON.parse(options.body);
      return new Response(JSON.stringify({
        routing:"CLASSIC",
        quote:{
          chainId:8453,
          input:{token:sellToken,amount:"125000000000000000",chainId:8453},
          output:{token:buyToken,amount:"5000000000",minimumAmount:"5000000000",recipient:taker,chainId:8453},
          route:[{protocol:"Uniswap V3"}]
        },
        isTokenApprovalApplicable:true,
        requestId:"exact-output-test"
      }),{status:200,headers:{"content-type":"application/json"}});
    }
  });
  assert.equal(requestBody.type,"EXACT_OUTPUT");
  assert.equal(requestBody.amount,"5000000000");
  assert.equal(quote.exactOutput,true);
  assert.equal(quote.buyAmount,"5000000000");
  assert.equal(quote.minBuyAmount,"5000000000");
  assert.equal(quote.sellAmount,"125000000000000000");
  assert.equal(quote.maxSellAmount,"125000000000000000");
  assert.equal(quote.executionSupported,false);
});

test("rejects an exact-output response that changes the requested USDC target", async () => {
  await assert.rejects(fetchUniswapIndicativeQuote({
    request:{sellToken,buyToken,buyAmount:"5000000000",taker},
    apiKey:"test-key",
    fetchImpl:async () => new Response(JSON.stringify({
      routing:"CLASSIC",
      quote:{
        chainId:8453,
        input:{token:sellToken,amount:"100000000000000000",chainId:8453},
        output:{token:buyToken,amount:"4999999999",minimumAmount:"4999999999",recipient:taker,chainId:8453}
      }
    }),{status:200,headers:{"content-type":"application/json"}})
  }),/exact requested USDC output/);
});
