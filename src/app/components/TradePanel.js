"use client";

import { useEffect, useState } from "react";
import { BrowserProvider, Contract, formatUnits } from "ethers";
import styles from "../markets/markets.module.css";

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
function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(number) : "—";
}

export default function TradePanel({ asset, marketQuote }) {
  const [demoMode, setDemoMode] = useState(true);
  const [kit, setKit] = useState(null);
  const [walletProvider, setWalletProvider] = useState(null);
  const [walletAddress, setWalletAddress] = useState("");
  const [chainId, setChainId] = useState(null);
  const [side, setSide] = useState("buy");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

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
    setQuote(null);
    setAmount("");
    setStatus("");
    setError("");
  }, [asset?.address, side]);

  useEffect(() => {
    setQuote(null);
    setStatus("");
  }, [walletAddress]);

  useEffect(() => {
    if (!walletProvider) { setChainId(null); return; }
    let active = true;
    new BrowserProvider(walletProvider).getNetwork()
      .then(network => active && setChainId(Number(network.chainId)))
      .catch(() => active && setChainId(null));
    return () => { active = false; };
  }, [walletProvider]);

  if (!asset) return null;
  const quoteData = quote?.quote;
  const approvalNeeded = Boolean(quoteData?.issues?.allowance);
  const sellDecimals = side === "buy" ? 6 : Number(asset.decimals || 8);
  const buyDecimals = side === "buy" ? Number(asset.decimals || 8) : 6;
  const sellToken = side === "buy" ? "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" : asset.address;

  async function openWallet() {
    setError("");
    try { await kit?.open({ view: "Connect" }); }
    catch (cause) { setError(cause?.message || "Could not open wallet connection."); }
  }

  async function requestQuote() {
    setError("");
    setStatus("");
    setQuote(null);
    if (demoMode) { setError("Switch Demo Mode off before requesting a live quote."); return; }
    if (!walletAddress || !walletProvider) { setError("Connect a wallet before requesting a trade quote."); return; }
    if (chainId !== 8453) { setError("Your wallet must be connected to Base Mainnet (chain ID 8453)."); return; }
    if (!amount.trim()) { setError("Enter an amount first."); return; }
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

  async function approveExactAmount() {
    if (!quote || !walletProvider) return;
    setError("");
    setStatus("");
    setSubmitting(true);
    try {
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
      setStatus("Approval submitted: " + tx.hash);
      const receipt = await tx.wait();
      if (receipt?.status !== 1) throw new Error("Token approval failed onchain.");
      setQuote(null);
      setStatus("Exact-amount approval confirmed. Request a fresh quote before swapping.");
    } catch (cause) {
      setError(cause?.shortMessage || cause?.message || "Token approval failed.");
    } finally { setSubmitting(false); }
  }

  async function executeTrade() {
    if (!quote || !walletProvider || approvalNeeded) return;
    setError("");
    setStatus("");
    const confirmed = window.confirm("Submit this " + side.toUpperCase() + " transaction to your wallet for review? The trade will only execute if you approve it in your wallet.");
    if (!confirmed) return;
    setSubmitting(true);
    try {
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== 8453) throw new Error("Switch your wallet to Base Mainnet first.");
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      if (signerAddress.toLowerCase() !== walletAddress.toLowerCase()) throw new Error("The connected wallet changed. Request a new quote.");
      const tx = await signer.sendTransaction(quote.transaction);
      setStatus("Transaction submitted: " + tx.hash);
      const receipt = await tx.wait();
      if (receipt?.status !== 1) throw new Error("The swap transaction reverted.");
      setStatus("Trade confirmed on Base. Transaction: " + tx.hash);
      setQuote(null);
    } catch (cause) {
      setError(cause?.shortMessage || cause?.message || "The trade was not completed.");
    } finally { setSubmitting(false); }
  }

  return <section className={styles.tradePanel} aria-label="Trade tokenized stock">
    <div className={styles.tradeHead}>
      <div><div className={styles.tradeEyebrow}>TRADE · BASE MAINNET</div><h3>{asset.name} <span>{asset.symbol}</span></h3></div>
      <button type="button" className={styles.closeTrade} onClick={() => window.dispatchEvent(new CustomEvent("ppc:close-trade-panel"))}>Close</button>
    </div>
    {demoMode && <p className={styles.demoWarning}>Demo Mode is ON. Market observations remain live, but quote requests, approvals and transactions are disabled.</p>}
    <div className={styles.tradeModes}>
      <button type="button" className={side === "buy" ? styles.modeActive : ""} onClick={() => setSide("buy")}>Buy</button>
      <button type="button" className={side === "sell" ? styles.modeActive : ""} onClick={() => setSide("sell")}>Sell</button>
    </div>
    <div className={styles.tradeForm}>
      <label htmlFor="trade-amount">{side === "buy" ? "Spend amount (USDC)" : "Stock amount (" + asset.symbol + ")"}</label>
      <input id="trade-amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder={side === "buy" ? "e.g. 25.00" : "e.g. 0.1"} disabled={demoMode || loading || submitting}/>
      <div className={styles.tradeMeta}>
        <span>Observed pool price: {marketQuote?.priceUsd ? money(marketQuote.priceUsd) : "Unavailable"}</span>
        <span>Wallet: {walletAddress ? walletAddress.slice(0, 6) + "…" + walletAddress.slice(-4) : "Not connected"}</span>
      </div>
      {walletAddress && <div className={styles.tradeMeta}><span>Network: {chainId === 8453 ? "Base Mainnet" : chainId ? "Wrong network" : "Checking…"}</span><span>Execution: user-signed only</span></div>}
      <button type="button" className={styles.quoteButton} onClick={requestQuote} disabled={demoMode || loading || submitting || !walletAddress || chainId !== 8453}>{loading ? "Requesting firm quote…" : "Get firm quote"}</button>
      {!walletAddress && !demoMode && <button type="button" className={styles.walletButton} onClick={openWallet}>Connect wallet</button>}
    </div>

    {quote && <div className={styles.quoteCard}>
      <div className={styles.quoteTitle}>Firm quote · 0x Swap API</div>
      <div className={styles.quoteRow}><span>You {side === "buy" ? "spend" : "sell"}</span><b>{displayUnits(quoteData.sellAmount, sellDecimals)} {side === "buy" ? "USDC" : asset.symbol}</b></div>
      <div className={styles.quoteRow}><span>You {side === "buy" ? "receive" : "receive"}</span><b>{displayUnits(quoteData.buyAmount, buyDecimals)} {side === "buy" ? asset.symbol : "USDC"}</b></div>
      <div className={styles.quoteRow}><span>Minimum received</span><b>{displayUnits(quoteData.minBuyAmount, buyDecimals)} {side === "buy" ? asset.symbol : "USDC"}</b></div>
      <div className={styles.quoteRow}><span>Estimated gas</span><b>{quoteData.gas || "—"}</b></div>
      {quoteData.fees && <div className={styles.quoteRow}><span>Provider fees</span><b>Included in quote</b></div>}
      <p className={styles.quoteDisclaimer}>Quotes can change or expire. Check the final wallet transaction details. Approval is limited to the exact sell amount; no unlimited token approval is requested.</p>
      {approvalNeeded
        ? <button type="button" className={styles.quoteButton} onClick={approveExactAmount} disabled={submitting}>{submitting ? "Waiting for approval…" : "Approve exact amount"}</button>
        : <button type="button" className={styles.quoteButton} onClick={executeTrade} disabled={submitting}>{submitting ? "Waiting for confirmation…" : "Review & sign " + side}</button>}
    </div>}

    {status && <p className={styles.tradeStatus} role="status">{status}{status.includes("0x") && status.includes("submitted") ? "" : ""}</p>}
    {status.includes("0x") && <p className={styles.tradeStatus}><a href={"https://basescan.org/tx/" + status.match(/0x[a-fA-F0-9]{64}/)?.[0]} target="_blank" rel="noreferrer">View transaction on BaseScan ↗</a></p>}
    {error && <p className={styles.tradeError} role="alert">{error}</p>}
    <p className={styles.tradeLegal}>Tokenized equities may be restricted by issuer and jurisdiction. This interface does not determine legal eligibility. Review the issuer prospectus and applicable restrictions before trading. Transactions can result in total loss.</p>
  </section>;
}
