export const BASE_CHAIN_ID = 8453;
export const ERC20_TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const HEX = /^0x[0-9a-fA-F]+$/;

export function normalizeWalletTopic(address) {
  const normalized = String(address || "").toLowerCase();
  if (!ADDRESS.test(normalized)) throw new Error("A valid wallet address is required.");
  return "0x" + normalized.slice(2).padStart(64, "0");
}

export function normalizeAlchemyAssetTransfer(transfer, expected = {}) {
  const transactionHash = String(transfer?.hash || "").toLowerCase();
  const uniqueId = String(transfer?.uniqueId || "");
  const match = uniqueId.match(/^(0x[a-f0-9]{64}):log:(\d+)$/i);
  const address = String(transfer?.rawContract?.address || "").toLowerCase();
  const from = String(transfer?.from || "").toLowerCase();
  const to = String(transfer?.to || "").toLowerCase();
  const rawValue = String(transfer?.rawContract?.value || "");
  const blockValue = String(transfer?.blockNum || "");
  if (String(transfer?.category || "").toLowerCase() !== "erc20" ||
      !/^0x[a-f0-9]{64}$/i.test(transactionHash) || !match ||
      match[1].toLowerCase() !== transactionHash ||
      !ADDRESS.test(address) || !ADDRESS.test(from) || !ADDRESS.test(to) ||
      !/^0x[0-9a-f]+$/i.test(rawValue) || !/^0x[0-9a-f]+$/i.test(blockValue)) {
    throw new Error("Malformed Alchemy ERC-20 transfer record.");
  }
  const amount = BigInt(rawValue);
  const blockNumber = Number(BigInt(blockValue));
  const logIndexNumber = Number(match[2]);
  if (!Number.isSafeInteger(blockNumber) || blockNumber < 0 ||
      !Number.isSafeInteger(logIndexNumber) || logIndexNumber < 0) {
    throw new Error("Invalid Alchemy transfer block or log index.");
  }
  if (expected.tokenAddress && String(expected.tokenAddress).toLowerCase() !== address) {
    throw new Error("Alchemy transfer does not match the expected token contract.");
  }
  if (expected.fromBlock !== undefined && (!Number.isSafeInteger(expected.fromBlock) || blockNumber < expected.fromBlock)) {
    throw new Error("Alchemy transfer is before the requested block range.");
  }
  if (expected.toBlock !== undefined && (!Number.isSafeInteger(expected.toBlock) || blockNumber > expected.toBlock)) {
    throw new Error("Alchemy transfer is after the requested block range.");
  }
  return {
    address,
    from,
    to,
    amountRaw: amount.toString(),
    transactionHash,
    logIndex: "0x" + logIndexNumber.toString(16),
    blockNumber,
  };
}

export function buildTokenTransferLogFilter({ tokenAddress, fromBlock, toBlock }) {
  const token = String(tokenAddress || "").toLowerCase();
  if (!ADDRESS.test(token)) throw new Error("A verified token contract address is required.");
  if (!Number.isSafeInteger(fromBlock) || !Number.isSafeInteger(toBlock) || fromBlock < 0 || toBlock < fromBlock) {
    throw new Error("A valid inclusive block range is required.");
  }
  if (toBlock - fromBlock + 1 > 10) {
    throw new Error("Alchemy Free-tier eth_getLogs ranges cannot exceed 10 blocks.");
  }
  return {
    address: token,
    fromBlock: "0x" + fromBlock.toString(16),
    toBlock: "0x" + toBlock.toString(16),
    topics: [ERC20_TRANSFER_TOPIC],
  };
}

