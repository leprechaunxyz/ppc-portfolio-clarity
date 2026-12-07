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
const B20_PREFLIGHT = new Interface([
  "function isPaused(uint8 feature) view returns (bool)",
  "function policyId(bytes32 policyScope) view returns (uint64)"
]);
const POLICY_REGISTRY = new Interface(["function isAuthorized(uint64 policyId,address account) view returns (bool)", "function policyExists(uint64 policyId) view returns (bool)"]);
const POLICY_REGISTRY_ADDRESS = "0x8453000000000000000000000000000000000002";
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


/**
 * Read live B20 transfer pause, sender and executor policy state.
 * Receiver authorization is route-specific and is checked by exact transaction eth_call.
 * Any unavailable read fails closed.
 */
export async function checkB20TransferPreflight({ provider, tokenAddress, account, accountRole, executor } = {}) {
  if (!provider || !/^0x[a-fA-F0-9]{40}$/.test(String(tokenAddress || "")) ||
      !/^0x[a-fA-F0-9]{40}$/.test(String(account || "")) ||
      !["sender","receiver"].includes(accountRole) ||
      !/^0x[a-fA-F0-9]{40}$/.test(String(executor || ""))) {
    return { allowed:false, code:"B20_POLICY_INPUT_INVALID", reason:"B20 transfer eligibility could not be checked because the token or wallet context is invalid." };
  }
  try {
    const pausedData = B20_PREFLIGHT.encodeFunctionData("isPaused", [0]);
    const pausedRaw = await provider.call({to:tokenAddress,data:pausedData});
    const transferPaused = B20_PREFLIGHT.decodeFunctionResult("isPaused",pausedRaw)[0];
    if (transferPaused) return {allowed:false,code:"B20_TRANSFER_PAUSED",reason:"The issuer has paused transfers for this Base B20 token. No route can be prepared."};

    const requiredRoles = [
      {getter:"TRANSFER_EXECUTOR_POLICY",account:executor,role:"execution adapter"},
      {getter:accountRole === "sender" ? "TRANSFER_SENDER_POLICY" : "TRANSFER_RECEIVER_POLICY",account,role:accountRole === "sender" ? "sending wallet" : "receiving wallet"}
    ];
    const checks = await Promise.all(requiredRoles.map(async item => {
      const getterData = B20_POLICY_GETTERS.encodeFunctionData(item.getter);
      const scopeRaw = await provider.call({to:tokenAddress,data:getterData});
      const scope = B20_POLICY_GETTERS.decodeFunctionResult(item.getter,scopeRaw)[0];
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
    return {allowed:true,code:"B20_TRANSFER_PREFLIGHT_PASSED",accountRole,senderChecked:accountRole === "sender",receiverChecked:accountRole === "receiver",executorChecked:true};
  } catch {
    return {allowed:false,code:"B20_POLICY_STATE_UNAVAILABLE",reason:"The token's live Base B20 transfer pause or policy state could not be verified. Trading is disabled until the issuer controls can be read."};
  }
}
