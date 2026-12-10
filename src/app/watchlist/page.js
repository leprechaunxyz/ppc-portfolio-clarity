"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./watchlist.module.css";
import Pagination from "../components/Pagination";
import AssetIdentity from "../components/AssetIdentity";

const STORAGE_KEY = "ppc-watchlist";

function readSaved() {
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value.filter((item) => item?.address && item?.symbol) : [];
  } catch {
    return [];
  }
}

export default function WatchlistPage() {
  const [query, setQuery] = useState("");
  const [registry, setRegistry] = useState([]);
  const [saved, setSaved] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resultsPage,setResultsPage] = useState(1);
  const [savedPage,setSavedPage] = useState(1);
  const [alertSubscriptions,setAlertSubscriptions] = useState({});
  const [alertsAuthenticated,setAlertsAuthenticated] = useState(false);
  const [alertsLoading,setAlertsLoading] = useState(true);
  const [alertBusy,setAlertBusy] = useState({});

  useEffect(() => {
    setSaved(readSaved());
    let active = true;
    fetch("/api/assets", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("The verified asset directory is temporarily unavailable.");
        return response.json();
      })
      .then((payload) => {
        if (!active) return;
        const tokens = Array.isArray(payload.tokens) ? payload.tokens : Array.isArray(payload.assets) ? payload.assets : [];
        const normalized = [...new Map(tokens.map((token) => {
          const address = String(token?.address || token?.contract_address || token?.contractAddress || "").toLowerCase();
          const symbol = String(token?.symbol || token?.ticker || "").trim();
          const name = String(token?.name || token?.issuerName || token?.company_name || symbol).trim();
          return [address, { address, name, symbol, icon: token?.icon || token?.icon_url || null }];
        }))].map(([, token]) => token).filter((token) => /^0x[a-f0-9]{40}$/.test(token.address) && token.name && token.symbol);
        setRegistry(normalized);
      })
      .catch((cause) => active && setError(cause.message || "Could not load supported companies."))
      .finally(() => active && setLoading(false));
    const onStorage = (event) => {
      if (event.key === STORAGE_KEY) setSaved(readSaved());
    };
    const onReconciled = () => setSaved(readSaved());
    const onAgentUpdate = (event) => {
      const next = event.detail;
      if (!next || typeof next !== "object") return;
      setAlertsAuthenticated(!!next.authenticated);
      setAlertSubscriptions(next.authenticated && next.alertSubscriptions ? next.alertSubscriptions : {});
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("ppc:watchlist-reconciled", onReconciled);
    window.addEventListener("ppc:agent-monitoring-updated", onAgentUpdate);
    fetch("/api/reviews?action=session", { credentials: "include", cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Cloud Sync session could not be checked.");
        return response.json();
      })
      .then(async session => {
        if (!active) return;
        if (!session.authenticated) {
          setAlertsAuthenticated(false);
          setAlertSubscriptions({});
          return;
        }
        const response = await fetch("/api/reviews?action=alerts", { credentials: "include", cache: "no-store" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Alert preferences could not be loaded.");
        if (!active) return;
        setAlertsAuthenticated(true);
        setAlertSubscriptions(Object.fromEntries((payload.subscriptions || [])
          .filter(item => Number(item.enabled) === 1 || item.enabled === true)
          .map(item => [String(item.symbol).toUpperCase(), item.min_priority || "all"])));
      })
      .catch(cause => active && setError(current => current || (cause.message || "Alert preferences could not be loaded.")))
      .finally(() => active && setAlertsLoading(false));
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("ppc:watchlist-reconciled", onReconciled);
      window.removeEventListener("ppc:agent-monitoring-updated", onAgentUpdate);
    };
  }, []);

  const persist = useCallback((next) => {
    setSaved(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("ppc:watchlist-updated", { detail: next }));
  }, []);

  useEffect(()=>setResultsPage(1),[query]);
  const savedAddresses = useMemo(() => new Set(saved.map((item) => item.address.toLowerCase())), [saved]);
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return registry.filter((item) => String(item.name || "").toLowerCase().includes(needle) || String(item.symbol || "").toLowerCase().includes(needle));
  }, [query, registry]);

  function addCompany(company) {
    if (savedAddresses.has(company.address.toLowerCase())) return;
    const next = [...saved, { address: company.address, name: company.name, symbol: company.symbol, icon: company.icon || null }];
    persist(next);
    setNotice(company.name + " added to your Watchlist.");
  }

  function removeCompany(address) {
    const next = saved.filter((item) => item.address.toLowerCase() !== address.toLowerCase());
    persist(next);
    setNotice("Company removed from your Watchlist.");
  }

  async function toggleAssetAlert(company, enabled) {
    const symbol = String(company.symbol || "").trim().toUpperCase();
    if (!alertsAuthenticated) {
      setNotice("Enable Cloud Sync from the app header to manage wallet-scoped alerts.");
      return;
    }
    setAlertBusy(current => ({ ...current, [symbol]: true }));
    setError("");
    try {
      const response = await fetch("/api/reviews?action=alerts", {
        method: enabled ? "POST" : "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ symbol, tokenAddress: company.address, enabled, minPriority: "all" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not update this asset's alert subscription.");
      setAlertSubscriptions(current => {
        const next = { ...current };
        if (enabled) next[symbol] = payload.minPriority || "all";
        else delete next[symbol];
        return next;
      });
      setNotice(enabled ? symbol + " alerts enabled." : symbol + " alerts disabled.");
      window.dispatchEvent(new CustomEvent("ppc:watchlist-alert-updated", { detail: { symbol, enabled } }));
    } catch (cause) {
      setError(cause.message || "Could not update this asset's alert subscription.");
    } finally {
      setAlertBusy(current => ({ ...current, [symbol]: false }));
    }
  }

  return (
    <>
      <section className={styles.heading}>
        <div className={styles.eyebrow}>COMPANY DISCOVERY</div>
        <h1>Companies you follow</h1>
        <p>Find supported stock-linked tokens and save the companies you want to follow.</p>
      </section>

      <section className={styles.searchPanel}>
        <label htmlFor="company-search">Find a supported company</label>
        <input id="company-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company name or stock code…" autoComplete="off" />
        <small>Supported digital tokens on Base · No wallet connection needed</small>
      </section>

      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {query.trim() && <section className={styles.panel}>
        <div className={styles.panelHead}><h2>Search results</h2><span>{loading ? "Loading company list…" : results.length + " matches"}</span></div>
        {loading ? <p className={styles.empty}>Loading supported companies…</p> : results.length ? results.slice((resultsPage-1)*5,resultsPage*5).map((company) => {
          const isSaved = savedAddresses.has(company.address.toLowerCase());
          return <div className={styles.row} key={company.address}>
            <div><AssetIdentity name={company.name} symbol={company.symbol} logoUrl={company.icon} size={34}/><small>Supported digital token on Base</small></div>
            {isSaved ? <span className={styles.saved}>✓ Added</span> : <button onClick={() => addCompany(company)}>＋ Add</button>}
          </div>;
        }) : <p className={styles.empty}>No supported match. Try another company name or stock code.</p>}
        <Pagination total={results.length} page={resultsPage} pageSize={5} onChange={setResultsPage}/>
      </section>}

      <section className={styles.panel}>
        <div className={styles.panelHead}><h2>Your followed companies</h2><span>{saved.length} saved on this device</span></div>
        {saved.length ? saved.slice((savedPage-1)*5,savedPage*5).map((company) => {
          const symbol = String(company.symbol || "").toUpperCase();
          const alertsEnabled = !!alertSubscriptions[symbol];
          return <div className={styles.row} key={company.address}>
            <div className={styles.assetDetails}>
              <AssetIdentity name={company.name} symbol={company.symbol} logoUrl={company.icon || registry.find(token => token.address === company.address)?.icon} size={34}/>
              <small>Supported on Base</small>
              <label className={styles.alertToggle}>
                <input
                  type="checkbox"
                  aria-label={"Enable wallet-scoped monitoring alerts for " + company.name}
                  checked={alertsEnabled}
                  disabled={alertsLoading || !!alertBusy[symbol] || !alertsAuthenticated}
                  onChange={event => toggleAssetAlert(company, event.target.checked)}
                />
                <span>{alertBusy[symbol] ? "Saving…" : alertsLoading ? "Loading alerts…" : alertsEnabled ? "Monitoring alerts on" : "Monitoring alerts off"}</span>
              </label>
              <small className={styles.alertHint}>Wallet-scoped monitoring notifications. This switch does not enable email delivery.</small>
              {!alertsAuthenticated && !alertsLoading && <small className={styles.alertHint}>Enable Cloud Sync to turn on alerts</small>}
            </div>
            <button className={styles.remove} onClick={() => removeCompany(company.address)} aria-label={"Remove " + company.name}>Remove</button>
          </div>;
        }) : <p className={styles.empty}>You are not following any companies yet. Search above and select Add.</p>}
        <Pagination total={saved.length} page={savedPage} pageSize={5} onChange={setSavedPage}/>
      </section>

      <footer className={styles.footer}>PPC · Find and follow stock-linked tokens on Base</footer>
    </>
  );
}
