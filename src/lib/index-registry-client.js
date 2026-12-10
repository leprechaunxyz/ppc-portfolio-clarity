import { Interface } from "ethers";

export const BASE_SEPOLIA_CHAIN_ID = 84532;
export const BASE_MAINNET_CHAIN_ID = 8453;
export const INDEX_REGISTRY_ABI = [
  "function publishDefinition(bytes32 indexId, bytes32 manifestHash, string metadataURI) returns (uint64 version)",
  "function getLatestDefinition(address publisher, bytes32 indexId) view returns (uint64 version, bytes32 manifestHash, string metadataURI, uint64 publishedAt)",
];

const ADDRESS = /^0x[a-f0-9]{40}$/i;
const BYTES32 = /^0x[a-f0-9]{64}$/i;
const contractInterface = new Interface(INDEX_REGISTRY_ABI);

/**
 * Encode a user-reviewable Base Sepolia registry call. This function never
 * broadcasts, signs, estimates gas, or submits a wallet transaction.
 */
export function prepareDefinitionPublication({
  contractAddress,
  manifest,
  manifestHash,
  metadataURI,
  connectedAddress,
  chainId,
} = {}) {
  const contract = String(contractAddress || "").toLowerCase();
  const connected = String(connectedAddress || "").toLowerCase();
  if (!ADDRESS.test(contract)) throw new Error("A deployed Base Sepolia registry contract address is required.");
  if (Number(chainId) !== BASE_SEPOLIA_CHAIN_ID) throw new Error("Switch the connected wallet to Base Sepolia (84532).");
  if (!ADDRESS.test(connected) || connected !== String(manifest?.publisher || "").toLowerCase()) {
    throw new Error("The connected publisher wallet does not match the prepared manifest.");
  }
  if (Number(manifest?.assetChainId) !== BASE_MAINNET_CHAIN_ID || Number(manifest?.intendedRegistryChainId) !== BASE_SEPOLIA_CHAIN_ID) {
    throw new Error("The manifest is not bound to Base assets and the Base Sepolia registry.");
  }
  if (manifest?.lifecycle?.tokenIssuance !== false || manifest?.economics?.custody !== "none" || manifest?.economics?.redemption !== "none") {
    throw new Error("This registry integration accepts only non-custodial definition manifests.");
  }
  if (!BYTES32.test(manifest?.indexId) || !BYTES32.test(manifestHash)) throw new Error("The index ID and SHA-256 manifest hash must be bytes32 values.");
  const uri = String(metadataURI || "");
  if (!uri || uri.length > 512) throw new Error("A metadata URI between 1 and 512 characters is required.");
  return {
    chainId: BASE_SEPOLIA_CHAIN_ID,
    to: contract,
    value: "0x0",
    data: contractInterface.encodeFunctionData("publishDefinition", [manifest.indexId, manifestHash, uri]),
    method: "publishDefinition",
    broadcast: false,
    requiresUserReviewAndSignature: true,
  };
}
