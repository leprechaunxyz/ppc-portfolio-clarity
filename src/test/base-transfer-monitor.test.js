import test from "node:test";
import assert from "node:assert/strict";
import {
  BASE_CHAIN_ID,
  ERC20_TRANSFER_TOPIC,
  buildTransferLogFilters,
  decodeTransferLog,
  formatTokenAmount,
  normalizeWalletTopic,
  normalizeAlchemyAssetTransfer,
  splitBlockRange,
} from "../lib/base-transfer-monitor.js";

const token = "0x1111111111111111111111111111111111111111";
const wallet = "0x2222222222222222222222222222222222222222";
const external = "0x3333333333333333333333333333333333333333";

test("targets Base and builds separate sender and receiver log filters", () => {
  assert.equal(BASE_CHAIN_ID, 8453);
  const filters = buildTransferLogFilters({ tokenAddress: token, wallets: [wallet, wallet], fromBlock: 10, toBlock: 20 });
  assert.equal(filters.length, 2);
  assert.deepEqual(filters[0].topics, [ERC20_TRANSFER_TOPIC, [normalizeWalletTopic(wallet)]]);
  assert.deepEqual(filters[1].topics, [ERC20_TRANSFER_TOPIC, null, [normalizeWalletTopic(wallet)]]);
  assert.equal(filters[0].fromBlock, "0xa");
  assert.equal(filters[0].toBlock, "0x14");
});

test("rejects malformed token addresses, wallets and block ranges", () => {
  assert.throws(() => buildTransferLogFilters({ tokenAddress: "AAPLX", wallets: [wallet], fromBlock: 1, toBlock: 2 }));
  assert.throws(() => buildTransferLogFilters({ tokenAddress: token, wallets: ["0x123"], fromBlock: 1, toBlock: 2 }));
  assert.throws(() => buildTransferLogFilters({ tokenAddress: token, wallets: [wallet], fromBlock: 3, toBlock: 2 }));
});

test("decodes ERC-20 transfer logs without converting token amounts to floating point", () => {
  const log = {
    address: token,
    topics: [
      ERC20_TRANSFER_TOPIC,
      normalizeWalletTopic(wallet),
      normalizeWalletTopic(external),
    ],
    data: "0x" + (1250000n).toString(16).padStart(64, "0"),
    transactionHash: "0x" + "a".repeat(64),
    logIndex: "0x2",
    blockNumber: "0x100",
  };
  const decoded = decodeTransferLog(log);
  assert.equal(decoded.address, token);
  assert.equal(decoded.from, wallet);
  assert.equal(decoded.to, external);
  assert.equal(decoded.amountRaw, "1250000");
  assert.equal(decoded.blockNumber, 256);
  assert.equal(formatTokenAmount(decoded.amountRaw, 6), "1.25");
});

test("rejects malformed transfer logs and invalid token decimals", () => {
  assert.throws(() => decodeTransferLog({}));
  assert.equal(formatTokenAmount("12345", 99), "12345 base units");
  assert.equal(formatTokenAmount("100", 0), "100");
});

test("splits scan windows into bounded inclusive block ranges", () => {
  assert.deepEqual(splitBlockRange(100, 650, 250), [
    { fromBlock: 100, toBlock: 349 },
    { fromBlock: 350, toBlock: 599 },
    { fromBlock: 600, toBlock: 650 },
  ]);
  assert.throws(() => splitBlockRange(0, 10, 5000));
});

test("rejects Transfer event data that is not a 32-byte uint256", () => {
  const log = {
    address: token,
    topics: [ERC20_TRANSFER_TOPIC, normalizeWalletTopic(wallet), normalizeWalletTopic(external)],
    data: "0x01",
    transactionHash: "0x" + "b".repeat(64),
    logIndex: "0x0",
    blockNumber: "0x100",
  };
  assert.throws(() => decodeTransferLog(log), /Malformed ERC-20 Transfer log/);
});

test("binds decoded transfer logs to the queried token and inclusive block range", () => {
  const log = {
    address: token,
    topics: [ERC20_TRANSFER_TOPIC, normalizeWalletTopic(wallet), normalizeWalletTopic(external)],
    data: "0x" + "0".repeat(63) + "1",
    transactionHash: "0x" + "b".repeat(64),
    logIndex: "0x0",
    blockNumber: "0x100",
  };
  assert.equal(decodeTransferLog(log, { tokenAddress: token, fromBlock: 255, toBlock: 256 }).blockNumber, 256);
  assert.throws(() => decodeTransferLog(log, { tokenAddress: external }));
  assert.throws(() => decodeTransferLog(log, { tokenAddress: token, fromBlock: 257, toBlock: 300 }));
  assert.throws(() => decodeTransferLog(log, { tokenAddress: token, fromBlock: 1, toBlock: 255 }));
});


test("formats Base RPC HTTP errors with method and safe provider detail", async () => {
  const { formatBaseRpcHttpError } = await import("../lib/base-transfer-monitor.js");
  const error = formatBaseRpcHttpError("eth_getLogs", 400, JSON.stringify({error:{message:"Invalid params: block range is too large"}}));
  assert.equal(error, "Base RPC eth_getLogs returned HTTP 400: Invalid params: block range is too large");
});

