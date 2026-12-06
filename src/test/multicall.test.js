import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { AbiCoder } from "ethers";
const require = createRequire(import.meta.url);
const { MULTICALL3, encodeAggregate3, decodeAggregate3 } = require("../lib/multicall.cjs");

test("encodes Base Multicall3 aggregate3 calldata", () => {
  const calldata = encodeAggregate3([{ target: "0x0000000000000000000000000000000000000001", callData: "0x70a08231" + "0".repeat(64) }]);
  assert.equal(calldata.slice(0, 10), "0x82ad56cb");
  assert.equal(MULTICALL3, "0xca11bde05977b3631167028862be2a173976ca11");
});

test("decodes aggregate3 success and failure responses", () => {
  const coder = AbiCoder.defaultAbiCoder();
  const encoded = coder.encode(["tuple(bool success, bytes returnData)[]"], [[
    { success: true, returnData: "0x" + "0".repeat(63) + "1" },
    { success: false, returnData: "0x" },
  ]]);
  assert.deepEqual(decodeAggregate3(encoded), [
    { success: true, returnData: "0x" + "0".repeat(63) + "1" },
    { success: false, returnData: "0x" },
  ]);
});

test("rejects malformed multicall inputs and responses", () => {
  assert.throws(() => encodeAggregate3([{ target: "bad", callData: "0x" }]), /target/i);
  assert.throws(() => decodeAggregate3("0x1234"), /truncated|invalid/i);
});
