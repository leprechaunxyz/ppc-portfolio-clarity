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
