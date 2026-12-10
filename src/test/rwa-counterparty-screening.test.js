import test from "node:test";
import assert from "node:assert/strict";
import tradeQuoteHandler from "../api/trade-quote.js";
import { getRwaCounterpartyScreeningStatus, evaluateRwaCounterpartyScreeningResult, runRwaCounterpartyScreening } from "../lib/rwa-counterparty-screening.js";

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

function makeAssetPolicy(assetAddress) {
  const now = Date.now();
  return {
    version: 1,
    policyId: "policy-test-1",
    issuerId: "issuer-test-1",
    assetAddress,
    chainId: 8453,
    status: "active",
    allowedCountries: ["GB"],
    excludedCountries: [],
    sourceUrl: "https://issuer.example/legal/token-eligibility",
    sourceReviewedAt: new Date(now - 3 * 86400000).toISOString(),
    reviewedAt: new Date(now - 2 * 86400000).toISOString(),
    approvedBy: "owner-approval-reference",
    approvedAt: new Date(now - 86400000).toISOString(),
    expiresAt: new Date(now + 30 * 86400000).toISOString(),
  };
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
    RWA_ASSET_RULES:JSON.stringify({[TOKEN]:makeAssetPolicy(TOKEN)}),
  }, async () => {
    const res=responseRecorder();
    await tradeQuoteHandler({method:"GET",headers:{}},res);
    assert.equal(res.statusCode,200);
    assert.equal(res.body.routingConfigured,true);
    assert.equal(res.body.eligibilityPolicyConfigured,true);
    assert.equal(res.body.counterpartyScreening.configured,false);
    assert.equal(res.body.tradingEnabled,false);
    assert.equal(res.body.executionReadiness.ready,false);
    assert.equal(res.body.executionReadiness.perTradeChecksRequired,true);
    assert.deepEqual(res.body.executionReadiness.checks.map(check => check.id),[
      "firmQuoteProvider","issuerEligibility","counterpartyScreening",
    ]);
    assert.equal(res.body.executionReadiness.checks[2].configured,false);
    assert.deepEqual(res.body.executionReadiness.checks[2].requiredChecks,[
      "person","beneficialOwner","sanctions","sourceWallet","destinationWallet",
    ]);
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


test("screening contract accepts only fresh, approved, exact-subject results with all five checks clear", () => {
  const now = Date.parse("2026-12-09T10:00:00.000Z");
  const expectedSubject = {
    personRef: "person-ref-1",
    beneficialOwnerRef: "owner-ref-1",
    sourceWallet: "0x2222222222222222222222222222222222222222",
    destinationWallet: "0x3333333333333333333333333333333333333333",
  };
  const result = {
    providerId: "approved-provider",
    referenceId: "screening-123",
    checkedAt: "2026-12-09T09:58:00.000Z",
    subject: { ...expectedSubject },
    checks: Object.fromEntries(["person","beneficialOwner","sanctions","sourceWallet","destinationWallet"].map(key => [key,{status:"clear"}])),
  };
  const accepted = evaluateRwaCounterpartyScreeningResult({result,expectedSubject,approvedProviderIds:["approved-provider"],now});
  assert.equal(accepted.allowed,true);
  assert.equal(accepted.code,"SCREENING_CLEAR");
  assert.equal(accepted.completedChecks.length,5);
  assert.equal(accepted.validUntil,"2026-12-09T10:03:00.000Z");
});

test("screening contract rejects unapproved provider, stale result and mismatched wallet", () => {
  const now = Date.parse("2026-12-09T10:00:00.000Z");
  const expectedSubject = {
    personRef: "person-ref-1", beneficialOwnerRef: "owner-ref-1",
    sourceWallet: "0x2222222222222222222222222222222222222222",
    destinationWallet: "0x3333333333333333333333333333333333333333",
  };
  const base = {
    providerId:"approved-provider",referenceId:"screening-123",checkedAt:"2026-12-09T09:58:00.000Z",
    subject:{...expectedSubject},
    checks:Object.fromEntries(["person","beneficialOwner","sanctions","sourceWallet","destinationWallet"].map(key=>[key,{status:"clear"}])),
  };
  assert.equal(evaluateRwaCounterpartyScreeningResult({result:base,expectedSubject,approvedProviderIds:[],now}).code,"SCREENING_PROVIDER_NOT_APPROVED");
  assert.equal(evaluateRwaCounterpartyScreeningResult({result:{...base,checkedAt:"2026-12-09T09:00:00.000Z"},expectedSubject,approvedProviderIds:["approved-provider"],now}).code,"SCREENING_RESULT_STALE");
  assert.equal(evaluateRwaCounterpartyScreeningResult({result:{...base,subject:{...expectedSubject,destinationWallet:"0x4444444444444444444444444444444444444444"}},expectedSubject,approvedProviderIds:["approved-provider"],now}).code,"SCREENING_SUBJECT_MISMATCH");
});

test("screening contract rejects matches, reviews and unavailable checks instead of treating them as clear", () => {
  const now = Date.parse("2026-12-09T10:00:00.000Z");
  const expectedSubject = {
    personRef:"person-ref-1",beneficialOwnerRef:"owner-ref-1",
    sourceWallet:"0x2222222222222222222222222222222222222222",
    destinationWallet:"0x3333333333333333333333333333333333333333",
  };
  const result = {
    providerId:"approved-provider",referenceId:"screening-123",checkedAt:"2026-12-09T09:58:00.000Z",
    subject:{...expectedSubject},
    checks:Object.fromEntries(["person","beneficialOwner","sanctions","sourceWallet","destinationWallet"].map(key=>[key,{status:"clear"}])),
  };
  for (const status of ["match","review","unavailable","unknown"]) {
    const altered = {...result,checks:{...result.checks,sanctions:{status}}};
    const outcome = evaluateRwaCounterpartyScreeningResult({result:altered,expectedSubject,approvedProviderIds:["approved-provider"],now});
    assert.equal(outcome.allowed,false,status);
    assert.equal(outcome.code,"SCREENING_CHECKS_NOT_CLEAR",status);
    assert.deepEqual(outcome.failedChecks,["sanctions"]);
  }
});


test("injected approved screening adapter receives exact subject and only returns normalized result",async()=>{
 const now=Date.parse("2026-12-09T10:00:00.000Z");
 const subject={personRef:"person-ref-1",beneficialOwnerRef:"owner-ref-1",sourceWallet:WALLET,destinationWallet:"0x3333333333333333333333333333333333333333"};
 let received=null;
 const adapter={providerId:"approved-provider",screen:async request=>{
  received=request;
  return {
   providerId:"approved-provider",referenceId:"audit-1",checkedAt:"2026-12-09T09:59:00.000Z",
   subject:{...request.subject},
   checks:Object.fromEntries(["person","beneficialOwner","sanctions","sourceWallet","destinationWallet"].map(key=>[key,{status:"clear"}])),
   rawSensitivePayload:{name:"not returned"},
  };
 }};
 const result=await runRwaCounterpartyScreening({adapter,providerId:"approved-provider",approvedProviderIds:["approved-provider"],subject,now});
 assert.deepEqual(received,{subject});
 assert.equal(result.allowed,true);
 assert.equal(result.code,"SCREENING_CLEAR");
 assert.equal(JSON.stringify(result).includes("rawSensitivePayload"),false);
});

test("screening adapter fails closed before invocation for unapproved providers or invalid subject",async()=>{
 let calls=0;
 const adapter={providerId:"approved-provider",screen:async()=>{calls++;return {};}};
 const subject={personRef:"person-ref-1",beneficialOwnerRef:"owner-ref-1",sourceWallet:WALLET,destinationWallet:"0x3333333333333333333333333333333333333333"};
 const unapproved=await runRwaCounterpartyScreening({adapter,providerId:"unapproved",approvedProviderIds:["approved-provider"],subject});
 assert.equal(unapproved.code,"SCREENING_PROVIDER_NOT_APPROVED");
 const invalid=await runRwaCounterpartyScreening({adapter,providerId:"approved-provider",approvedProviderIds:["approved-provider"],subject:{...subject,destinationWallet:WALLET}});
 assert.equal(invalid.code,"SCREENING_SUBJECT_INVALID");
 assert.equal(calls,0);
});

test("screening adapter exceptions and adapter/provider mismatch remain blocked",async()=>{
 const subject={personRef:"person-ref-1",beneficialOwnerRef:"owner-ref-1",sourceWallet:WALLET,destinationWallet:"0x3333333333333333333333333333333333333333"};
 const mismatch=await runRwaCounterpartyScreening({adapter:{providerId:"other",screen:async()=>({})},providerId:"approved-provider",approvedProviderIds:["approved-provider"],subject});
 assert.equal(mismatch.code,"SCREENING_ADAPTER_UNAVAILABLE");
 const failed=await runRwaCounterpartyScreening({adapter:{providerId:"approved-provider",screen:async()=>{throw new Error("provider unavailable");}},providerId:"approved-provider",approvedProviderIds:["approved-provider"],subject});
 assert.equal(failed.code,"SCREENING_PROVIDER_ERROR");
});
