export function formatWalletConnectionError(error) {
  const candidates = typeof error === "string"
    ? [error]
    : [error?.shortMessage, error?.message, error?.cause?.shortMessage, error?.cause?.message, error?.error?.message]
        .filter((value) => typeof value === "string" && value.trim());
  const combined = candidates.join(" | ");

  if (/failed to publish (?:custom )?payload/i.test(combined)) {
    return "WalletConnect could not publish the pairing request to Reown's relay. Check that this browser or network allows secure WebSocket connections and that this preview domain is allowed in your Reown project. You can also try a browser-injected wallet.";
  }

  return candidates[0] || "Wallet connection failed. Check your wallet and try again.";
}
