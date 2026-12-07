import test from "node:test";
import assert from "node:assert/strict";
import { formatWalletConnectionError } from "../lib/wallet-errors.js";

test("explains WalletConnect custom-payload relay failures without exposing request IDs", () => {
  const message = formatWalletConnectionError(new Error("Failed to publish custom payload, please try again. id:1796637181190225408 tag:undefined"));
  assert.match(message, /Reown's relay/);
  assert.match(message, /secure WebSocket/);
  assert.match(message, /preview domain/);
  assert.doesNotMatch(message, /1796637181190225408/);
});

test("preserves useful wallet provider errors", () => {
  assert.equal(formatWalletConnectionError(new Error("User rejected request")), "User rejected request");
});

test("uses a safe fallback for empty wallet errors", () => {
  assert.match(formatWalletConnectionError(null), /Wallet connection failed/);
});

test("detects relay failures nested under a generic provider short message", () => {
  const message = formatWalletConnectionError({
    shortMessage: "Wallet request failed",
    cause: { message: "Failed to publish custom payload. id:opaque" },
  });
  assert.match(message, /Reown's relay/);
  assert.doesNotMatch(message, /opaque/);
});
