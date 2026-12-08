import test from "node:test";
import assert from "node:assert/strict";
import { evaluateRegistryAssetForTrade } from "../lib/asset-trade-eligibility.js";

const now = Date.parse("2026-12-07T12:00:00.000Z");
const validAsset = {
  address:"0x0000000000000000000000000000000000000001",
  decimals:18,
  pausedFeatures:[],
  multiplier:"0.01",
  navPrice:"100.25",
  navUpdatedAt:"2026-12-07T11:00:00.000Z"
};

test("allows only complete registry metadata with a fresh positive issuer NAV",()=>{
  assert.equal(evaluateRegistryAssetForTrade(validAsset,now).allowed,true);
});

test("fails closed when issuer pause metadata is missing or a feature is paused",()=>{
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,pausedFeatures:null},now).code,"ISSUER_STATUS_UNKNOWN");
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,pausedFeatures:["transfers"]},now).code,"ISSUER_FEATURE_PAUSED");
});

test("rejects malformed identity, decimals and multiplier",()=>{
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,address:"AAPL"},now).code,"ASSET_IDENTITY_INVALID");
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,decimals:37},now).code,"ASSET_DECIMALS_INVALID");
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,multiplier:null},now).code,"ASSET_MULTIPLIER_INVALID");
});

test("rejects missing, malformed, future-dated and stale NAV references",()=>{
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,navPrice:null},now).code,"ISSUER_NAV_INVALID");
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,navPrice:"NaN"},now).code,"ISSUER_NAV_INVALID");
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,navUpdatedAt:"2026-12-07T13:00:00.000Z"},now).code,"ISSUER_NAV_STALE");
  assert.equal(evaluateRegistryAssetForTrade({...validAsset,navUpdatedAt:"2026-12-06T11:00:00.000Z"},now).code,"ISSUER_NAV_STALE");
});
