import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const forbiddenWalletOperations = /eth_sendTransaction|personal_sign|eth_signTypedData(?:_v[0-9]+)?|sendTransaction\s*\(|signMessage\s*\(|signTypedData\s*\(|\.approve\s*\(/i;

test("connected wallet address opens account controls instead of disconnecting", () => {
  const source = read("../app/components/WalletConnect.js");
  assert.match(source, /kit\.open\(\{\s*view:\s*["']Connect["']\s*\}\)/);
  assert.match(source, /kit\.open\(\{view:"Account"\}\)/);
  assert.match(source, /onClick=\{address\?openAccount:connect\}/);
  assert.match(source, /appKit\.subscribeNetwork/);
  assert.match(source, /kit\.switchNetwork\(base\)/);
  assert.match(source, /chainId!==8453/);
  assert.doesNotMatch(source, /onClick=\{address\?disconnect/);
  assert.doesNotMatch(source, forbiddenWalletOperations);
});

test("AppKit is configured for Base wallet discovery without transaction helpers", () => {
  const source = read("../appkit.js");
  assert.match(source, /networks:\s*\[base\]/);
  assert.match(source, /defaultNetwork:\s*base/);
  assert.match(source, /enableWalletConnect:\s*true/);
  assert.doesNotMatch(source, forbiddenWalletOperations);
});

test("portfolio scanner uses public eth_call reads and contains no signing or transaction path", () => {
  const source = read("../api/portfolio.js");
  assert.match(source, /method:\s*["']eth_call["']/);
  assert.match(source, /balanceOf/);
  assert.doesNotMatch(source, forbiddenWalletOperations);
});
