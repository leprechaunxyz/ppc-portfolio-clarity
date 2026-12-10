import test from "node:test";
import assert from "node:assert/strict";
import { buildIndexDefinitionManifest } from "../lib/index-definition-manifest.js";

const publisher = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const a = "0x1111111111111111111111111111111111111111";

test("manifest is deterministic and bound to exact Base identity and definition", async () => {
  const input = { publisher, indexId: "local-index-1", definition: { name: "Base basket", constituents: [{ address: a, symbol: "AAA", weight: 100 }], cashReserve: 0 } };
  const first = await buildIndexDefinitionManifest(input);
  const second = await buildIndexDefinitionManifest(input);
  assert.equal(first.manifestHash, second.manifestHash);
  assert.equal(first.indexId, second.indexId);
  assert.equal(first.manifest.assetChainId, 8453);
  assert.equal(first.registryChainId, 84532);
  assert.equal(first.status, "prepared-not-published");
});

test("manifest makes custody, redemption and execution limitations explicit", async () => {
  const result = await buildIndexDefinitionManifest({ publisher, indexId: "local-index-2", definition: { name: "Another basket", constituents: [{ address: a, weight: 100 }] } });
  assert.equal(result.manifest.economics.custody, "none");
  assert.equal(result.manifest.economics.redemption, "none");
  assert.equal(result.manifest.lifecycle.tokenIssuance, false);
  assert.equal(result.manifest.lifecycle.mainnetDeployment, false);
  assert.equal(result.manifest.compliance.issuerEligibility, "not-established-by-this-manifest");
});

test("manifest rejects invalid publisher or missing stable index ID", async () => {
  const definition = { name: "Base basket", constituents: [{ address: a, weight: 100 }] };
  await assert.rejects(() => buildIndexDefinitionManifest({ publisher: "bad", indexId: "x", definition }), /publisher wallet/);
  await assert.rejects(() => buildIndexDefinitionManifest({ publisher, indexId: "", definition }), /stable saved index ID/);
});
