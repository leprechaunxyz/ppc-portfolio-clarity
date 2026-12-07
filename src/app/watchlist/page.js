"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./watchlist.module.css";
import Pagination from "../components/Pagination";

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
          return [address, { address, name, symbol }];
        }))].map(([, token]) => token).filter((token) => /^0x[a-f0-9]{40}$/.test(token.address) && token.name && token.symbol);
        setRegistry(normalized);
      })
      .catch((cause) => active && setError(cause.message || "Could not load supported companies."))
      .finally(() => active && setLoading(false));
    const onStorage = (event) => {
      if (event.key === STORAGE_KEY) setSaved(readSaved());
    };
    const onReconciled = () => setSaved(readSaved());
    window.addEventListener("storage", onStorage);
    window.addEventListener("ppc:watchlist-reconciled", onReconciled);
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("ppc:watchlist-reconciled", onReconciled);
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
    const next = [...saved, { address: company.address, name: company.name, symbol: company.symbol }];
    persist(next);
    setNotice(company.name + " added to Saved Companies and Money Train.");
  }

  function removeCompany(address) {
    const next = saved.filter((item) => item.address.toLowerCase() !== address.toLowerCase());
    persist(next);
    setNotice("Company removed from Saved Companies and Money Train.");
  }

  return (
    <>

      <section className={styles.heading}>
        <div className={styles.eyebrow}>COMPANY DISCOVERY</div>
        <h1>Watchlist</h1>
        <p>Search verified tokenized stocks on Base. Add a company once and it appears in both Saved Companies and Money Train.</p>
      </section>

      <section className={styles.searchPanel}>
        <label htmlFor="company-search">Find a supported company</label>
        <input id="company-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company name or ticker…" autoComplete="off" />
        <small>Verified Base Mainnet registry · No wallet connection required</small>
      </section>

      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {query.trim() && <section className={styles.panel}>
        <div className={styles.panelHead}><h2>Search results</h2><span>{loading ? "Loading registry…" : results.length + " matches"}</span></div>
        {loading ? <p className={styles.empty}>Loading supported companies…</p> : results.length ? results.slice((resultsPage-1)*5,resultsPage*5).map((company) => {
          const isSaved = savedAddresses.has(company.address.toLowerCase());
          return <div className={styles.row} key={company.address}>
            <div><strong>{company.name}</strong><small>{company.symbol} · Verified Base Mainnet contract</small></div>
            {isSaved ? <span className={styles.saved}>✓ Added</span> : <button onClick={() => addCompany(company)}>＋ Add</button>}
          </div>;
        }) : <p className={styles.empty}>No supported match. Try another company name or ticker.</p>}
        <Pagination total={results.length} page={resultsPage} pageSize={5} onChange={setResultsPage}/>
      </section>}

      <section className={styles.panel}>
        <div className={styles.panelHead}><h2>Saved Companies</h2><span>{saved.length} saved on this device</span></div>
        {saved.length ? saved.slice((savedPage-1)*5,savedPage*5).map((company) => <div className={styles.row} key={company.address}>
          <div><strong>{company.name}</strong><small>{company.symbol} · Base Mainnet verified</small></div>
          <button className={styles.remove} onClick={() => removeCompany(company.address)} aria-label={"Remove " + company.name}>Remove</button>
        </div>) : <p className={styles.empty}>No companies saved yet. Search above and select Add to build your watchlist.</p>}
        <Pagination total={saved.length} page={savedPage} pageSize={5} onChange={setSavedPage}/>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHead}><h2>Money Train</h2><span>{saved.length} companies automatically tracked</span></div>
        <div className={styles.syncBadge}>SYNCED TO SAVED COMPANIES</div>
        {saved.length ? saved.slice((savedPage-1)*5,savedPage*5).map((company) => <div className={styles.row} key={company.address}>
          <div><strong>{company.name}</strong><small>{company.symbol} · Saved company</small></div>
          <span className={styles.saved}>✓ On Money Train</span>
        </div>) : <p className={styles.empty}>Your Money Train is empty. Add a company above and it will appear here automatically.</p>}
        <Pagination total={saved.length} page={savedPage} pageSize={5} onChange={setSavedPage}/>
      </section>
      <footer className={styles.footer}>PPC · Tokenized-equity discovery and trading watchlist on Base</footer>
    </>
  );
}
