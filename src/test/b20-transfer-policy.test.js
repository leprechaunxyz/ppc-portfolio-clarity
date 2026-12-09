import test from "node:test";
import assert from "node:assert/strict";
import { Interface, keccak256, toUtf8Bytes } from "ethers";
import { checkB20TransferPreflight, decodeB20TransferRevert, decodeB20TransferRevertWithContext, readB20TransferPolicyState } from "../lib/b20-transfer-policy.js";

const iface = new Interface([
  "error PolicyForbids(bytes32 policyScope,uint64 policyId)",
  "error ContractPaused(uint8 feature)"
]);


test("decodes B20 policy denial without guessing the denied role",()=>{
  const data=iface.encodeErrorResult("PolicyForbids",["0x"+"11".repeat(32),42n]);
  const result=decodeB20TransferRevert({data});
  assert.equal(result.code,"B20_TRANSFER_POLICY_DENIED");
  assert.equal(result.policyId,"42");
  assert.equal(result.policyScope,"0x"+"11".repeat(32));
  assert.match(result.message,/sending wallet, route recipient or execution adapter/);
});

test("resolves exact B20 policy role from canonical scope hashes",()=>{
  const scope=keccak256(toUtf8Bytes("TRANSFER_RECEIVER_POLICY"));
  const data=iface.encodeErrorResult("PolicyForbids",[scope,7n]);
  const result=decodeB20TransferRevertWithContext({data});
  assert.equal(result.scope,"TRANSFER_RECEIVER_POLICY");
  assert.equal(result.role,"route recipient");
  assert.match(result.message,/route recipient policy rejected/);
});

test("falls back safely for unknown B20 policy scope hashes",()=>{
  const data=iface.encodeErrorResult("PolicyForbids",["0x"+"33".repeat(32),9n]);
  const result=decodeB20TransferRevertWithContext({data});
  assert.equal(result.code,"B20_TRANSFER_POLICY_DENIED");
  assert.equal(result.role,undefined);
});

test("decodes B20 transfer pause distinctly from policy membership",()=>{
  const data=iface.encodeErrorResult("ContractPaused",[0]);
  const result=decodeB20TransferRevert({info:{error:{data}}});
  assert.equal(result.code,"B20_TRANSFER_PAUSED");
});

test("does not misclassify unknown or unrelated revert data",()=>{
  assert.equal(decodeB20TransferRevert(new Error("RPC unavailable")),null);
  assert.equal(decodeB20TransferRevert({data:"0xdeadbeef"}),null);
});


const tokenCalls = new Interface([
  "function isPaused(uint8 feature) view returns (bool)",
  "function policyId(bytes32 policyScope) view returns (uint64)"
]);
const registryCalls = new Interface(["function isAuthorized(uint64 policyId,address account) view returns (bool)", "function policyExists(uint64 policyId) view returns (bool)"]);
function makePreflightProvider({paused=false,deniedAccount=null,fail=false,missingPolicy=false,policyId=5n}={}) {
  return {call:async({to,data})=>{
    if(fail) throw new Error("RPC unavailable");
    if(to.toLowerCase()==="0x8453000000000000000000000000000000000002") {
      const parsed=registryCalls.parseTransaction({data});
      if(parsed.name==="policyExists") return registryCalls.encodeFunctionResult("policyExists",[!missingPolicy || BigInt(parsed.args.policyId)===0n]);
      const account=String(parsed.args.account).toLowerCase();
      return registryCalls.encodeFunctionResult("isAuthorized",[account!==String(deniedAccount||"").toLowerCase()]);
    }
    const parsed=tokenCalls.parseTransaction({data});
    if(parsed.name==="isPaused") return tokenCalls.encodeFunctionResult("isPaused",[paused]);
    if(parsed.name==="policyId") return tokenCalls.encodeFunctionResult("policyId",[policyId]);
    throw new Error("Unexpected B20 call");
  }};
}
const tokenAddress="0x"+"aa".repeat(20);
const sender="0x"+"bb".repeat(20);
const executor="0x"+"cc".repeat(20);

test("live B20 preflight confirms transfer pause and sender/executor authorization",async()=>{
  const result=await checkB20TransferPreflight({provider:makePreflightProvider(),tokenAddress,account:sender,accountRole:"sender"});
  assert.equal(result.allowed,true);
  assert.equal(result.senderChecked,true);
  assert.equal(result.routeSimulationRequired,true);
  assert.equal(result.receiverChecked,false);
});

test("live B20 preflight accepts the canonical always-allow policy ID zero",async()=>{
  const result=await checkB20TransferPreflight({provider:makePreflightProvider({policyId:0n}),tokenAddress,account:sender,accountRole:"sender"});
  assert.equal(result.allowed,true);
  assert.equal(result.code,"B20_TRANSFER_PREFLIGHT_PASSED");
});