test("redacts URLs and long credentials from Base RPC error details", async () => {
  const { formatBaseRpcHttpError } = await import("../lib/base-transfer-monitor.js");
  const secret = "A".repeat(32);
  const error = formatBaseRpcHttpError("eth_getLogs", 400, JSON.stringify({error:{message:"Request rejected https://base-mainnet.example/v2/"+secret}}));
  assert.match(error, /Base RPC eth_getLogs returned HTTP 400/);
  assert.match(error, /\[redacted URL\]/);
  assert.doesNotMatch(error, new RegExp(secret));
});

test("does not echo non-JSON RPC error bodies", async () => {
  const { formatBaseRpcHttpError } = await import("../lib/base-transfer-monitor.js");
  const error = formatBaseRpcHttpError("eth_getLogs", 400, "sensitive raw response");
  assert.equal(error, "Base RPC eth_getLogs returned HTTP 400");
});


test("normalizes Alchemy ERC-20 transfer pages without floating-point amounts", () => {
  const hash = "0x" + "c".repeat(64);
  const transfer = {
    category: "erc20",
    uniqueId: hash + ":log:2",
    hash,
    blockNum: "0x100",
    from: wallet,
    to: external,
    rawContract: {
      address: token,
      value: "0x1312d0",
      decimal: "0x6",
    },
  };
  const decoded = normalizeAlchemyAssetTransfer(transfer, {
    tokenAddress: token,
    fromBlock: 255,
    toBlock: 256,
  });
  assert.deepEqual(decoded, {
    address: token,
    from: wallet,
    to: external,
    amountRaw: "1250000",
    transactionHash: hash,
    logIndex: "0x2",
    blockNumber: 256,
  });
});

test("rejects malformed or out-of-range Alchemy transfer records", () => {
  const hash = "0x" + "d".repeat(64);
  const transfer = {
    category: "erc20",
    uniqueId: hash + ":log:0",
    hash,
    blockNum: "0x100",
    from: wallet,
    to: external,
    rawContract: { address: token, value: "0x1", decimal: "0x6" },
  };
  assert.throws(() => normalizeAlchemyAssetTransfer(transfer, { tokenAddress: external }), /expected token contract/);
  assert.throws(() => normalizeAlchemyAssetTransfer(transfer, { fromBlock: 257, toBlock: 300 }), /before the requested block range/);
  assert.throws(() => normalizeAlchemyAssetTransfer({ ...transfer, uniqueId: hash + ":external" }), /Malformed Alchemy/);
});


test("bounds provider-supplied Alchemy amount, block and log-index integers before BigInt conversion", () => {
  const hash = "0x" + "e".repeat(64);
  const transfer = {
    category: "erc20",
    uniqueId: hash + ":log:0",
    hash,
    blockNum: "0x100",
    from: wallet,
    to: external,
    rawContract: { address: token, value: "0x1", decimal: "0x6" },
  };
  assert.throws(() => normalizeAlchemyAssetTransfer({
    ...transfer, rawContract: { ...transfer.rawContract, value: "0x" + "f".repeat(65) }
  }), /Malformed Alchemy/);
  assert.throws(() => normalizeAlchemyAssetTransfer({
    ...transfer, blockNum: "0x" + "1".repeat(1000)
  }), /Malformed Alchemy/);
  assert.throws(() => normalizeAlchemyAssetTransfer({
    ...transfer, uniqueId: hash + ":log:" + "9".repeat(1000)
  }), /Malformed Alchemy/);

  const log = {
    address: token,
    topics: [ERC20_TRANSFER_TOPIC, normalizeWalletTopic(wallet), normalizeWalletTopic(external)],
    data: "0x" + "0".repeat(63) + "1",
    transactionHash: hash,
    logIndex: "0x" + "f".repeat(1000),
    blockNumber: "0x100",
  };
  assert.throws(() => decodeTransferLog(log), /Malformed ERC-20 Transfer log/);
  assert.throws(() => decodeTransferLog({ ...log, logIndex: "0x0", blockNumber: "0x" + "1".repeat(1000) }), /Malformed ERC-20 Transfer log/);
});


test("rejects non-canonical indexed addresses and extra topics in Transfer logs", () => {
  const valid = {
    address: token,
    topics: [ERC20_TRANSFER_TOPIC, normalizeWalletTopic(wallet), normalizeWalletTopic(external)],
    data: "0x" + "0".repeat(63) + "1",
    transactionHash: "0x" + "c".repeat(64),
    logIndex: "0x1",
    blockNumber: "0x100",
  };
  const malformedFrom = { ...valid, topics: [valid.topics[0], "0x" + "1".repeat(24) + wallet.slice(2), valid.topics[2]] };
  assert.throws(() => decodeTransferLog(malformedFrom), /Malformed ERC-20 Transfer log/);
  const malformedTo = { ...valid, topics: [valid.topics[0], valid.topics[1], "0x" + "f".repeat(24) + external.slice(2)] };
  assert.throws(() => decodeTransferLog(malformedTo), /Malformed ERC-20 Transfer log/);
  assert.throws(() => decodeTransferLog({ ...valid, topics: [...valid.topics, "0x" + "0".repeat(64)] }), /Malformed ERC-20 Transfer log/);
});
