"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./markets.module.css";
import TradePanel from "../components/TradePanel";
import Pagination from "../components/Pagination";

const WATCHLIST_KEY = "ppc-watchlist";
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const REFRESH_MS = 60_000;

function money(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits }).format(number);
}
function compact(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(number);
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
  const [registryError, setRegistryError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [scope, setScope] = useState("all");
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [marketPage, setMarketPage] = useState(1);

  useEffect(() => {
    let active = true;
    const syncSaved = () => { if (active) setSaved(readWatchlist()); };
    syncSaved();
    window.addEventListener("storage", syncSaved);
    window.addEventListener("ppc:watchlist-updated", syncSaved);
    fetch("/api/assets", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Verified asset registry is unavailable.");
        return response.json();
      })
      .then(payload => {
        if (!active) return;
        const tokens = Array.isArray(payload.tokens) ? payload.tokens : Array.isArray(payload.assets) ? payload.assets : [];
        setRegistry(tokens.filter(token => ADDRESS.test(token.address || token.contract_address || "")).map(token => ({
          address: (token.address || token.contract_address || token.contractAddress).toLowerCase(),
          symbol: token.symbol || "—",
          name: token.name || token.symbol || "Unknown asset",
          decimals: Number(token.decimals),
          multiplier: Number(token.multiplier ?? 1)
        })));
        setRegistryLoading(false);
      })
      .catch(cause => {
        if (!active) return;
        setRegistryError(cause.message || "Could not load verified assets.");
        setRegistryLoading(false);
      });
    const closeTrade = () => setSelectedAsset(null);
    window.addEventListener("ppc:close-trade-panel", closeTrade);
    return () => {
      active = false;
      window.removeEventListener("storage", syncSaved);
      window.removeEventListener("ppc:watchlist-updated", syncSaved);
      window.removeEventListener("ppc:close-trade-panel", closeTrade);
    };
  }, []);

  const assets = useMemo(() => {
    const source = scope === "watchlist" ? saved : registry;
    return source.map(item => ({
      address: item.address.toLowerCase(),
      symbol: item.symbol || "—",
      name: item.name || item.symbol || "Unknown asset",
      decimals: Number(registry.find(token => token.address.toLowerCase() === item.address.toLowerCase())?.decimals ?? item.decimals ?? 8),
      multiplier: Number(registry.find(token => token.address.toLowerCase() === item.address.toLowerCase())?.multiplier ?? item.multiplier ?? 1)
    }));
  }, [scope, saved, registry]);

  useEffect(() => { setMarketPage(1); }, [scope]);

  const loadMarket = useCallback(async (isRefresh = false) => {
    if (!assets.length) { setLoading(false); return; }
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const batches = [];
      for (let index = 0; index < assets.length; index += 30) batches.push(assets.slice(index, index + 30));
      const responses = await Promise.all(batches.map(async batch => {
        const addresses = batch.map(asset => asset.address).join(",");
        const response = await fetch("/api/market?addresses=" + encodeURIComponent(addresses), { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Market data is temporarily unavailable.");
        return payload;
      }));
      const next = {};
      for (const payload of responses) {
        for (const pair of Array.isArray(payload.pairs) ? payload.pairs : []) {
          const key = String(pair.address || "").toLowerCase();
          if (!key) continue;
          const current = next[key];
          const liquidity = Number(pair.liquidityUsd || 0);
          if (!current || liquidity > Number(current.liquidityUsd || 0)) next[key] = pair;
        }
      }
      setMarket(next);
      setUpdatedAt(responses.map(payload => payload.fetchedAt).filter(Boolean).sort().at(-1) || new Date().toISOString());
    } catch (cause) {
      setError(cause.message || "Could not load live market data.");
    } finally {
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
      <div className={styles.eyebrow}>BASE MAINNET · LIVE DEX OBSERVATIONS</div>
      <h1>Markets</h1>
      <p>Track observed market prices, 24-hour moves, liquidity and trading volume for verified tokenized stocks. Quotes are sourced from public Base DEX pools.</p>
    </section>

    <section className={styles.metrics} aria-label="Market summary">
      <article><small>Assets covered</small><b>{registryLoading ? "—" : assets.length}</b><span>{scope === "watchlist" && saved.length ? "Saved companies" : "Verified registry sample"}</span></article>
      <article><small>With market price</small><b>{loading ? "—" : pricedCount}</b><span>At least one pool observed</span></article>
      <article><small>Observed liquidity</small><b>{loading ? "—" : money(totalLiquidity, 0)}</b><span>Across selected assets</span></article>
      <article><small>24h pool volume</small><b>{loading ? "—" : money(totalVolume, 0)}</b><span>Across selected assets</span></article>
    </section>

    <section className={styles.panel}>
      <div className={styles.toolbar}>
        <div><h2>Market watch</h2><p>{updatedAt ? "Last updated " + new Date(updatedAt).toLocaleTimeString() : "Waiting for market observations"} · Refreshes every 60 seconds</p></div>
        <div className={styles.actions}>
          <div className={styles.tabs} role="group" aria-label="Asset selection">
            <button type="button" className={scope === "watchlist" ? styles.selected : ""} onClick={() => setScope("watchlist")}>Watchlist</button>
            <button type="button" className={scope === "all" ? styles.selected : ""} onClick={() => setScope("all")}>Registry</button>
          </div>
          <button type="button" className={styles.refresh} onClick={() => loadMarket(true)} disabled={refreshing || loading}>{refreshing ? "Updating…" : "Refresh ↻"}</button>
        </div>
      </div>

      {registryError && <p className={styles.error}>{registryError}</p>}
      {error && <p className={styles.error}>{error}</p>}
      {registryLoading && scope === "all" && <div className={styles.empty}>Loading verified Base stock directory…</div>}
      {!registryLoading && !loading && !assets.length && <div className={styles.empty}>No verified assets are available yet. Try again after the asset directory loads.</div>}
      {!loading && scope === "watchlist" && !saved.length && <div className={styles.empty}>Your watchlist is empty. Add companies in <a href="/watchlist">Watchlist</a>, or switch to Registry to explore verified assets.</div>}
      {loading && <div className={styles.empty}>Loading live market observations…</div>}

      {!loading && assets.length > 0 && <div className={styles.tableWrap}>
        <table>
          <thead><tr><th>Asset</th><th>Market price</th><th>24h change</th><th>Liquidity</th><th>24h volume</th><th>Venue</th><th>Action</th></tr></thead>
          <tbody>{assets.slice((marketPage-1)*10,marketPage*10).map(asset => {
            const quote = market[asset.address];
            const price = Number(quote?.priceUsd);
            const change = Number(quote?.priceChange24h);
            const hasChange = Number.isFinite(change);
            return <tr key={asset.address}>
              <td><b>{asset.name}</b><small>{asset.symbol}</small></td>
              <td>{price > 0 ? money(price, price < 1 ? 6 : 2) : <span className={styles.muted}>No pool quote</span>}</td>
              <td>{hasChange ? <span className={change > 0 ? styles.positive : change < 0 ? styles.negative : ""}>{change > 0 ? "+" : ""}{change.toFixed(2)}%</span> : "—"}</td>
              <td>{quote?.liquidityUsd != null ? money(quote.liquidityUsd, 0) : "—"}</td>
              <td>{quote?.volume24h != null ? money(quote.volume24h, 0) : "—"}</td>
              <td>{quote?.dexId || "—"}</td>
              <td><button type="button" className={styles.tradeLink} onClick={() => setSelectedAsset(asset)}>Trade</button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      {!loading && assets.length > 0 && <Pagination total={assets.length} page={marketPage} pageSize={10} onChange={setMarketPage}/>}
      {selectedAsset && <TradePanel asset={selectedAsset} marketQuote={market[selectedAsset.address] || null}/>}
      <div className={styles.footnote}>A DEX pool observation is not a guaranteed execution quote. Displayed prices may reflect thin or fragmented liquidity; execution price, slippage and fees must be quoted separately before any trade.</div>
    </section>
    <footer className={styles.footer}>Market observations: DexScreener · Asset identity: Coinbase tokenized-stock registry · Base Mainnet. Informational only; not investment advice.</footer>
  </>;
}
