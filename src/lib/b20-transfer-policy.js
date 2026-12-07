import { Interface } from "ethers";

const B20_ERRORS = new Interface([
  "error PolicyForbids(bytes32 policyScope,uint64 policyId)",
  "error ContractPaused(uint8 feature)"
]);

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
    const policyScope = String(parsed.args.policyScope);
    const policyId = String(parsed.args.policyId);
    return {
      code:"B20_TRANSFER_POLICY_DENIED",
      policyScope,
      policyId,
      message:"The token's Base B20 transfer policy rejected this route (policy ID " + policyId + ", scope " + policyScope + "). The sender, receiver or execution adapter is not authorized. No swap transaction was submitted."
    };
  }
  if (parsed?.name === "ContractPaused") {
    const feature = Number(parsed.args.feature);
    if (feature === 0) return { code:"B20_TRANSFER_PAUSED", feature, message:"The issuer has paused transfers for this Base B20 token. No swap transaction was submitted." };
    return { code:"B20_FEATURE_PAUSED", feature, message:"The issuer has paused a required Base B20 token feature (feature " + feature + "). No swap transaction was submitted." };
  }
  return null;
}
