"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import styles from "./markets.module.css";
import Pagination from "../components/Pagination";
import AssetIdentity from "../components/AssetIdentity";
import { mergeMarketBatchResults } from "../../lib/market-batch-utils.js";
import { getMarketFreshness } from "../../lib/market-freshness.js";

const WATCHLIST_KEY = "ppc-watchlist";
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const REFRESH_MS = 60_000;

function money(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits }).format(number);
}
function readWatchlist() {
  try {
    const parsed = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter(item => ADDRESS.test(item?.address || "")) : [];
  } catch { return []; }
}

export default function MarketsPage() {
  const [registry, setRegistry] = useState([]);
  const [registryLoading, setRegistryLoading] = useState(true);
  const [saved, setSaved] = useState([]);
  const [market, setMarket] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [partialMessage, setPartialMessage] = useState("");
  const [registryError, setRegistryError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [scope, setScope] = useState("all");
  const [scopeViews, setScopeViews] = useState({
    all: { marketPage: 1, searchTerm: "", sort: { key: "name", direction: "asc" } },
    watchlist: { marketPage: 1, searchTerm: "", sort: { key: "name", direction: "asc" } }
  });
  const scopeScroll = useRef({});
  const marketHasLoaded = useRef(false);
  const activeView = scopeViews[scope];
  const { marketPage, searchTerm, sort } = activeView;
  const updateView = patch => setScopeViews(current => ({
    ...current,
    [scope]: { ...current[scope], ...patch }
  }));
  const changeScope = nextScope => {
    if (nextScope === scope) return;
    scopeScroll.current[scope] = window.scrollY;
    setScope(nextScope);
  };
  useLayoutEffect(() => {
    const savedScroll = scopeScroll.current[scope];
    if (Number.isFinite(savedScroll)) {
      window.scrollTo({ top: savedScroll, left: 0, behavior: "instant" });
    }
  }, [scope]);

  useEffect(() => {
    let active = true;
    const syncSaved = () => { if (active) setSaved(readWatchlist()); };
    syncSaved();
    window.addEventListener("storage", syncSaved);
    window.addEventListener("ppc:watchlist-updated", syncSaved);
    fetch("/api/assets", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("The supported company list is unavailable.");
        return response.json();
      })
      .then(payload => {
        if (!active) return;
        const tokens = Array.isArray(payload.tokens) ? payload.tokens : Array.isArray(payload.assets) ? payload.assets : [];
        setRegistry(tokens.filter(token => ADDRESS.test(token.address || token.contract_address || "")).map(token => ({
          address: (token.address || token.contract_address || token.contractAddress).toLowerCase(),
          symbol: token.symbol || "—",
          name: token.name || token.symbol || "Unknown asset",
          icon: token.icon || token.icon_url || null,
          decimals: Number(token.decimals),
          multiplier: Number(token.multiplier ?? 1)
        })));
        setRegistryLoading(false);
      })
      .catch(cause => {
        if (!active) return;
        setRegistryError(cause.message || "Could not load the supported company list.");
        setRegistryLoading(false);
      });
    return () => {
      active = false;
      window.removeEventListener("storage", syncSaved);
      window.removeEventListener("ppc:watchlist-updated", syncSaved);
    };
  }, []);

  const assets = useMemo(() => {
    const source = scope === "watchlist" ? saved : registry;
    return source.map(item => ({
      address: item.address.toLowerCase(),
      symbol: item.symbol || "—",
      name: item.name || item.symbol || "Unknown asset",
      icon: item.icon || registry.find(token => token.address.toLowerCase() === item.address.toLowerCase())?.icon || null,
      decimals: Number(registry.find(token => token.address.toLowerCase() === item.address.toLowerCase())?.decimals ?? item.decimals ?? 8),
      multiplier: Number(registry.find(token => token.address.toLowerCase() === item.address.toLowerCase())?.multiplier ?? item.multiplier ?? 1)
    }));
  }, [scope, saved, registry]);



  const sortedAssets = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const filtered = assets.filter(asset => !term || [asset.name, asset.symbol, asset.address].some(value => String(value || "").toLowerCase().includes(term)));
    const numericKeys = new Set(["priceUsd", "priceChange24h", "liquidityUsd", "volume24h", "freshness"]);
    return [...filtered].sort((a, b) => {
      const av = sort.key === "name" ? a.name : sort.key === "symbol" ? a.symbol : sort.key === "dexId" ? market[a.address]?.dexId : sort.key === "freshness" ? Date.parse(market[a.address]?.retrievedAt || market[a.address]?.observedAt || "") : market[a.address]?.[sort.key];
      const bv = sort.key === "name" ? b.name : sort.key === "symbol" ? b.symbol : sort.key === "dexId" ? market[b.address]?.dexId : sort.key === "freshness" ? Date.parse(market[b.address]?.retrievedAt || market[b.address]?.observedAt || "") : market[b.address]?.[sort.key];
      const aMissing = av == null || av === "" || (numericKeys.has(sort.key) && !Number.isFinite(Number(av)));
      const bMissing = bv == null || bv === "" || (numericKeys.has(sort.key) && !Number.isFinite(Number(bv)));
      if (aMissing !== bMissing) return aMissing ? 1 : -1;
      if (aMissing && bMissing) return a.name.localeCompare(b.name);
      const comparison = numericKeys.has(sort.key) ? Number(av) - Number(bv) : String(av).localeCompare(String(bv), undefined, { sensitivity: "base" });
      return comparison * (sort.direction === "asc" ? 1 : -1);
    });
  }, [assets, market, searchTerm, sort]);

  const changeSort = key => {
    updateView({ sort: { key, direction: sort.key === key && sort.direction === "asc" ? "desc" : "asc" }, marketPage: 1 });
  };
  const sortLabel = key => sort.key === key ? (sort.direction === "asc" ? "Ascending" : "Descending") : "Sort by";

  const loadMarket = useCallback(async (isRefresh = false) => {
    if (!assets.length) { setLoading(false); return; }
    if (isRefresh || marketHasLoaded.current) setRefreshing(true); else setLoading(true);
    setError("");
    setPartialMessage("");
    try {
      const batches = [];
      for (let index = 0; index < assets.length; index += 30) batches.push(assets.slice(index, index + 30));
      const results = new Array(batches.length);
      let nextBatch = 0;
      let completed = 0;
      const worker = async () => {
        while (nextBatch < batches.length) {
          const batchIndex = nextBatch++;
          const batch = batches[batchIndex];
          try {
            const addresses = batch.map(asset => asset.address).join(",");
            const response = await fetch("/api/market?addresses=" + encodeURIComponent(addresses), { cache: "no-store" });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) {
              const error = new Error(payload.error || "Recent trading-pool prices are temporarily unavailable.");
              error.code = payload.code || "UPSTREAM_UNAVAILABLE";
              error.retryAfterSeconds = payload.retryAfterSeconds;
              throw error;
            }
            results[batchIndex] = { status: "fulfilled", value: payload };
            const partial = mergeMarketBatchResults([results[batchIndex]], {}, [batch]);
            setMarket(current => ({ ...current, ...partial.market }));
            if (partial.fetchedAt) setUpdatedAt(partial.fetchedAt);
          } catch (reason) {
            results[batchIndex] = { status: "rejected", reason };
          } finally {
            completed += 1;
            setPartialMessage("Checking recent prices · " + completed + " of " + batches.length + " batches completed.");
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(2, batches.length) }, () => worker()));
      const merged = mergeMarketBatchResults(results, {}, batches);
      if (!merged.successfulCount) {
        const firstFailure = results.find(result => result?.status === "rejected");
        throw new Error(firstFailure?.reason?.message || "Recent trading-pool prices are temporarily unavailable.");
      }
      setMarket(current => mergeMarketBatchResults(results, current, batches).market);
      setUpdatedAt(merged.fetchedAt || new Date().toISOString());
      if (merged.failedCount) {
        const limitedCount = results.filter(result => result?.status === "rejected" && result.reason?.code === "UPSTREAM_RATE_LIMITED").length;
        const rateLimitNote = limitedCount ? " " + limitedCount + " request(s) were rate-limited; retained observations keep their original freshness and are not relabelled as current." : "";
        setPartialMessage("Some price information is missing: " + merged.failedCount + " of " + batches.length + " requests failed. The supported company list is still available, but some recent prices may be missing." + rateLimitNote);
      } else {
        setPartialMessage("");
      }
    } catch (cause) {
      setError(cause.message || "Could not load live market data.");
      setPartialMessage("");
    } finally {
      marketHasLoaded.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [assets]);

  useEffect(() => {
    let active = true;
    const run = () => { if (active) loadMarket(true); };
    loadMarket(false);
    const timer = window.setInterval(run, REFRESH_MS);
    return () => { active = false; window.clearInterval(timer); };
  }, [loadMarket]);

  const pricedCount = assets.filter(asset => Number(market[asset.address]?.priceUsd) > 0).length;
  const totalLiquidity = assets.reduce((sum, asset) => sum + (Number(market[asset.address]?.liquidityUsd) || 0), 0);
  const totalVolume = assets.reduce((sum, asset) => sum + (Number(market[asset.address]?.volume24h) || 0), 0);

  return <>
    <section className={styles.heading}>
      <div className={styles.eyebrow}>BASE NETWORK · LIVE PRICE CHECKS</div>
      <h1>Prices</h1>
      <p>Explore supported digital tokens linked to stocks. Compare recent prices seen in Base trading pools and how much money is available to trade. These prices are not guaranteed sale prices. Select a company to read more.</p>
    </section>

    <section className={styles.metrics} aria-label="Market summary">
      <article><small>Companies listed</small><b>{registryLoading ? "—" : assets.length}</b><span>{scope === "watchlist" && saved.length ? "Companies you follow" : "Supported company list"}</span></article>
      <article><small>Price found</small><b>{loading ? "—" : pricedCount}</b><span>Price seen in a trading pool</span></article>
      <article><small>Money in trading pools</small><b>{loading ? "—" : money(totalLiquidity, 0)}</b><span>For the companies shown</span></article>
      <article><small>Trading in the last 24 hours</small><b>{loading ? "—" : money(totalVolume, 0)}</b><span>For the companies shown</span></article>
    </section>

    <section className={styles.panel}>
      <div className={styles.toolbar}>
        <div><h2>Market prices</h2><p>{updatedAt ? "Last updated " + new Date(updatedAt).toLocaleTimeString() : "Waiting for prices"} · Prices refresh every 60 seconds</p></div>
        <div className={styles.actions}>
          <div className={styles.tabs} role="group" aria-label="Choose which companies to show">
            <button type="button" className={scope === "watchlist" ? styles.selected : ""} onClick={() => changeScope("watchlist")}>Following</button>
            <button type="button" className={scope === "all" ? styles.selected : ""} onClick={() => changeScope("all")}>All companies</button>
          </div>
          <button type="button" className={styles.refresh} onClick={() => loadMarket(true)} disabled={refreshing || loading}>{refreshing ? "Updating…" : "Refresh ↻"}</button>
        </div>
      </div>

      <div className={styles.tableTools}>
        <label className={styles.searchBox}>
          <span aria-hidden="true">⌕</span>
          <input type="search" value={searchTerm} onChange={event => updateView({ searchTerm: event.target.value, marketPage: 1 })} placeholder="Search company name or stock code…" aria-label="Search markets" />
        </label>
        <span className={styles.resultCount}>{sortedAssets.length.toLocaleString()} {sortedAssets.length === 1 ? "asset" : "assets"}</span>
      </div>
      {registryError && <p className={styles.error}>{registryError}</p>}
      {error && <p className={styles.error}>{error}</p>}
      {partialMessage && <p style={{fontSize:12,color:"var(--amber)",background:"var(--surface2)",border:"1px solid var(--line2)",padding:"9px 12px",borderRadius:6}} role="status">{partialMessage}</p>}
      {registryLoading && scope === "all" && <div className={styles.empty}>Loading supported companies…</div>}
      {!registryLoading && !loading && !assets.length && <div className={styles.empty}>No supported companies are available right now. Try again shortly.</div>}
      {!loading && scope === "watchlist" && !saved.length && <div className={styles.empty}>You are not following any companies yet. Add them on <a href="/watchlist">Following</a>, or choose All companies to browse.</div>}
      {loading && <div className={styles.empty}>Loading live market observations…</div>}

      {!loading && sortedAssets.length > 0 && <div className={styles.tableWrap}>
        <table>
          <thead><tr>
            {[
              ["name", "Company / token"], ["priceUsd", "Recent price"], ["priceChange24h", "Change in 24h"],
              ["liquidityUsd", "Money available to trade"], ["volume24h", "Trading in 24h"], ["dexId", "Trading service"], ["freshness", "When checked"]
            ].map(([key, label]) => <th key={key} aria-sort={sort.key === key ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
              <button type="button" className={styles.sortButton} onClick={() => changeSort(key)} title={sortLabel(key)}>
                {label}<span aria-hidden="true">{sort.key === key ? (sort.direction === "asc" ? " ↑" : " ↓") : " ↕"}</span>
              </button>
            </th>)}
          </tr></thead>
          <tbody>{sortedAssets.slice((marketPage-1)*10,marketPage*10).map(asset => {
            const quote = market[asset.address];
            const price = Number(quote?.priceUsd);
            const change = Number(quote?.priceChange24h);
            const hasChange = Number.isFinite(change);
            const freshness = getMarketFreshness(quote);
            return <tr key={asset.address}>
              <td><Link href={"/intelligence?tab=research&q="+encodeURIComponent(asset.symbol)} aria-label={"Research "+asset.name+" ("+asset.symbol+")"} style={{display:"inline-flex",color:"inherit",textDecoration:"none"}}><AssetIdentity name={asset.name} symbol={asset.symbol} logoUrl={asset.icon} size={32}/></Link></td>
              <td>{price > 0 ? money(price, price < 1 ? 6 : 2) : <span className={styles.muted}>No trading-pool price found</span>}</td>
              <td>{hasChange ? <span className={change > 0 ? styles.positive : change < 0 ? styles.negative : ""}>{change > 0 ? "+" : ""}{change.toFixed(2)}%</span> : "—"}</td>
              <td>{quote?.liquidityUsd != null ? money(quote.liquidityUsd, 0) : "—"}</td>
              <td>{quote?.volume24h != null ? money(quote.volume24h, 0) : "—"}</td>
              <td>{quote?.dexId || "—"}</td>
              <td><span className={styles[freshness.tone]} title={freshness.title}>{freshness.label}</span></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      {!loading && sortedAssets.length > 0 && <Pagination total={sortedAssets.length} page={marketPage} pageSize={10} onChange={page => updateView({ marketPage: page })}/>}
      {!loading && assets.length > 0 && sortedAssets.length === 0 && <div className={styles.empty}>No companies match “{searchTerm}”. Try another company name or stock code.</div>}
      <div className={styles.footnote}>Prices from trading services are estimates, not guaranteed sale prices. Before a trade, PPC checks the available options and shows the price offer. You approve any transaction in your wallet; PPC never holds your funds.</div>
    </section>
    <footer className={styles.footer}>Price information: DexScreener · Supported token list: Coinbase · Base network. For information only. This is not a recommendation to buy or sell.</footer>
  </>;
}
