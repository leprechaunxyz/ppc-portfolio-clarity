import { Interface } from "ethers";

const B20_ERRORS = new Interface([
  "error PolicyForbids(bytes32 policyScope,uint64 policyId)",
  "error ContractPaused(uint8 feature)"
]);
const B20_POLICY_GETTERS = new Interface([
  "function TRANSFER_EXECUTOR_POLICY() view returns (bytes32)",
  "function TRANSFER_SENDER_POLICY() view returns (bytes32)",
  "function TRANSFER_RECEIVER_POLICY() view returns (bytes32)"
]);
const POLICY_ROLES = [
  ["TRANSFER_EXECUTOR_POLICY", "execution adapter"],
  ["TRANSFER_SENDER_POLICY", "sending wallet"],
  ["TRANSFER_RECEIVER_POLICY", "route recipient"]
];

function collectRevertData(error) {
  const candidates = [
    error?.data,
    error?.info?.error?.data,
    error?.error?.data,
    error?.cause?.data,
    error?.info?.error?.data?.result,
    error?.error?.data?.result
  ];
  return candidates.find((value) => typeof value === "string" && /^0x[0-9a-fA-F]{8,}$/.test(value)) || null;
}

export function decodeB20TransferRevert(error) {
  const data = collectRevertData(error);
  if (!data) return null;
  let parsed;
  try { parsed = B20_ERRORS.parseError(data); } catch { return null; }
  if (parsed?.name === "PolicyForbids") {
    return {
      code:"B20_TRANSFER_POLICY_DENIED",
      policyScope:String(parsed.args.policyScope).toLowerCase(),
      policyId:String(parsed.args.policyId),
      message:"The token's Base B20 transfer policy rejected this route (policy ID " + String(parsed.args.policyId) + "). The sending wallet, route recipient or execution adapter is not authorized. No swap transaction was submitted."
    };
  }
  if (parsed?.name === "ContractPaused") {
    const feature = Number(parsed.args.feature);
    if (feature === 0) return { code:"B20_TRANSFER_PAUSED", feature, message:"The issuer has paused transfers for this Base B20 token. No swap transaction was submitted." };
    return { code:"B20_FEATURE_PAUSED", feature, message:"The issuer has paused a required Base B20 token feature (feature " + feature + "). No swap transaction was submitted." };
  }
  return null;
}

/**
 * Resolve the exact policy role from the token's own canonical B20 getters.
 * If RPC reads fail or the scope is unknown, retain the generic fail-closed message.
 */
export async function decodeB20TransferRevertWithContext(error, { provider, tokenAddress } = {}) {
  const failure = decodeB20TransferRevert(error);
  if (!failure || failure.code !== "B20_TRANSFER_POLICY_DENIED" || !provider || !/^0x[a-fA-F0-9]{40}$/.test(String(tokenAddress || ""))) return failure;

  const reads = await Promise.allSettled(POLICY_ROLES.map(async ([getter]) => {
    const data = B20_POLICY_GETTERS.encodeFunctionData(getter);
    const result = await provider.call({ to:tokenAddress, data });
    return B20_POLICY_GETTERS.decodeFunctionResult(getter, result)[0].toLowerCase();
  }));
  for (let index = 0; index < reads.length; index++) {
    const read = reads[index];
    if (read.status === "fulfilled" && read.value === failure.policyScope) {
      const [scope, role] = POLICY_ROLES[index];
      return {
        ...failure,
        scope,
        role,
        message:"The token's Base B20 " + role + " policy rejected this route (policy ID " + failure.policyId + "). Check the issuer's current authorization policy. No swap transaction was submitted."
      };
    }
  }
  return failure;
}
