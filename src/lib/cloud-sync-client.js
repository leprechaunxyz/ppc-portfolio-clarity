const EMPTY_STATE = {
  account: null,
  authenticated: false,
  cloudReviews: {},
  alertSubscriptions: {},
  alertEvents: [],
  notificationPreferences: { notifyElevated: true, notifyStandard: true },
  emailPreferences: { email: "", enabled: false, cadence: "immediate", providerConfigured: false, counts: { queued: 0, retry: 0, sent: 0, failed: 0 } },
  monitoringStatus: [],
  monitoringIntervalHours: 1,
  transferMonitoringIntervalMinutes: 5,
  pushEnabled: false,
};

function normalizeAddress(value) {
  const address = String(value || "").trim();
  return /^0x[a-fA-F0-9]{40}$/.test(address) ? address.toLowerCase() : null;
}

export function createCloudSyncClient({
  fetchImpl = (...args) => fetch(...args),
  getProvider = () => null,
  getLocalWatchlist = () => [],
  setLocalWatchlist = () => {},
  onState = () => {},
  onError = () => {},
} = {}) {
  let account = null;
  let generation = 0;
  let state = { ...EMPTY_STATE };

  const current = (address, token) => account === address && generation === token;
  const snapshot = () => ({
    ...state,
    cloudReviews: { ...state.cloudReviews },
    alertSubscriptions: { ...state.alertSubscriptions },
    alertEvents: [...state.alertEvents],
    notificationPreferences: { ...state.notificationPreferences },
    emailPreferences: { ...state.emailPreferences, counts: { ...state.emailPreferences.counts } },
    monitoringStatus: [...state.monitoringStatus],
  });
  const publish = () => onState(snapshot());

  async function requestJSON(path, options = {}) {
    const response = await fetchImpl(path, {
      credentials: "include",
      ...options,
      headers: { Accept: "application/json", ...(options.headers || {}) },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(payload.error || payload.message || "Cloud Sync request failed (HTTP " + response.status + ")."); error.status = response.status; throw error; }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Cloud Sync returned an invalid response.");
    return payload;
  }

  async function syncWatchlist(address, token, { pruneRemote = false } = {}) {
    let remote;
    try {
      remote = await requestJSON("/api/reviews?action=watchlist");
    } catch (error) {
      if (current(address, token)) onError(error);
      return;
    }
    if (!current(address, token)) return;
    const remoteItems = (Array.isArray(remote.watchlist) ? remote.watchlist : [])
      .map(item => ({
        address: item.address || item.token_address,
        name: item.name || item.issuer_name,
        symbol: item.symbol,
      }))
      .filter(item => normalizeAddress(item.address) && item.name && item.symbol);
    const localItems = (getLocalWatchlist() || [])
      .map(item => ({ ...item, address: normalizeAddress(item.address) }))
      .filter(item => item.address && item.name && item.symbol);
    const localAddresses = new Set(localItems.map(item => item.address));
    const retainedRemoteItems = pruneRemote
      ? remoteItems.filter(item => localAddresses.has(normalizeAddress(item.address)))
      : remoteItems;
    if (pruneRemote) {
      for (const item of remoteItems) {
        if (!current(address, token)) return;
        const key = normalizeAddress(item.address);
        if (localAddresses.has(key)) continue;
        try {
          await requestJSON("/api/reviews?action=watchlist", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tokenAddress: key }),
          });
        } catch (error) {
          if (current(address, token)) onError(error);
        }
      }
    }
    const merged = new Map();
    for (const item of [...localItems, ...retainedRemoteItems]) {
      const key = normalizeAddress(item.address);
      if (key && item.name && item.symbol) merged.set(key, { address: key, name: item.name, symbol: item.symbol });
    }
    const remoteAddresses = new Set(retainedRemoteItems.map(item => normalizeAddress(item.address)));
    for (const item of merged.values()) {
      if (!current(address, token)) return;
      if (remoteAddresses.has(normalizeAddress(item.address))) continue;
      try {
        await requestJSON("/api/reviews?action=watchlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tokenAddress: item.address, symbol: item.symbol, issuerName: item.name }),
        });
      } catch (error) {
        if (current(address, token)) onError(error);
      }
    }
    if (current(address, token)) setLocalWatchlist([...merged.values()]);
  }

  function syncWatchlistFromLocal() {
    const address = account;
    const token = generation;
    if (!address || !state.authenticated) return Promise.resolve(false);
    return syncWatchlist(address, token, { pruneRemote: true });
  }

  async function loadAuthenticatedData(address, token) {
    const results = await Promise.allSettled([
      requestJSON("/api/reviews"),
      requestJSON("/api/reviews?action=alerts"),
      requestJSON("/api/reviews?action=alert-events"),
      requestJSON("/api/reviews?action=notification-preferences"),
      requestJSON("/api/reviews?action=monitoring-status"),
      requestJSON("/api/reviews?action=email-preferences"),
      requestJSON("/api/reviews?action=email-delivery-status"),
    ]);
    if (!current(address, token)) return false;
    const reviews = results[0];
    if (reviews.status === "rejected") throw reviews.reason;
    const alerts = results[1].status === "fulfilled" ? results[1].value : { subscriptions: [], events: [] };
    const alertEvents = results[2].status === "fulfilled" ? results[2].value : {};
    const notification = results[3].status === "fulfilled" ? results[3].value : {};
    const monitoring = results[4].status === "fulfilled" ? results[4].value : {};
    const email = results[5].status === "fulfilled" ? results[5].value : {};
    const delivery = results[6].status === "fulfilled" ? results[6].value : {};
    state = {
      ...state,
      account: address,
      authenticated: true,
      cloudReviews: Object.fromEntries((reviews.value.reviews || []).map(item => [item.review_key, item])),
      alertSubscriptions: Object.fromEntries((alerts.subscriptions || [])
        .filter(item => Number(item.enabled) === 1 || item.enabled === true)
        .map(item => [String(item.symbol).toUpperCase(), item.min_priority || "all"])),
      alertEvents: Array.isArray(alertEvents.events) ? alertEvents.events : [],
      notificationPreferences: notification.preferences || { notifyElevated: true, notifyStandard: true },
      monitoringStatus: Array.isArray(monitoring.monitoring) ? monitoring.monitoring : [],
      monitoringIntervalHours: Number(monitoring.intervalHours) || 1,
      transferMonitoringIntervalMinutes: Number(monitoring.transferIntervalMinutes) || 5,
      emailPreferences: {
        email: email.preferences?.email || "",
        enabled: !!email.preferences?.enabled,
        cadence: email.preferences?.cadence || "immediate",
        providerConfigured: !!email.providerConfigured,
        counts: delivery.counts || { queued: 0, retry: 0, sent: 0, failed: 0 },
      },
      pushEnabled: false,
    };
    publish();
    await syncWatchlist(address, token);
    return current(address, token);
  }

  async function restoreSession(address, token) {
    let session;
    try { session = await requestJSON("/api/reviews?action=session"); }
    catch (error) { if (error.status === 401) return false; throw error; }
    if (!current(address, token)) return false;
    if (!session.authenticated || normalizeAddress(session.address) !== address) return false;
    return loadAuthenticatedData(address, token);
  }

  function setAccount(nextAccount) {
    const normalized = normalizeAddress(nextAccount);
    if (normalized === account) return Promise.resolve(false);
    const previousAccount = account;
    account = normalized;
    generation += 1;
    const token = generation;
    state = { ...EMPTY_STATE, account: normalized };
    publish();
    if (!normalized) {
      if (!previousAccount) return Promise.resolve(false);
      return requestJSON("/api/reviews?action=logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }).then(() => false).catch(error => {
        onError(error);
        return false;
      });
    }
    return restoreSession(normalized, token).catch(error => {
      if (current(normalized, token)) onError(error);
      return false;
    });
  }

  async function signOut() {
    const address = account;
    const token = generation;
    if (!address) return false;
    await requestJSON("/api/reviews?action=logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!current(address, token)) return false;
    state = { ...EMPTY_STATE, account: address };
    publish();
    return true;
  }

  async function signIn() {
    const address = account;
    const token = generation;
    if (!address) throw new Error("Connect a wallet before enabling Cloud Sync.");
    const provider = getProvider();
    if (!provider || typeof provider.request !== "function") throw new Error("Wallet signing provider is not ready. Reconnect your wallet and retry.");

    const challenge = await requestJSON("/api/reviews?action=challenge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address }),
    });
    if (!current(address, token)) throw new Error("Wallet account changed during sign-in. No signature was requested.");
    if (!challenge.message || !challenge.nonce) throw new Error(challenge.error || "Could not start secure sign-in.");
    const issuedAt = challenge.issuedAt || challenge.message.match(/Issued At: ([^\r\n]+)/)?.[1];
    const expiresAt = challenge.expiresAt || challenge.message.match(/Expiration Time: ([^\r\n]+)/)?.[1];
    const signature = await provider.request({ method: "personal_sign", params: [challenge.message, address] });
    if (!current(address, token)) throw new Error("Wallet account changed while signing. Verification was cancelled.");

    const verification = await requestJSON("/api/reviews?action=verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address, nonce: challenge.nonce, signature, issuedAt, expiresAt }),
    });
    if (!current(address, token)) throw new Error("Wallet account changed during verification. Sign in again with the active wallet.");
    if (!verification.authenticated) throw new Error(verification.error || "Sign-in was not verified.");
    const loaded = await loadAuthenticatedData(address, token);
    if (!current(address, token) || !loaded) throw new Error("Wallet account changed while Cloud Sync data was loading.");
    return snapshot();
  }

  async function refresh() {
    const address = account;
    const token = generation;
    if (!address || !state.authenticated || state.account !== address) throw new Error("Enable Cloud Sync for the active wallet first.");
    await loadAuthenticatedData(address, token);
    if (!current(address, token)) throw new Error("Wallet account changed while Cloud Sync was refreshing.");
    return snapshot();
  }

  function destroy() {
    generation += 1;
    account = null;
    state = { ...EMPTY_STATE };
    publish();
  }

  return { setAccount, signIn, signOut, refresh, syncWatchlistFromLocal, destroy, getState: snapshot };
}
