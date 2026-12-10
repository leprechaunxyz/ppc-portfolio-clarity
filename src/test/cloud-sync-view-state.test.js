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

test("Cloud Sync refresh preserves notification preferences and delivery status for the same wallet", () => {
  const current = {
    account: A,
    pushEnabled: true,
    notificationPreferences: { notifyElevated: false, notifyStandard: true },
    emailPreferences: { email: "owner@example.com", enabled: true, counts: { sent: 3 }, recentFailures: [] },
    pushDeliveryStatus: { counts: { failed: 1 }, providerConfigured: true, recentFailures: [{ error: "temporary failure" }] },
  };
  const next = mergeCloudSyncViewState({ account: A, authenticated: true }, current);
  assert.deepEqual(next.notificationPreferences, current.notificationPreferences);
  assert.deepEqual(next.emailPreferences, current.emailPreferences);
  assert.deepEqual(next.pushDeliveryStatus, current.pushDeliveryStatus);
});

test("Cloud Sync account changes do not leak notification preferences or delivery status", () => {
  const current = {
    account: A,
    pushEnabled: true,
    notificationPreferences: { notifyElevated: false, notifyStandard: false },
    emailPreferences: { email: "private@example.com", enabled: true },
    pushDeliveryStatus: { counts: { sent: 99 }, providerConfigured: true },
  };
  const next = mergeCloudSyncViewState({ account: B, authenticated: false }, current);
  assert.deepEqual(next.notificationPreferences, { notifyElevated: true, notifyStandard: true });
  assert.equal(next.emailPreferences.email, "");
  assert.equal(next.pushDeliveryStatus.counts.sent, 0);
});