test("live B20 preflight checks the connected receiver for buys",async()=>{
  const receiver="0x"+"dd".repeat(20);
  const result=await checkB20TransferPreflight({provider:makePreflightProvider(),tokenAddress,account:receiver,accountRole:"receiver"});
  assert.equal(result.allowed,true);
  assert.equal(result.receiverChecked,true);
  assert.equal(result.senderChecked,false);
  assert.equal(result.routeSimulationRequired,true);
  const denied=await checkB20TransferPreflight({provider:makePreflightProvider({deniedAccount:receiver}),tokenAddress,account:receiver,accountRole:"receiver"});
  assert.equal(denied.allowed,false);
  assert.equal(denied.role,"receiving wallet");
});

test("live B20 preflight blocks a paused token and policy-denied sender",async()=>{
  const paused=await checkB20TransferPreflight({provider:makePreflightProvider({paused:true}),tokenAddress,account:sender,accountRole:"sender"});
  assert.equal(paused.code,"B20_TRANSFER_PAUSED");
  const senderDenied=await checkB20TransferPreflight({provider:makePreflightProvider({deniedAccount:sender}),tokenAddress,account:sender,accountRole:"sender"});
  assert.equal(senderDenied.allowed,false);
  assert.equal(senderDenied.role,"sending wallet");
  // Route-dependent executor authorization is checked by the exact firm-quote simulation.
});

test("live B20 preflight fails closed when issuer policy state cannot be read",async()=>{
  const result=await checkB20TransferPreflight({provider:makePreflightProvider({fail:true}),tokenAddress,account:sender,accountRole:"sender"});
  assert.equal(result.allowed,false);
  assert.equal(result.code,"B20_POLICY_STATE_UNAVAILABLE");
});

test("live B20 preflight fails closed when a configured policy ID is unknown",async()=>{
  const result=await checkB20TransferPreflight({provider:makePreflightProvider({missingPolicy:true}),tokenAddress,account:sender,accountRole:"sender"});
  assert.equal(result.allowed,false);
  assert.equal(result.code,"B20_POLICY_STATE_UNAVAILABLE");
});

test("trade flow rechecks wallet B20 policy and simulates the exact route before signing",async()=>{
  const { readFileSync } = await import("node:fs");
  const source=readFileSync(new URL("../app/trade/page.js",import.meta.url),"utf8");
  const preflight=source.indexOf("checkB20TransferPreflight({",source.indexOf("async function confirmSwap"));
  const simulation=source.indexOf("await provider.call({ from: signerAddress, to: txData.to, data: txData.data, value: txValue });");
  const signing=source.indexOf("await signer.sendTransaction({",simulation);
  assert.ok(preflight>=0,"B20 wallet-policy preflight must run during swap confirmation");
  assert.ok(simulation>preflight,"exact route simulation must follow B20 preflight");
  assert.ok(signing>simulation,"wallet signing must occur only after successful simulation");
  assert.match(source,/decodeB20TransferRevertWithContext\(cause\)/);
});


test("reads exact B20 transfer pause and all three policy IDs without claiming wallet authorization",async()=>{
  const tokenCalls = new Interface([
    "function isPaused(uint8 feature) view returns (bool)",
    "function policyId(bytes32 policyScope) view returns (uint64)"
  ]);
  const registryCalls = new Interface(["function policyExists(uint64 policyId) view returns (bool)"]);
  const calls = [];
  const provider = { call:async({to,data})=>{
    calls.push({to,data});
    if(to.toLowerCase()===tokenAddress.toLowerCase()){
      const parsed=tokenCalls.parseTransaction({data});
      if(parsed.name==="isPaused")return tokenCalls.encodeFunctionResult("isPaused",[true]);
      const scope=String(parsed.args.policyScope).toLowerCase();
      const ids={
        [keccak256(toUtf8Bytes("TRANSFER_EXECUTOR_POLICY")).toLowerCase()]:3n,
        [keccak256(toUtf8Bytes("TRANSFER_SENDER_POLICY")).toLowerCase()]:4n,
        [keccak256(toUtf8Bytes("TRANSFER_RECEIVER_POLICY")).toLowerCase()]:5n
      };
      return tokenCalls.encodeFunctionResult("policyId",[ids[scope]]);
    }
    const parsed=registryCalls.parseTransaction({data});
    return registryCalls.encodeFunctionResult("policyExists",[BigInt(parsed.args.policyId)!==4n]);
  }};
  const result=await readB20TransferPolicyState({provider,tokenAddress});
  assert.equal(result.status,"success");
  assert.equal(result.transferPaused,true);
  assert.deepEqual(result.policies.map(item=>item.policyId),["3","4","5"]);
  assert.equal(result.policies[1].policyExists,false);
  assert.equal(result.authorizationChecked,false);
  assert.equal(result.routeSimulationRequired,true);
  assert.equal(calls.length,7);
});

test("fails closed when live B20 policy state cannot be read",async()=>{
  const result=await readB20TransferPolicyState({provider:{call:async()=>{throw new Error("RPC unavailable");}},tokenAddress});
  assert.deepEqual(result,{status:"unavailable"});
});
