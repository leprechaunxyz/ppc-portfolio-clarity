import test from "node:test";
import assert from "node:assert/strict";
import { Interface } from "ethers";
import { decodeB20TransferRevert } from "../lib/b20-transfer-policy.js";

const iface = new Interface([
  "error PolicyForbids(bytes32 policyScope,uint64 policyId)",
  "error ContractPaused(uint8 feature)"
]);

test("decodes B20 transfer policy denial without guessing the denied address role",()=>{
  const data=iface.encodeErrorResult("PolicyForbids",["0x"+"11".repeat(32),42n]);
  const result=decodeB20TransferRevert({data});
  assert.equal(result.code,"B20_TRANSFER_POLICY_DENIED");
  assert.equal(result.policyId,"42");
  assert.match(result.message,/sender, receiver or execution adapter/);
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
