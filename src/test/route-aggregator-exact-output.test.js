import test from "node:test";
import assert from "node:assert/strict";
import { compareIndicativeRoutes } from "../lib/route-aggregator.js";

const sellToken = "0x0000000000000000000000000000000000000001";
const buyToken = "0x0000000000000000000000000000000000000002";

test("compares exact-output sell routes only for the same USDC target and ranks the lower maximum stock input first", () => {
  const route = (provider, sellAmount, buyAmount = "5000000000") => ({
    provider,
    quoteType:"indicative",
    chainId:8453,
    sellToken,
    buyToken,
    sellAmount,
    maxSellAmount:sellAmount,
    buyAmount,
    minBuyAmount:buyAmount,
    exactOutput:true
  });
  const compared = compareIndicativeRoutes([
    route("0x","150000000000000000"),
    route("Uniswap","140000000000000000"),
    route("Different target","130000000000000000","4000000000")
  ]);
  assert.deepEqual(compared.map(item=>item.provider),["Uniswap","0x"]);
  assert.ok(compared.every(item=>item.buyAmount==="5000000000"));
});
