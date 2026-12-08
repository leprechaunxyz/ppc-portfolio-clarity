import test from "node:test";
import assert from "node:assert/strict";
import { validateAssetSubscription } from "../lib/asset-subscription.js";

const tokenAddress = "0x1111111111111111111111111111111111111111";
const otherAddress = "0x2222222222222222222222222222222222222222";
const registryPayload = {
  chainId: 8453,
  paginationComplete: true,
  tokens: [{ symbol: "AAPLx", address: tokenAddress }],
};

test("accepts only a complete Base registry's unique exact contract match", () => {
  assert.deepEqual(
    validateAssetSubscription({ symbol: "aaplx", tokenAddress, registryPayload }),
    { ok: true, symbol: "AAPLX", tokenAddress, chainId: 8453 },
  );
});

test("fails closed on incomplete registry, wrong chain, or ambiguous ticker", () => {
  assert.equal(validateAssetSubscription({ symbol: "AAPLx", tokenAddress, registryPayload: { ...registryPayload, paginationComplete: false } }).code, "TOKEN_REGISTRY_INCOMPLETE");
  assert.equal(validateAssetSubscription({ symbol: "AAPLx", tokenAddress, registryPayload: { ...registryPayload, chainId: 1 } }).code, "TOKEN_REGISTRY_INCOMPLETE");
  assert.equal(validateAssetSubscription({ symbol: "AAPLx", tokenAddress, registryPayload: { ...registryPayload, tokens: [...registryPayload.tokens, { symbol: "AAPLX", address: otherAddress }] } }).code, "TOKEN_SYMBOL_NOT_UNIQUE");
});

test("rejects a contract mismatch and malformed subscription identifiers", () => {
  assert.equal(validateAssetSubscription({ symbol: "AAPLx", tokenAddress: otherAddress, registryPayload }).code, "TOKEN_ADDRESS_MISMATCH");
  assert.equal(validateAssetSubscription({ symbol: "AAPLx", tokenAddress: "AAPLx", registryPayload }).code, "INVALID_ASSET_SUBSCRIPTION");
  assert.equal(validateAssetSubscription({ symbol: "NOT A TICKER", tokenAddress, registryPayload }).code, "INVALID_ASSET_SUBSCRIPTION");
});
