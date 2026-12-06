const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11";
const word = (value) => BigInt(value).toString(16).padStart(64, "0");

function encodeBytes(hex) {
  const value = String(hex || "0x").replace(/^0x/, "").toLowerCase();
  if (!/^(?:[a-f0-9]{2})*$/.test(value)) throw new Error("Invalid call data");
  return word(value.length / 2) + value.padEnd(Math.ceil(value.length / 64) * 64, "0");
}

function encodeAggregate3(calls) {
  if (!Array.isArray(calls) || calls.length > 500) throw new Error("Invalid Multicall batch size");
  const tuples = calls.map(({ target, callData }) => {
    const address = String(target || "").replace(/^0x/, "").toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(address)) throw new Error("Invalid Multicall target");
    return address.padStart(64, "0") + word(1) + word(96) + encodeBytes(callData);
  });
  let offset = calls.length * 32;
  const offsets = tuples.map((tuple) => {
    const current = word(offset);
    offset += tuple.length / 2;
    return current;
  });
  return "0x82ad56cb" + word(32) + word(calls.length) + offsets.join("") + tuples.join("");
}

function decodeAggregate3(raw) {
  if (typeof raw !== "string" || !/^0x[0-9a-f]+$/i.test(raw)) throw new Error("Invalid Multicall response");
  const data = raw.slice(2);
  const read = (offset) => {
    if (!Number.isSafeInteger(offset) || offset < 0 || offset + 64 > data.length) throw new Error("Truncated Multicall response");
    return BigInt("0x" + data.slice(offset, offset + 64));
  };
  const arrayStart = Number(read(0)) * 2;
  const length = Number(read(arrayStart));
  if (!Number.isSafeInteger(length) || length < 0 || length > 500) throw new Error("Invalid Multicall result count");
  const offsetsStart = arrayStart + 64;
  const results = [];
  for (let i = 0; i < length; i++) {
    const tupleStart = offsetsStart + Number(read(offsetsStart + i * 64)) * 2;
    const success = read(tupleStart) === 1n;
    const bytesOffset = Number(read(tupleStart + 64)) * 2;
    const bytesStart = tupleStart + bytesOffset;
    const bytesLength = Number(read(bytesStart));
    const bytesHex = data.slice(bytesStart + 64, bytesStart + 64 + bytesLength * 2);
    if (bytesHex.length !== bytesLength * 2) throw new Error("Truncated Multicall result bytes");
    results.push({ success, returnData: "0x" + bytesHex });
  }
  return results;
}

module.exports = { MULTICALL3, encodeAggregate3, decodeAggregate3 };
