import { Interface, keccak256, toUtf8Bytes } from "ethers";

const B20_ERRORS = new Interface([
  "error PolicyForbids(bytes32 policyScope,uint64 policyId)",
  "error ContractPaused(uint8 feature)"
]);
const POLICY_ROLES = [
  {scope:"TRANSFER_EXECUTOR_POLICY",id:keccak256(toUtf8Bytes("TRANSFER_EXECUTOR_POLICY")),role:"execution adapter"},
  {scope:"TRANSFER_SENDER_POLICY",id:keccak256(toUtf8Bytes("TRANSFER_SENDER_POLICY")),role:"sending wallet"},
  {scope:"TRANSFER_RECEIVER_POLICY",id:keccak256(toUtf8Bytes("TRANSFER_RECEIVER_POLICY")),role:"route recipient"}
];
const B20_PREFLIGHT = new Interface([
  "function isPaused(uint8 feature) view returns (bool)",
  "function policyId(bytes32 policyScope) view returns (uint64)"
]);
const POLICY_REGISTRY = new Interface(["function isAuthorized(uint64 policyId,address account) view returns (bool)", "function policyExists(uint64 policyId) view returns (bool)"]);
const POLICY_REGISTRY_ADDRESS = "0x8453000000000000000000000000000000000002";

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
 * Resolve the exact policy role from Base's canonical B20 policy-scope hashes.
 * Unknown scopes retain the generic fail-closed message.
 */
export function decodeB20TransferRevertWithContext(error) {
  const failure = decodeB20TransferRevert(error);
  if (!failure || failure.code !== "B20_TRANSFER_POLICY_DENIED") return failure;

  const matched = POLICY_ROLES.find(item => item.id.toLowerCase() === failure.policyScope);
  if (matched) {
    return {
      ...failure,
      scope:matched.scope,
      role:matched.role,
      message:"The token's Base B20 " + matched.role + " policy rejected this route (policy ID " + failure.policyId + "). Check the issuer's current authorization policy. No swap transaction was submitted."
    };
  }
  return failure;
}


/**
 * Read live B20 transfer pause and the connected wallet's sender/receiver role.
 * Executor and counterparty authorization are route-dependent; the exact firm-quote
 * eth_call validates those actual transfer participants before the wallet is asked to sign.
 * Any unavailable read fails closed.
 */
export async function checkB20TransferPreflight({ provider, tokenAddress, account, accountRole } = {}) {
  if (!provider || !/^0x[a-fA-F0-9]{40}$/.test(String(tokenAddress || "")) ||
      !/^0x[a-fA-F0-9]{40}$/.test(String(account || "")) ||
      !["sender","receiver"].includes(accountRole)) {
    return { allowed:false, code:"B20_POLICY_INPUT_INVALID", reason:"B20 transfer eligibility could not be checked because the token or wallet context is invalid." };
  }
  try {
    const pausedData = B20_PREFLIGHT.encodeFunctionData("isPaused", [0]);
    const pausedRaw = await provider.call({to:tokenAddress,data:pausedData});
    const transferPaused = B20_PREFLIGHT.decodeFunctionResult("isPaused",pausedRaw)[0];
    if (transferPaused) return {allowed:false,code:"B20_TRANSFER_PAUSED",reason:"The issuer has paused transfers for this Base B20 token. No route can be prepared."};

    const requiredRoles = [
      {scope:accountRole === "sender" ? POLICY_ROLES[1].id : POLICY_ROLES[2].id,role:accountRole === "sender" ? "sending wallet" : "receiving wallet",account}
    ];
    const checks = await Promise.all(requiredRoles.map(async item => {
      const scope = item.scope;
      const policyData = B20_PREFLIGHT.encodeFunctionData("policyId",[scope]);
      const policyRaw = await provider.call({to:tokenAddress,data:policyData});
      const policyId = B20_PREFLIGHT.decodeFunctionResult("policyId",policyRaw)[0];
      const existsData = POLICY_REGISTRY.encodeFunctionData("policyExists",[policyId]);
      const existsRaw = await provider.call({to:POLICY_REGISTRY_ADDRESS,data:existsData});
      const exists = POLICY_REGISTRY.decodeFunctionResult("policyExists",existsRaw)[0];
      if (!exists) throw new Error("Configured policy ID does not exist in the Base Policy Registry.");
      const authData = POLICY_REGISTRY.encodeFunctionData("isAuthorized",[policyId,item.account]);
      const authRaw = await provider.call({to:POLICY_REGISTRY_ADDRESS,data:authData});
      const authorized = POLICY_REGISTRY.decodeFunctionResult("isAuthorized",authRaw)[0];
      return {...item,scope,policyId,authorized};
    }));
    const denied = checks.find(item => !item.authorized);
    if (denied) {
      return {allowed:false,code:"B20_TRANSFER_POLICY_DENIED",policyId:String(denied.policyId),scope:denied.scope,role:denied.role,reason:"The issuer's Base B20 " + denied.role + " policy does not authorize this address. No route can be prepared."};
    }
    return {allowed:true,code:"B20_TRANSFER_PREFLIGHT_PASSED",accountRole,senderChecked:accountRole === "sender",receiverChecked:accountRole === "receiver",routeSimulationRequired:true};
  } catch {
    return {allowed:false,code:"B20_POLICY_STATE_UNAVAILABLE",reason:"The token's live Base B20 transfer pause or policy state could not be verified. Trading is disabled until the issuer controls can be read."};
  }
}


/**
 * Read token-wide Base B20 transfer pause and policy configuration.
 * This deliberately does not evaluate wallet authorization or declare a route eligible;
 * those checks require the actual sender, receiver and executor at firm-quote simulation.
 */
export async function readB20TransferPolicyState({ provider, tokenAddress } = {}) {
  if (!provider || typeof provider.call !== "function" || !/^0x[a-fA-F0-9]{40}$/.test(String(tokenAddress || ""))) {
    return { status:"invalid_input" };
  }
  try {
    const pausedData = B20_PREFLIGHT.encodeFunctionData("isPaused", [0]);
    const pausedRaw = await provider.call({ to:tokenAddress, data:pausedData });
    const transferPaused = B20_PREFLIGHT.decodeFunctionResult("isPaused", pausedRaw)[0];
    if (typeof transferPaused !== "boolean") throw new Error("Invalid transfer pause state");

    const policies = await Promise.all(POLICY_ROLES.map(async item => {
      const policyData = B20_PREFLIGHT.encodeFunctionData("policyId", [item.id]);
      const policyRaw = await provider.call({ to:tokenAddress, data:policyData });
      const policyId = B20_PREFLIGHT.decodeFunctionResult("policyId", policyRaw)[0];
      const existsData = POLICY_REGISTRY.encodeFunctionData("policyExists", [policyId]);
      const existsRaw = await provider.call({ to:POLICY_REGISTRY_ADDRESS, data:existsData });
      const exists = POLICY_REGISTRY.decodeFunctionResult("policyExists", existsRaw)[0];
      if (typeof exists !== "boolean") throw new Error("Invalid policy registry state");
      return { scope:item.scope, role:item.role, policyId:String(policyId), policyExists:exists };
    }));
    return { status:"success", transferPaused, policies, authorizationChecked:false, routeSimulationRequired:true };
  } catch {
    return { status:"unavailable" };
  }
}
