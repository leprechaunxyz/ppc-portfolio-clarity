import test from "node:test";
import assert from "node:assert/strict";
import { Interface } from "ethers";
import { checkB20TransferPreflight, decodeB20TransferRevert, decodeB20TransferRevertWithContext } from "../lib/b20-transfer-policy.js";

const iface = new Interface([
  "error PolicyForbids(bytes32 policyScope,uint64 policyId)",
  "error ContractPaused(uint8 feature)"
]);
const getters = new Interface([
  "function TRANSFER_EXECUTOR_POLICY() view returns (bytes32)",
  "function TRANSFER_SENDER_POLICY() view returns (bytes32)",
  "function TRANSFER_RECEIVER_POLICY() view returns (bytes32)"
]);

test("decodes B20 policy denial without guessing the denied role",()=>{
  const data=iface.encodeErrorResult("PolicyForbids",["0x"+"11".repeat(32),42n]);
  const result=decodeB20TransferRevert({data});
  assert.equal(result.code,"B20_TRANSFER_POLICY_DENIED");
  assert.equal(result.policyId,"42");
  assert.equal(result.policyScope,"0x"+"11".repeat(32));
  assert.match(result.message,/sending wallet, route recipient or execution adapter/);
});

test("resolves exact B20 policy role using canonical token getters",async()=>{
  const scope="0x"+"22".repeat(32);
  const data=iface.encodeErrorResult("PolicyForbids",[scope,7n]);
  const provider={call:async({data:callData})=>{
    const parsed=getters.parseTransaction({data:callData});
    const value=parsed.name==="TRANSFER_RECEIVER_POLICY" ? scope : "0x"+"00".repeat(32);
    return getters.encodeFunctionResult(parsed.name,[value]);
  }};
  const result=await decodeB20TransferRevertWithContext({data},{provider,tokenAddress:"0x"+"aa".repeat(20)});
  assert.equal(result.scope,"TRANSFER_RECEIVER_POLICY");
  assert.equal(result.role,"route recipient");
  assert.match(result.message,/route recipient policy rejected/);
});

test("falls back safely when contextual policy reads fail",async()=>{
  const data=iface.encodeErrorResult("PolicyForbids",["0x"+"33".repeat(32),9n]);
  const result=await decodeB20TransferRevertWithContext({data},{provider:{call:async()=>{throw new Error("RPC unavailable");}},tokenAddress:"0x"+"aa".repeat(20)});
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
  "function policyId(bytes32 policyScope) view returns (uint64)",
  "function TRANSFER_EXECUTOR_POLICY() view returns (bytes32)",
  "function TRANSFER_SENDER_POLICY() view returns (bytes32)",
  "function TRANSFER_RECEIVER_POLICY() view returns (bytes32)"
]);
const registryCalls = new Interface(["function isAuthorized(uint64 policyId,address account) view returns (bool)", "function policyExists(uint64 policyId) view returns (bool)"]);
const scopes = {
  TRANSFER_EXECUTOR_POLICY:"0x"+"44".repeat(32),
  TRANSFER_SENDER_POLICY:"0x"+"55".repeat(32),
  TRANSFER_RECEIVER_POLICY:"0x"+"66".repeat(32)
};
function makePreflightProvider({paused=false,deniedAccount=null,fail=false,missingPolicy=false}={}) {
  return {call:async({to,data})=>{
    if(fail) throw new Error("RPC unavailable");
    if(to.toLowerCase()==="0x8453000000000000000000000000000000000002") {
      const parsed=registryCalls.parseTransaction({data});
      if(parsed.name==="policyExists") return registryCalls.encodeFunctionResult("policyExists",[!missingPolicy]);
      const account=String(parsed.args.account).toLowerCase();
      return registryCalls.encodeFunctionResult("isAuthorized",[account!==String(deniedAccount||"").toLowerCase()]);
    }
    const parsed=tokenCalls.parseTransaction({data});
    if(parsed.name==="isPaused") return tokenCalls.encodeFunctionResult("isPaused",[paused]);
    if(parsed.name.startsWith("TRANSFER_")) return tokenCalls.encodeFunctionResult(parsed.name,[scopes[parsed.name]]);
    if(parsed.name==="policyId") return tokenCalls.encodeFunctionResult("policyId",[5n]);
    throw new Error("Unexpected B20 call");
  }};
}
const tokenAddress="0x"+"aa".repeat(20);
const sender="0x"+"bb".repeat(20);
const executor="0x"+"cc".repeat(20);

test("live B20 preflight confirms transfer pause and sender/executor authorization",async()=>{
  const result=await checkB20TransferPreflight({provider:makePreflightProvider(),tokenAddress,account:sender,accountRole:"sender",executor});
  assert.equal(result.allowed,true);
  assert.equal(result.senderChecked,true);
  assert.equal(result.executorChecked,true);
  assert.equal(result.receiverChecked,false);
});

test("live B20 preflight blocks a paused token and policy-denied sender or executor",async()=>{
  const paused=await checkB20TransferPreflight({provider:makePreflightProvider({paused:true}),tokenAddress,sender,executor});
  assert.equal(paused.code,"B20_TRANSFER_PAUSED");
  const senderDenied=await checkB20TransferPreflight({provider:makePreflightProvider({deniedAccount:sender}),tokenAddress,account:sender,accountRole:"sender",executor});
  assert.equal(senderDenied.allowed,false);
  assert.equal(senderDenied.role,"sending wallet");
  const executorDenied=await checkB20TransferPreflight({provider:makePreflightProvider({deniedAccount:executor}),tokenAddress,account:sender,accountRole:"sender",executor});
  assert.equal(executorDenied.allowed,false);
  assert.equal(executorDenied.role,"execution adapter");
});

test("live B20 preflight fails closed when issuer policy state cannot be read",async()=>{
  const result=await checkB20TransferPreflight({provider:makePreflightProvider({fail:true}),tokenAddress,account:sender,accountRole:"sender",executor});
  assert.equal(result.allowed,false);
  assert.equal(result.code,"B20_POLICY_STATE_UNAVAILABLE");
});

test("live B20 preflight fails closed when a configured policy ID is unknown",async()=>{
  const result=await checkB20TransferPreflight({provider:makePreflightProvider({missingPolicy:true}),tokenAddress,account:sender,accountRole:"sender",executor});
  assert.equal(result.allowed,false);
  assert.equal(result.code,"B20_POLICY_STATE_UNAVAILABLE");
});
