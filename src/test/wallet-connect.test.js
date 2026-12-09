import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/components/WalletConnect.js", import.meta.url), "utf8");

test("wallet account button opens account controls and does not disconnect implicitly", () => {
  assert.match(source, /address\?openAccount:connect/);
  assert.match(source, /kit\.open\(\{view:"Account"\}\)/);
  assert.doesNotMatch(source, /disconnect\(/i);
});

test("wallet network and account subscriptions track changes without a page reload", () => {
  assert.match(source, /appKit\.subscribeNetwork/);
  assert.match(source, /appKit\.subscribeAccount/);
  assert.match(source, /const nextAddress=state\?\.isConnected\s*&&\s*state\?\.address\s*\?\s*state\.address\s*:\s*""/);
  assert.match(source, /setAddress\(nextAddress\)/);
  assert.match(source, /localStorage\.setItem\("ppc:connected-wallet-address",nextAddress\)/);
  assert.match(source, /new CustomEvent\("ppc:wallet-account-changed"/);
  assert.match(source, /await kit\.switchNetwork\(base\)/);
});

test("wallet connection and rejected network-switch errors are surfaced safely", () => {
  assert.match(source, /catch\(e\)\{setError\(formatWalletConnectionError\(e\)\)/);
  assert.match(source, /CONNECT_ERROR/);
});
