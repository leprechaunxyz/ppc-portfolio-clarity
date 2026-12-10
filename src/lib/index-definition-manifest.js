import { canonicalizeIndexDefinition, validateProgrammableIndex } from "./programmable-index.js";

const ADDRESS = /^0x[a-f0-9]{40}$/i;
const REGISTRY_CHAIN_ID = 84532;
const ASSET_CHAIN_ID = 8453;

async function sha256(value) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return "0x" + [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Creates a deterministic, explicitly non-custodial index-definition manifest.
 * It is suitable for anchoring in BaseIndexDefinitionRegistry; it does not
 * issue a token, assert legal eligibility, or authorize transfers/redemption.
 */
export async function buildIndexDefinitionManifest({ definition, publisher, indexId } = {}) {
  const valid = validateProgrammableIndex(definition);
  const owner = String(publisher || "").toLowerCase();
  const id = String(indexId || "").trim();
  if (!ADDRESS.test(owner)) throw new Error("Connect a valid publisher wallet before preparing the manifest.");
  if (!id || id.length > 128) throw new Error("A stable saved index ID is required.");
  const canonicalDefinition = canonicalizeIndexDefinition(valid);
  const stableId = await sha256("ppc-index:" + owner + ":" + id);
  const manifest = {
    schema: "ppc.index-definition.v1",
    indexId: stableId,
    publisher: owner,
    assetChainId: ASSET_CHAIN_ID,
    intendedRegistryChainId: REGISTRY_CHAIN_ID,
    definition: canonicalDefinition,
    compliance: {
      issuerEligibility: "not-established-by-this-manifest",
      jurisdictionPolicy: "not-established-by-this-manifest",
      transferRestrictions: "must-be-verified-per-issuer-and-token",
    },
    economics: {
      pricing: "reference-only-unless-a-separate-verified-oracle-is-integrated",
      custody: "none",
      redemption: "none",
      underlyingAssetsHeldByPPC: false,
    },
    lifecycle: {
      rebalance: "offchain-user-reviewed-proposal-only",
      autonomousExecution: false,
      tokenIssuance: false,
      mainnetDeployment: false,
    },
  };
  const serialized = JSON.stringify(manifest);
  return {
    manifest,
    serialized,
    manifestHash: await sha256(serialized),
    indexId: stableId,
    registryChainId: REGISTRY_CHAIN_ID,
    status: "prepared-not-published",
  };
}
