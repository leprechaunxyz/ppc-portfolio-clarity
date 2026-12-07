export function formatWalletConnectionError(error) {
  const message = typeof error === "string"
    ? error
    : error?.shortMessage || error?.message || "";

  if (/failed to publish (?:custom )?payload/i.test(message)) {
    return "WalletConnect could not publish the pairing request to Reown's relay. Check that this browser or network allows secure WebSocket connections and that this preview domain is allowed in your Reown project. You can also try a browser-injected wallet.";
  }

  return message || "Wallet connection failed. Check your wallet and try again.";
}
