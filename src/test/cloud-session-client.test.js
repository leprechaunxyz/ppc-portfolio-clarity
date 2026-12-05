import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const bundle = await readFile(new URL("../public/assets/index-CzdTiGqH.js", import.meta.url), "utf8");

test("wallet account changes clear account-scoped Cloud Sync state", () => {
  const accountChange = bundle.match(/s!==n\.account&&\(n\.account=s,[\s\S]{0,900}?s\?\(ns\(s\)/);
  assert.ok(accountChange, "wallet account subscription should reset state before restoring the new session");
  for (const field of [
    "n.authenticated=!1",
    "n.cloudReviews={}",
    "n.alertSubscriptions={}",
    "n.alertEvents=[]",
    "n.emailPreferences=",
    "n.monitoringStatus=[]",
    "n.pushEnabled=!1",
  ]) assert.ok(accountChange[0].includes(field), `account switch must clear ${field}`);
});

test("late session restore cannot authenticate a wallet that is no longer connected", () => {
  assert.ok(
    bundle.includes("n.account?.toLowerCase()!==e.toLowerCase()"),
    "session restore must compare the requested address to the currently connected wallet",
  );
});


test("wallet account changes cancel a pending challenge before requesting a signature", () => {
  const start = bundle.indexOf("async function ls()");
  const end = bundle.indexOf("function Ae(){", start);
  const signIn = bundle.slice(start, end);
  const changed = signIn.indexOf("Wallet account changed during sign-in. No signature was requested.");
  const sign = signIn.indexOf('method:"personal_sign"');
  assert.ok(start >= 0 && end > start, "sign-in handler should be present");
  assert.ok(changed >= 0 && changed < sign, "challenge response must be discarded before asking the wallet to sign");
});

test("wallet account changes after signing prevent challenge verification", () => {
  const start = bundle.indexOf("async function ls()");
  const end = bundle.indexOf("function Ae(){", start);
  const signIn = bundle.slice(start, end);
  const signed = signIn.indexOf("Wallet account changed while signing. Verification was cancelled.");
  const verify = signIn.indexOf("/api/reviews?action=verify");
  assert.ok(signed >= 0 && signed < verify, "signature must not be submitted for a wallet that is no longer active");
});

test("late verification and data responses cannot populate a different wallet session", () => {
  const start = bundle.indexOf("async function ls()");
  const end = bundle.indexOf("function Ae(){", start);
  const signIn = bundle.slice(start, end);
  const verified = signIn.indexOf("Wallet account changed during verification. Sign in again with the active wallet.");
  const auth = signIn.indexOf("n.authenticated=!0");
  assert.ok(verified >= 0 && verified < auth, "verification result must be checked before setting authenticated state");
  assert.ok((signIn.match(/n\.account\?\.toLowerCase\(\)!==e/g) || []).length >= 5,
    "account identity must be rechecked after asynchronous account-scoped requests");
});
