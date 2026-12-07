import test from "node:test";
import assert from "node:assert/strict";
import { Interface } from "ethers";
import { decodeB20TransferRevert, decodeB20TransferRevertWithContext } from "../lib/b20-transfer-policy.js";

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
