import test from "node:test";
import assert from "node:assert/strict";
import { mergeCloudSyncViewState } from "../lib/cloud-sync-view-state.js";

const A = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const B = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

test("Cloud Sync refresh preserves push status for the same authenticated wallet", () => {
  const next = mergeCloudSyncViewState({ account:A, authenticated:true, pushEnabled:false }, { account:A, pushEnabled:true });
  assert.equal(next.pushEnabled,true);
});

test("Cloud Sync account changes clear push status from the previous wallet", () => {
  const next = mergeCloudSyncViewState({ account:B, authenticated:false, pushEnabled:false }, { account:A, pushEnabled:true });
  assert.equal(next.pushEnabled,false);
});

test("Cloud Sync disconnect clears push status", () => {
  const next = mergeCloudSyncViewState({ account:null, authenticated:false, pushEnabled:false }, { account:A, pushEnabled:true });
  assert.equal(next.pushEnabled,false);
});
