import test from "node:test";
import assert from "node:assert/strict";
import tradeQuoteHandler from "../api/trade-quote.js";
import { getRwaCounterpartyScreeningStatus } from "../lib/rwa-counterparty-screening.js";

const TOKEN = "0x1111111111111111111111111111111111111111";
const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bdA02913";
const WALLET = "0x2222222222222222222222222222222222222222";
const ENV_KEYS = ["ZERO_EX_API_KEY","RWA_ALLOWED_COUNTRIES","RWA_BLOCKED_COUNTRIES","RWA_ASSET_RULES"];

function withEnv(values, run) {
  const previous = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  return Promise.resolve().then(run).finally(() => {
    for (const key of ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
}

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key,value) { this.headers[key]=value; },
    status(code) { this.statusCode=code; return this; },
    json(value) { this.body=value; return this; },
  };
}

test("counterparty screening stays fail-closed until an approved adapter exists", () => {
  const result = getRwaCounterpartyScreeningStatus();
  assert.equal(result.configured,false);
  assert.equal(result.provider,null);
  assert.equal(result.code,"COUNTERPARTY_SCREENING_NOT_CONFIGURED");
  assert.deepEqual(result.requiredChecks,["person","beneficialOwner","sanctions","sourceWallet","destinationWallet"]);
});

test("routing and complete country rules cannot mark trading enabled without counterparty screening", async () => {
  await withEnv({
    ZERO_EX_API_KEY:"test-provider-key",
    RWA_ALLOWED_COUNTRIES:"GB",
    RWA_BLOCKED_COUNTRIES:"",
    RWA_ASSET_RULES:JSON.stringify({[TOKEN]:{allowedCountries:["GB"],excludedCountries:[]}}),
  }, async () => {
    const res=responseRecorder();
    await tradeQuoteHandler({method:"GET",headers:{}},res);
    assert.equal(res.statusCode,200);
    assert.equal(res.body.routingConfigured,true);
    assert.equal(res.body.eligibilityPolicyConfigured,true);
    assert.equal(res.body.counterpartyScreening.configured,false);
    assert.equal(res.body.tradingEnabled,false);
  });
});

test("firm quote requests stop before external provider or registry calls when screening is absent", async () => {
  await withEnv({ZERO_EX_API_KEY:"test-provider-key"}, async () => {
    const originalFetch=global.fetch;
    let fetchCalls=0;
    global.fetch=async () => { fetchCalls++; throw new Error("unexpected external request"); };
    try {
      const res=responseRecorder();
      await tradeQuoteHandler({
        method:"POST",
        headers:{"cf-ipcountry":"GB"},
        body:{
          mode:"firm",providerId:"0x",chainId:8453,sellToken:USDC,buyToken:TOKEN,
          sellAmount:"1000000",taker:WALLET,assetAddress:TOKEN,nonUsPersonAttested:true,
        },
      },res);
      assert.equal(res.statusCode,403);
      assert.equal(res.body.code,"COUNTERPARTY_SCREENING_NOT_CONFIGURED");
      assert.deepEqual(res.body.requiredChecks,["person","beneficialOwner","sanctions","sourceWallet","destinationWallet"]);
      assert.equal(fetchCalls,0);
    } finally {
      global.fetch=originalFetch;
    }
  });
});
