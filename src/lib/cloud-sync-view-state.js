export function mergeCloudSyncViewState(next, current) {
  const sameAccount = Boolean(next?.account && next.account === current?.account);
  return {
    ...current,
    ...next,
    pushEnabled: Boolean(sameAccount && current?.pushEnabled),
    notificationPreferences: sameAccount
      ? current?.notificationPreferences || { notifyElevated: true, notifyStandard: true }
      : { notifyElevated: true, notifyStandard: true },
    emailPreferences: sameAccount
      ? current?.emailPreferences || { email: "", enabled: false, cadence: "immediate", counts: { queued: 0, retry: 0, sent: 0, failed: 0 }, recentFailures: [] }
      : { email: "", enabled: false, cadence: "immediate", counts: { queued: 0, retry: 0, sent: 0, failed: 0 }, recentFailures: [] },
    pushDeliveryStatus: sameAccount
      ? current?.pushDeliveryStatus || { counts: { queued: 0, retry: 0, sent: 0, failed: 0, expired: 0, cancelled: 0 }, providerConfigured: false, recentFailures: [] }
      : { counts: { queued: 0, retry: 0, sent: 0, failed: 0, expired: 0, cancelled: 0 }, providerConfigured: false, recentFailures: [] },
  };
}
