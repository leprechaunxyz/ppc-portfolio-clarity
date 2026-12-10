import test from "node:test";
import assert from "node:assert/strict";
import { Interface } from "ethers";
import { prepareDefinitionPublication, INDEX_REGISTRY_ABI } from "../lib/index-registry-client.js";

const publisher = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const contract = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const manifest = {
  indexId: "0x" + "11".repeat(32),
  publisher,
  assetChainId: 8453,
  intendedRegistryChainId: 84532,
  lifecycle: { tokenIssuance: false },
  economics: { custody: "none", redemption: "none" },
};
const manifestHash = "0x" + "22".repeat(32);

test("prepares exact Base Sepolia registry calldata without broadcasting", () => {
  const result = prepareDefinitionPublication({ contractAddress: contract, manifest, manifestHash, metadataURI: "ipfs://manifest", connectedAddress: publisher, chainId: 84532 });
  const iface = new Interface(INDEX_REGISTRY_ABI);
  const decoded = iface.decodeFunctionData("publishDefinition", result.data);
  assert.equal(result.chainId, 84532);
  assert.equal(result.to, contract);
  assert.equal(decoded[0], manifest.indexId);
  assert.equal(decoded[1], manifestHash);
  assert.equal(decoded[2], "ipfs://manifest");
  assert.equal(result.broadcast, false);
  assert.equal(result.requiresUserReviewAndSignature, true);
});

test("rejects mainnet, mismatched publisher and invalid manifests", () => {
  const base = { contractAddress: contract, manifest, manifestHash, metadataURI: "ipfs://manifest", connectedAddress: publisher, chainId: 84532 };
  assert.throws(() => prepareDefinitionPublication({ ...base, chainId: 8453 }), /Base Sepolia/);
  assert.throws(() => prepareDefinitionPublication({ ...base, connectedAddress: "0xcccccccccccccccccccccccccccccccccccccccc" }), /does not match/);
  assert.throws(() => prepareDefinitionPublication({ ...base, manifestHash: "0x1234" }), /bytes32/);
});
