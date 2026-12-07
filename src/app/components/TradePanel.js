"use client";

import { useEffect, useState } from "react";
import { BrowserProvider, Contract, formatUnits, parseUnits } from "ethers";
import styles from "../markets/markets.module.css";
import { formatWalletConnectionError } from "../../lib/wallet-errors.js";

const ERC20_ABI = [
  "function approve(address spender, uint256 amount) returns (bool)"
];

function displayUnits(value, decimals, digits = 6) {
  try {
    const formatted = formatUnits(BigInt(value || "0"), decimals);
    const [whole, fraction = ""] = formatted.split(".");
    return fraction ? whole + "." + fraction.slice(0, digits).replace(/0+$/, "") : whole;
  } catch { return "—"; }
}
function displayShareEquivalent(value, decimals, multiplier) {
  try {
    const factor = parseUnits(String(multiplier ?? "1"), 18);
    const scaled = BigInt(value || "0") * factor / (10n ** 18n);
    return displayUnits(scaled.toString(), decimals);
  } catch { return "—"; }
}
function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(number) : "—";
}

export default function TradePanel({ asset, marketQuote }) {
  const [demoMode, setDemoMode] = useState(true);
  const [eligibility, setEligibility] = useState({ loading: true, allowed: false, message: "Checking RWA eligibility…" });
  const [kit, setKit] = useState(null);
  const [walletProvider, setWalletProvider] = useState(null);
  const [walletAddress, setWalletAddress] = useState("");
  const [chainId, setChainId] = useState(null);
  const [side, setSide] = useState("buy");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState(null);
  const [demoPreview, setDemoPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [activity, setActivity] = useState([]);
  const [activityWallet, setActivityWallet] = useState("");

  useEffect(() => {
    const key = walletAddress ? "ppc:trade-activity:" + walletAddress.toLowerCase() : "";
    setActivityWallet(walletAddress.toLowerCase());
    if (!key) { setActivity([]); return; }
    try {
      const stored = JSON.parse(localStorage.getItem(key) || "[]");
      setActivity(Array.isArray(stored) ? stored.slice(0, 25) : []);
    } catch { setActivity([]); }
  }, [walletAddress]);

  function recordActivity(entry) {
    if (!walletAddress) return;
    const key = "ppc:trade-activity:" + walletAddress.toLowerCase();
    let current = activity;
    try {
      const stored = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(stored)) current = stored;
    } catch {}
    const next = [entry, ...current.filter(item => item.hash !== entry.hash || item.kind !== entry.kind)].slice(0, 25);
    setActivity(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
  }

  useEffect(() => {
    const syncDemo = () => {
      try { setDemoMode(localStorage.getItem("ppc:demo-mode") !== "off"); } catch { setDemoMode(true); }
    };
    syncDemo();
    window.addEventListener("storage", syncDemo);
    window.addEventListener("ppc:demo-mode-changed", syncDemo);
    let unsubscribeAccount;
    let unsubscribeProviders;
    let active = true;
    import("../../appkit.js").then(({ appKit }) => {
      if (!active) return;
      setKit(appKit);
      setWalletProvider(appKit.getWalletProvider?.() || null);
      unsubscribeAccount = appKit.subscribeAccount(state => {
        if (!active) return;
        setWalletAddress(state?.isConnected && state?.address ? state.address : "");
        if (!state?.isConnected) setWalletProvider(null);
      });
      unsubscribeProviders = appKit.subscribeProviders(state => {
        if (active) setWalletProvider(state?.eip155 || null);
      });
    }).catch(() => active && setError("Wallet service could not initialize."));
    return () => {
      active = false;
      window.removeEventListener("storage", syncDemo);
      window.removeEventListener("ppc:demo-mode-changed", syncDemo);
      if (typeof unsubscribeAccount === "function") unsubscribeAccount();
      if (typeof unsubscribeProviders === "function") unsubscribeProviders();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (demoMode) {
      setEligibility({ loading: false, allowed: true, message: "Demo simulations do not route RWA trades." });
      return () => { active = false; };
    }
    if (!asset?.address) {
      setEligibility({ loading: false, allowed: false, message: "Select a verified asset to check eligibility." });
      return () => { active = false; };
    }
    setEligibility({ loading: true, allowed: false, message: "Checking RWA eligibility…" });
    fetch("/api/rwa-eligibility?asset=" + encodeURIComponent(asset.address), { cache: "no-store" })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Eligibility could not be verified.");
        if (active) setEligibility({ loading: false, allowed: payload.allowed === true, message: payload.message || "RWA eligibility could not be verified." });
      })
      .catch(cause => active && setEligibility({ loading: false, allowed: false, message: cause.message || "Eligibility could not be verified. Live routing is disabled." }));
    return () => { active = false; };
  }, [asset?.address, demoMode]);

  useEffect(() => {
    setQuote(null);
    setDemoPreview(null);
    setAmount("");
    setStatus("");
    setError("");
  }, [asset?.address, side]);

  useEffect(() => {
    setQuote(null);
    setDemoPreview(null);
    setStatus("");
  }, [walletAddress]);

  useEffect(() => {
    setQuote(null);
    setDemoPreview(null);
    setStatus("");
    setError("");
  }, [demoMode]);

  useEffect(() => {
    if (!walletProvider) { setChainId(null); return; }
    let active = true;
    const refreshNetwork = () => {
      new BrowserProvider(walletProvider).getNetwork()
        .then(network => active && setChainId(Number(network.chainId)))
        .catch(() => active && setChainId(null));
    };
    refreshNetwork();
    // EIP-1193 providers can change chains without changing provider identity.
    // Keep the UI's network gate synchronized with the wallet's actual chain.
    walletProvider.on?.("chainChanged", refreshNetwork);
    return () => {
      active = false;
      if (typeof walletProvider.removeListener === "function") walletProvider.removeListener("chainChanged", refreshNetwork);
      else walletProvider.off?.("chainChanged", refreshNetwork);
    };
  }, [walletProvider]);

  if (!asset) return null;
  const quoteData = quote?.quote;
  const approvalNeeded = Boolean(quoteData?.issues?.allowance);
  const sellDecimals = side === "buy" ? 6 : Number(asset.decimals ?? 8);
  const buyDecimals = side === "buy" ? Number(asset.decimals ?? 8) : 6;
  const sellToken = side === "buy" ? "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" : asset.address;
  const quotedTokenRaw = quote ? (side === "buy" ? quoteData.buyAmount : quoteData.sellAmount) : null;
  const quotedMultiplier = quote?.asset?.multiplier ?? asset.multiplier ?? 1;

  async function openWallet() {
    setError("");
    try { await kit?.open({ view: "Connect" }); }
    catch (cause) { setError(formatWalletConnectionError(cause)); }
  }

  async function requestQuote() {
    setError("");
    setStatus("");
    setQuote(null);
    setDemoPreview(null);
    if (!amount.trim()) { setError("Enter an amount first."); return; }
    if (!demoMode && (eligibility.loading || !eligibility.allowed)) { setError(eligibility.message || "RWA routing is not available in your jurisdiction."); return; }
    if (demoMode) {
      const entered = Number(amount);
      const observedPrice = Number(marketQuote?.priceUsd);
      if (!Number.isFinite(entered) || entered <= 0) { setError("Enter a valid positive amount."); return; }
      if (!Number.isFinite(observedPrice) || observedPrice <= 0) { setError("A live DEX pool price is unavailable, so this asset cannot be simulated yet."); return; }
      const tokenAmount = side === "buy" ? entered / observedPrice : entered;
      const shareAmount = tokenAmount * Number(asset.multiplier || 1);
      setDemoPreview(side === "buy"
        ? { side, price: observedPrice, spend: entered, tokens: tokenAmount, shares: shareAmount }
        : { side, price: observedPrice, sell: entered, shares: shareAmount, receive: entered * observedPrice });
      setStatus("SIMULATION ONLY — no wallet, balance, approval or blockchain transaction was used.");
      return;
    }
    if (!walletAddress || !walletProvider) { setError("Connect a wallet before requesting a trade quote."); return; }
    if (chainId !== 8453) { setError("Your wallet must be connected to Base Mainnet (chain ID 8453)."); return; }
    setLoading(true);
    try {
      const params = new URLSearchParams({ asset: asset.address, side, amount: amount.trim(), taker: walletAddress });
      const response = await fetch("/api/trade-quote?" + params.toString(), { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || payload.error || "A firm quote could not be created.");
      setQuote(payload);
      setStatus("Firm quote received. Review the amounts, fees and route before proceeding.");
    } catch (cause) {
      setError(cause.message || "Could not request a firm quote.");
    } finally { setLoading(false); }
  }

  async function assertQuoteStillEligible() {
    if (!quote || !Number.isFinite(Number(quote.expiresAt)) || Date.now() >= Number(quote.expiresAt)) {
      throw new Error("This quote session has expired. Request a fresh quote before continuing.");
    }
    const response = await fetch("/api/rwa-eligibility?asset=" + encodeURIComponent(asset.address), { cache: "no-store" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.allowed !== true) {
      throw new Error(result.message || result.error || "RWA eligibility could not be re-verified. No transaction was submitted.");
    }
  }

  async function approveExactAmount() {
    if (!quote || !walletProvider) return;
    setError("");
    setStatus("");
    setSubmitting(true);
    let pendingHash = "";
    let receiptChecked = false;
    try {
      await assertQuoteStillEligible();
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== 8453) throw new Error("Switch your wallet to Base Mainnet first.");
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      if (signerAddress.toLowerCase() !== walletAddress.toLowerCase()) throw new Error("The connected wallet changed. Request a new quote.");
      const spender = quote.allowanceTarget;
      if (!spender) throw new Error("The quote did not return a valid approval target.");
      const token = new Contract(sellToken, ERC20_ABI, signer);
      const tx = await token.approve(spender, quote.quote.sellAmount);
      pendingHash = tx.hash;
      const entry = { hash: tx.hash, kind: "Token approval", status: "Pending confirmation", asset: asset.name, symbol: asset.symbol, side, amount: displayUnits(quote.quote.sellAmount, sellDecimals), createdAt: new Date().toISOString() };
      recordActivity(entry);
      setStatus("Approval submitted: " + tx.hash);
      const receipt = await tx.wait();
      receiptChecked = true;
      if (receipt?.status !== 1) {
        recordActivity({ ...entry, status: "Reverted" });
        throw new Error("Token approval failed onchain.");
      }
      recordActivity({ ...entry, status: "Confirmed", confirmedAt: new Date().toISOString() });
      setQuote(null);
      setStatus("Exact-amount approval confirmed. Request a fresh quote before swapping.");
    } catch (cause) {
      if (pendingHash && !receiptChecked) setStatus("Approval submitted; confirmation could not be verified yet: " + pendingHash);
      setError(formatWalletConnectionError(cause) || "Token approval failed.");
    } finally { setSubmitting(false); }
  }

  async function executeTrade() {
    if (!quote || !walletProvider || approvalNeeded) return;
    setError("");
    setStatus("");
    const confirmed = window.confirm("Submit this " + side.toUpperCase() + " transaction to your wallet for review? The trade will only execute if you approve it in your wallet.");
    if (!confirmed) return;
    setSubmitting(true);
    let pendingHash = "";
    let receiptChecked = false;
    let entry = null;
    try {
      await assertQuoteStillEligible();
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== 8453) throw new Error("Switch your wallet to Base Mainnet first.");
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      if (signerAddress.toLowerCase() !== walletAddress.toLowerCase()) throw new Error("The connected wallet changed. Request a new quote.");
      const tx = await signer.sendTransaction(quote.transaction);
      pendingHash = tx.hash;
      entry = { hash: tx.hash, kind: "Swap", status: "Pending confirmation", asset: asset.name, symbol: asset.symbol, side, amount: displayUnits(quote.quote.sellAmount, sellDecimals) + " " + (side === "buy" ? "USDC" : asset.symbol), createdAt: new Date().toISOString() };
      recordActivity(entry);
      setStatus("Transaction submitted: " + tx.hash);
      const receipt = await tx.wait();
      receiptChecked = true;
      if (receipt?.status !== 1) {
        recordActivity({ ...entry, status: "Reverted" });
        throw new Error("The swap transaction reverted.");
      }
      recordActivity({ ...entry, status: "Confirmed", confirmedAt: new Date().toISOString() });
      setStatus("Trade confirmed on Base. Transaction: " + tx.hash);
      setQuote(null);
    } catch (cause) {
      if (pendingHash && entry && !receiptChecked) {
        recordActivity({ ...entry, status: "Pending verification" });
        setStatus("Transaction submitted; confirmation could not be verified yet: " + pendingHash);
      }
      setError(formatWalletConnectionError(cause) || "The trade was not completed.");
    } finally { setSubmitting(false); }
  }

  return <section className={styles.tradePanel} aria-label="Trade tokenized stock">
    <div className={styles.tradeHead}>
      <div><div className={styles.tradeEyebrow}>TRADE · BASE MAINNET</div><h3>{asset.name} <span>{asset.symbol}</span></h3></div>
      <button type="button" className={styles.closeTrade} onClick={() => window.dispatchEvent(new CustomEvent("ppc:close-trade-panel"))}>Close</button>
    </div>
    {demoMode && <p className={styles.demoWarning}>Demo Mode is ON. Simulations use the latest observed DEX pool price. They do not change balances, request approvals, connect a wallet or submit transactions.</p>}
    {!demoMode && !eligibility.allowed && <p className={styles.demoWarning} role="alert">{eligibility.loading ? "Checking RWA eligibility…" : eligibility.message + " Live trading is disabled."}</p>}
    <div className={styles.tradeModes}>
      <button type="button" className={side === "buy" ? styles.modeActive : ""} onClick={() => setSide("buy")}>Buy</button>
      <button type="button" className={side === "sell" ? styles.modeActive : ""} onClick={() => setSide("sell")}>Sell</button>
    </div>
    <div className={styles.tradeForm}>
      <label htmlFor="trade-amount">{side === "buy" ? "Spend amount (USDC)" : "B20 token amount (" + asset.symbol + ")"}</label>
      <input id="trade-amount" inputMode="decimal" value={amount} onChange={event => { const next = event.target.value; setAmount(next); if (quote) setStatus("Amount changed. Request a fresh firm quote before continuing."); setQuote(null); setDemoPreview(null); setError(""); }} placeholder={side === "buy" ? "e.g. 25.00" : "e.g. 0.1"} disabled={loading || submitting}/>
      <div className={styles.tradeMeta}>
        <span>Observed pool price: {marketQuote?.priceUsd ? money(marketQuote.priceUsd) : "Unavailable"}</span>
        <span>Wallet: {walletAddress ? walletAddress.slice(0, 6) + "…" + walletAddress.slice(-4) : "Not connected"}</span>
      </div>
      {walletAddress && <div className={styles.tradeMeta}><span>Network: {chainId === 8453 ? "Base Mainnet" : chainId ? "Wrong network" : "Checking…"}</span><span>Execution: user-signed only</span></div>}
      <button type="button" className={styles.quoteButton} onClick={requestQuote} disabled={loading || submitting || (demoMode ? !marketQuote?.priceUsd : eligibility.loading || !eligibility.allowed || !walletAddress || chainId !== 8453)}>{demoMode ? "Simulate " + side : loading ? "Requesting firm quote…" : "Get firm quote"}</button>
      {!walletAddress && !demoMode && <button type="button" className={styles.walletButton} onClick={openWallet}>Connect wallet</button>}
    </div>

    {demoPreview && <div className={styles.quoteCard}>
      <div className={styles.quoteTitle}>SIMULATION ONLY · NO TRANSACTION</div>
      <div className={styles.quoteRow}><span>Observed pool price</span><b>{money(demoPreview.price)} / token</b></div>
      {demoPreview.side === "buy" ? <>
        <div className={styles.quoteRow}><span>Simulated spend</span><b>{money(demoPreview.spend)} USDC</b></div>
        <div className={styles.quoteRow}><span>Estimated B20 tokens received</span><b>{demoPreview.tokens.toLocaleString("en-US",{maximumFractionDigits:8})} {asset.symbol}</b></div>
        <div className={styles.quoteRow}><span>Share-equivalent received</span><b>{demoPreview.shares.toLocaleString("en-US",{maximumFractionDigits:8})} shares</b></div>
      </> : <>
        <div className={styles.quoteRow}><span>Simulated B20 tokens sold</span><b>{demoPreview.sell.toLocaleString("en-US",{maximumFractionDigits:8})} {asset.symbol}</b></div>
        <div className={styles.quoteRow}><span>Share-equivalent sold</span><b>{demoPreview.shares.toLocaleString("en-US",{maximumFractionDigits:8})} shares</b></div>
        <div className={styles.quoteRow}><span>Estimated proceeds</span><b>{money(demoPreview.receive)} USDC</b></div>
      </>}
      <p className={styles.quoteDisclaimer}>Illustrative gross estimate using the latest observed pool price. It excludes slippage, trading fees, gas and price movement; it is not an executable quote and does not update your demo portfolio.</p>
    </div>}
    {quote && <div className={styles.quoteCard}>
      <div className={styles.quoteTitle}>Firm quote · 0x Swap API</div>
      <div className={styles.quoteRow}><span>You {side === "buy" ? "spend" : "sell"}</span><b>{displayUnits(quoteData.sellAmount, sellDecimals)} {side === "buy" ? "USDC" : asset.symbol}</b></div>
      <div className={styles.quoteRow}><span>You {side === "buy" ? "receive" : "receive"}</span><b>{displayUnits(quoteData.buyAmount, buyDecimals)} {side === "buy" ? asset.symbol : "USDC"}</b></div>
      <div className={styles.quoteRow}><span>Minimum received</span><b>{displayUnits(quoteData.minBuyAmount, buyDecimals)} {side === "buy" ? asset.symbol : "USDC"}</b></div>
      <div className={styles.quoteRow}><span>Share-equivalent {side === "buy" ? "received" : "sold"}</span><b>{displayShareEquivalent(quotedTokenRaw, Number(asset.decimals ?? 8), quotedMultiplier)} shares</b></div>
      <div className={styles.quoteRow}><span>Estimated gas units</span><b>{quoteData.gas || "—"}</b></div>
      {Object.entries(quoteData.fees || {}).filter(([,fee]) => fee?.amount && fee?.token?.symbol).map(([kind,fee]) => <div className={styles.quoteRow} key={kind}><span>{kind}</span><b>{displayUnits(fee.amount, Number(fee.token.decimals ?? 18))} {fee.token.symbol}</b></div>)}
      {Array.isArray(quoteData.route?.fills) && quoteData.route.fills.length > 0 && <div className={styles.quoteRow}><span>Route</span><b>{quoteData.route.fills.map(fill => fill.source + (fill.proportionBps != null ? " " + (Number(fill.proportionBps) / 100).toFixed(0) + "%" : "")).join(" · ")}</b></div>}
      <p className={styles.quoteDisclaimer}>This quote session expires 30 seconds after receipt. Eligibility is re-checked before approval or swap submission. Check the final wallet transaction details. Approval is limited to the exact sell amount; no unlimited token approval is requested.</p>
      {approvalNeeded
        ? <button type="button" className={styles.quoteButton} onClick={approveExactAmount} disabled={submitting}>{submitting ? "Waiting for approval…" : "Approve exact amount"}</button>
        : <button type="button" className={styles.quoteButton} onClick={executeTrade} disabled={submitting}>{submitting ? "Waiting for confirmation…" : "Review & sign " + side}</button>}
    </div>}

    {walletAddress && activityWallet === walletAddress.toLowerCase() && <section className={styles.quoteCard} aria-label="Recent wallet activity">
      <div className={styles.quoteTitle}>Recent wallet activity · this browser</div>
      {activity.length ? activity.slice(0,8).map(item => <div className={styles.quoteRow} key={item.kind + item.hash}>
        <span><b>{item.kind}</b><small style={{display:"block",color:"#718096"}}>{item.asset} · {item.side?.toUpperCase() || "—"} · {item.amount}</small></span>
        <span style={{textAlign:"right"}}><b>{item.status}</b><a href={"https://basescan.org/tx/" + item.hash} target="_blank" rel="noreferrer" style={{display:"block",fontSize:10,color:"#245bd6"}}>BaseScan ↗</a></span>
      </div>) : <p className={styles.quoteDisclaimer}>No approvals or swaps have been recorded in this browser for this wallet yet.</p>}
      <p className={styles.quoteDisclaimer}>Activity is stored locally on this device and is not a complete onchain transaction index. Verify every transaction on BaseScan.</p>
    </section>}
    {status && <p className={styles.tradeStatus} role="status">{status}{status.includes("0x") && status.includes("submitted") ? "" : ""}</p>}
    {status.includes("0x") && <p className={styles.tradeStatus}><a href={"https://basescan.org/tx/" + status.match(/0x[a-fA-F0-9]{64}/)?.[0]} target="_blank" rel="noreferrer">View transaction on BaseScan ↗</a></p>}
    {error && <p className={styles.tradeError} role="alert">{error}</p>}
    <p className={styles.tradeLegal}>Tokenized equities may be restricted by issuer and jurisdiction. This interface does not determine legal eligibility. Review the issuer prospectus and applicable restrictions before trading. Transactions can result in total loss.</p>
  </section>;
}