export function buildTransferLogFilters({ tokenAddress, wallets, fromBlock, toBlock }) {
  const token = String(tokenAddress || "").toLowerCase();
  if (!ADDRESS.test(token)) throw new Error("A verified token contract address is required.");
  if (!Number.isSafeInteger(fromBlock) || !Number.isSafeInteger(toBlock) || fromBlock < 0 || toBlock < fromBlock) {
    throw new Error("A valid inclusive block range is required.");
  }
  const walletTopics = [...new Set((wallets || []).map(normalizeWalletTopic))];
  if (!walletTopics.length) return [];
  const base = {
    address: token,
    fromBlock: "0x" + fromBlock.toString(16),
    toBlock: "0x" + toBlock.toString(16),
  };
  return [
    { ...base, topics: [ERC20_TRANSFER_TOPIC, walletTopics] },
    { ...base, topics: [ERC20_TRANSFER_TOPIC, null, walletTopics] },
  ];
}

export function decodeTransferLog(log, expected = {}) {
  const topics = Array.isArray(log?.topics) ? log.topics : [];
  const txHash = String(log?.transactionHash || "").toLowerCase();
  const logIndex = String(log?.logIndex || "").toLowerCase();
  const address = String(log?.address || "").toLowerCase();
  if (!ADDRESS.test(address) || !/^0x[0-9a-f]{64}$/.test(txHash) || !HEX.test(logIndex) ||
      topics.length < 3 || String(topics[0]).toLowerCase() !== ERC20_TRANSFER_TOPIC ||
      !/^0x[0-9a-f]{64}$/i.test(String(topics[1])) || !/^0x[0-9a-f]{64}$/i.test(String(topics[2])) ||
      !/^0x[0-9a-f]{64}$/i.test(String(log?.data || ""))) {
    throw new Error("Malformed ERC-20 Transfer log.");
  }
  const from = "0x" + String(topics[1]).slice(-40).toLowerCase();
  const to = "0x" + String(topics[2]).slice(-40).toLowerCase();
  const amount = BigInt(log.data);
  const blockNumber = Number(BigInt(log.blockNumber));
  if (!Number.isSafeInteger(blockNumber) || blockNumber < 0) throw new Error("Invalid transfer block number.");
  if (expected.tokenAddress && String(expected.tokenAddress).toLowerCase() !== address) {
    throw new Error("Transfer log does not match the expected token contract.");
  }
  if (expected.fromBlock !== undefined && (!Number.isSafeInteger(expected.fromBlock) || blockNumber < expected.fromBlock)) {
    throw new Error("Transfer log is before the requested block range.");
  }
  if (expected.toBlock !== undefined && (!Number.isSafeInteger(expected.toBlock) || blockNumber > expected.toBlock)) {
    throw new Error("Transfer log is after the requested block range.");
  }
  return {
    address,
    from,
    to,
    amountRaw: amount.toString(),
    transactionHash: txHash,
    logIndex,
    blockNumber,
  };
}

export function formatTokenAmount(rawAmount, decimals) {
  const amount = BigInt(rawAmount);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return amount.toString() + " base units";
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  if (decimals === 0) return (negative ? "-" : "") + absolute.toString();
  const digits = absolute.toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return (negative ? "-" : "") + whole + (fraction ? "." + fraction : "");
}

export function splitBlockRange(fromBlock, toBlock, maxSpan = 250) {
  if (!Number.isSafeInteger(fromBlock) || !Number.isSafeInteger(toBlock) || fromBlock < 0 || toBlock < fromBlock ||
      !Number.isSafeInteger(maxSpan) || maxSpan < 1 || maxSpan > 2000) {
    throw new Error("Invalid block scan range.");
  }
  const ranges = [];
  for (let start = fromBlock; start <= toBlock; start += maxSpan) {
    ranges.push({ fromBlock: start, toBlock: Math.min(toBlock, start + maxSpan - 1) });
  }
  return ranges;
}


export function formatBaseRpcHttpError(method, status, responseBody = "") {
  let detail = "";
  try {
    const payload = JSON.parse(String(responseBody || ""));
    detail = String(payload?.error?.message || payload?.message || "");
  } catch {}
  detail = detail
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[redacted URL]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[redacted token]")
    .slice(0, 160);
  return "Base RPC " + String(method || "request") + " returned HTTP " + Number(status) + (detail ? ": " + detail : "");
}
