"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BrowserProvider, Interface } from "ethers";
import { sanitizeTradeActivity, upsertTradeActivity, updateTradeActivity } from "../../lib/trade-activity.js";
import { BASE_ALLOWANCE_HOLDER } from "../../lib/zeroex-quote.js";
import { checkB20TransferPreflight, decodeB20TransferRevertWithContext } from "../../lib/b20-transfer-policy.js";
import AssetIdentity from "../components/AssetIdentity";
import { buildResearchSentiment } from "../../lib/research-sentiment.js";

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bdA02913";
const shell = { background:"var(--surface)", border:"1px solid var(--line)", color:"var(--text)", borderRadius:12, padding:18 };
const label = { display:"grid", gap:7, fontSize:10, fontWeight:750, color:"var(--muted)" };
const input = { width:"100%", minHeight:42, padding:"10px 12px", border:"1px solid var(--line2)", borderRadius:8, background:"var(--surface)", color:"var(--text)", font:"inherit", fontSize:12 };

function parseUnits(value, decimals) {
  const text = String(value || "").trim();
  if (!/^\d+(?:\.\d+)?$/.test(text)) throw new Error("Enter a valid positive amount.");
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals) throw new Error("This token supports at most " + decimals + " decimal places.");
  const raw = BigInt(whole) * (10n ** BigInt(decimals)) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
  if (raw <= 0n) throw new Error("Trade amount must be greater than zero.");
  return raw.toString();
}

function formatUnits(raw, decimals, maxDigits = 6) {
  try {
    const value = BigInt(raw);
    const base = 10n ** BigInt(decimals);
    const whole = (value / base).toString();
    const fraction = (value % base).toString().padStart(decimals, "0").replace(/0+$/, "").slice(0, maxDigits);
    return whole + (fraction ? "." + fraction : "");
  } catch { return "—"; }
}

function shortAddress(value) {
  return value ? value.slice(0, 6) + "…" + value.slice(-4) : "—";
}

export default function TradePage() {
  const [side, setSide] = useState("buy");
  const [tokens, setTokens] = useState([]);
  const [assetAddress, setAssetAddress] = useState("");
  const [tokenSearch, setTokenSearch] = useState("");
  const [amount, setAmount] = useState("");
  const [walletAddress, setWalletAddress] = useState("");
  const [config, setConfig] = useState(null);
  const [attested, setAttested] = useState(false);
  const [quote, setQuote] = useState(null);
  const [quoteRequest, setQuoteRequest] = useState(null);
  const [firmQuote, setFirmQuote] = useState(null);
  const [uniswapApproval, setUniswapApproval] = useState(null);
  const [uniswapQuote, setUniswapQuote] = useState(null);
  const [uniswapTransaction, setUniswapTransaction] = useState(null);
  const [uniswapBusy, setUniswapBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [swapBusy, setSwapBusy] = useState(false);
  const [approvalHash, setApprovalHash] = useState("");
  const [swapHash, setSwapHash] = useState("");
  const [swapStatus, setSwapStatus] = useState("");
  const [portfolioSync, setPortfolioSync] = useState(null);
  const [activity, setActivity] = useState([]);
  const [activityOwner, setActivityOwner] = useState("");
  const [activityRefreshing, setActivityRefreshing] = useState(false);
  const [activityError, setActivityError] = useState("");
  const walletAddressRef = useRef("");
  walletAddressRef.current = walletAddress;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [marketSentiment, setMarketSentiment] = useState({ address:"", status:"idle", result:null, message:"" });

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/assets", { cache:"no-store" }).then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Verified asset registry is unavailable.");
        return Array.isArray(payload.tokens) ? payload.tokens : [];
      }),
      fetch("/api/trade-quote", { cache:"no-store" }).then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Trade configuration is unavailable.");
        return payload;
      })
    ]).then(([assetList, tradeConfig]) => {
      if (!active) return;
      const valid = assetList.filter(item => /^0x[a-fA-F0-9]{40}$/.test(item.address || "") && Number.isInteger(Number(item.decimals)) && Number(item.decimals) >= 0 && Number(item.decimals) <= 36);
      setTokens(valid);
      setConfig(tradeConfig);
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("assetAddress") || "";
      setAssetAddress(valid.find(item => item.address.toLowerCase() === requested.toLowerCase())?.address || valid[0]?.address || "");
      const requestedSide = params.get("side");
      if (requestedSide === "buy" || requestedSide === "sell") setSide(requestedSide);
      const requestedAmount = params.get("amount") || "";
      const denomination = params.get("denomination") || "";
      if (requestedAmount && denomination !== "PERCENT") setAmount(requestedAmount);
    }).catch(cause => { if (active) setError(cause.message || "Could not load the trade workspace."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe;
    const storageKey = "ppc:connected-wallet-address";
    const isWalletAddress = value => /^0x[a-fA-F0-9]{40}$/.test(String(value || ""));
    const syncWalletAddress = value => setWalletAddress(isWalletAddress(value) ? String(value) : "");
    // The shell's WalletConnect control owns the account subscription and publishes
    // account changes. Read its persisted snapshot first so Trade does not miss an
    // account event that fired just before this page mounted.
    try { syncWalletAddress(window.localStorage.getItem(storageKey)); } catch {}
    const onWalletAccountChanged = event => syncWalletAddress(event?.detail?.address);
    const onWalletStorageChanged = event => {
      if (event.key === storageKey) syncWalletAddress(event.newValue);
    };
    window.addEventListener("ppc:wallet-account-changed", onWalletAccountChanged);
    window.addEventListener("storage", onWalletStorageChanged);
    import("../../appkit.js").then(({ appKit }) => {
      if (!active) return;
      try {
        unsubscribe = appKit.subscribeAccount(state => {
          syncWalletAddress(state?.isConnected && state?.address ? state.address : "");
        });
      } catch {}
    }).catch(() => {});
    return () => {
      active = false;
      window.removeEventListener("ppc:wallet-account-changed", onWalletAccountChanged);
      window.removeEventListener("storage", onWalletStorageChanged);
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  useEffect(() => {
    const owner = String(walletAddress || "").toLowerCase();
    if (!owner) {
      setActivity([]);
      setActivityOwner("");
      return;
    }
    let saved = [];
    try {
      saved = sanitizeTradeActivity(JSON.parse(localStorage.getItem("ppc:trade-activity:" + owner) || "[]"), owner);
    } catch {}
    setActivity(saved);
    setActivityOwner(owner);
  }, [walletAddress]);

  useEffect(() => {
    const owner = String(walletAddress || "").toLowerCase();
    if (!owner || activityOwner !== owner) return;
    try { localStorage.setItem("ppc:trade-activity:" + owner, JSON.stringify(activity.slice(0, 50))); } catch {}
  }, [activity, walletAddress, activityOwner]);

  useEffect(() => {
    const owner = String(walletAddress || "").toLowerCase();
    if (!owner || activityOwner !== owner) return;
    const pending = activity.filter(item => item.status === "submitted");
    if (!pending.length) return;
    let active = true;
    (async () => {
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) return;
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) return;
      for (const item of pending) {
        const receipt = await provider.getTransactionReceipt(item.hash);
        if (active && receipt) {
          setActivity(current => updateTradeActivity(current, item.hash, receipt.status === 1 ? "confirmed" : "failed", receipt.blockNumber, owner));
        }
      }
    })().catch(() => {});
    return () => { active = false; };
  }, [walletAddress, activityOwner, activity]);

  useEffect(() => {
    if (!quoteRequest) return;
    const quotedWallet = String(quoteRequest.taker || "").toLowerCase();
    const activeWallet = String(walletAddress || "").toLowerCase();
    if (!activeWallet || quotedWallet !== activeWallet) {
      setQuote(null);
      setQuoteRequest(null);
      setFirmQuote(null);
      setUniswapApproval(null);
      setUniswapQuote(null);
      setUniswapTransaction(null);
    }
  }, [walletAddress, quoteRequest]);

  const asset = useMemo(() => tokens.find(item => item.address.toLowerCase() === assetAddress.toLowerCase()) || null, [tokens, assetAddress]);
  useEffect(() => {
    if (side !== "buy" || !asset?.address || !asset?.symbol) {
      setMarketSentiment({ address:"", status:"idle", result:null, message:"" });
      return;
    }
    const address = String(asset.address).toLowerCase();
    const controller = new AbortController();
    let active = true;
    setMarketSentiment({ address, status:"loading", result:null, message:"Checking 30-day news and issuer sources…" });
    const timeout = window.setTimeout(() => controller.abort(), 25000);
    (async () => {
      try {
        const params = new URLSearchParams({ symbols:String(asset.symbol), lookbackDays:"30" });
        const response = await fetch("/api/news?" + params.toString(), { cache:"no-store", signal:controller.signal });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.detail || payload.error || "News sources could not be retrieved.");
        if (!active || controller.signal.aborted) return;
        const diagnostics = payload.diagnostics || {};
        if (Number(diagnostics.companiesMatched || 0) < 1) {
          setMarketSentiment({ address, status:"unverified", result:null, message:"PPC could not match this ticker to a verified issuer record. No sentiment score is shown." });
          return;
        }
        const newsAvailable = diagnostics.newsDiscoveryAvailable === true;
        const filings = Array.isArray(payload.filings) ? payload.filings : [];
        const items = Array.isArray(payload.items) ? payload.items : [];
        if (!newsAvailable && !filings.length) {
          const reason = diagnostics.newsFailureCodes?.length ? "News providers could not return source data (" + diagnostics.newsFailureCodes.join(", ") + ")." : "News providers did not return source data.";
          setMarketSentiment({ address, status:"unavailable", result:null, message:reason + " This is a retrieval failure, not an insufficient-evidence reading." });
          return;
        }
        const result = buildResearchSentiment({ items, filings, windowDays:30 });
        if (!active || controller.signal.aborted) return;
        setMarketSentiment({
          address,
          status:result.score === null ? "insufficient" : "ready",
          result,
          message:payload.partial ? "Some sources were unavailable; this reading uses only the returned, dated evidence." : ""
        });
      } catch (cause) {
        if (!active) return;
        setMarketSentiment({ address, status:"unavailable", result:null, message:cause?.name === "AbortError" ? "The sentiment source check timed out. Try again." : (cause?.message || "Market sentiment could not be retrieved.") });
      }
    })();
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [side, asset?.address, asset?.symbol]);

  const filteredTokens = useMemo(() => {
    const term = tokenSearch.trim().toLowerCase();
    if (!term) return [];
    return tokens.filter(item => [item.name, item.symbol, item.address].some(value => String(value || "").toLowerCase().includes(term)));
  }, [tokens, tokenSearch]);
  const tradingEnabled = config?.tradingEnabled === true;
  const paused = Boolean(asset?.pausedFeatures?.length);
  const canRequest = Boolean(config?.quoteAggregationConfigured && config?.eligibilityPolicyConfigured && walletAddress && asset && !paused && attested && amount.trim() && !busy && !approvalBusy && !swapBusy && !uniswapBusy);
  const outputDecimals = side === "buy" ? Number(asset?.decimals || 0) : 6;
  const outputSymbol = side === "buy" ? asset?.symbol : "USDC";
  const amountDecimals = 6;
  const sellTokenDecimals = side === "buy" ? 6 : Number(asset?.decimals || 0);
  const canGetFirmQuote = Boolean(!quoteRequest?.buyAmount && tradingEnabled && quote?.quote?.providerId === "0x" && quote.quote.executionSupported === true && attested && walletAddress && quoteRequest && String(quoteRequest.taker || "").toLowerCase() === walletAddress.toLowerCase() && quote?.quote && Number(quote.quote.minOutputShortfallBps) <= 100 && !quote.quote.approvalRequired && quote.quote.balanceCheck?.sufficient === true && !quote.quote.simulationIncomplete && quote.quote.tokenMetadata && quote.quote.tokenMetadata.buyTaxBps === "0" && quote.quote.tokenMetadata.sellTaxBps === "0" && !busy && !approvalBusy && !swapBusy);

  function recordActivity(entry, ownerOverride) {
    const owner = String(ownerOverride || walletAddressRef.current || "").toLowerCase();
    if (!owner) return;
    try {
      const key = "ppc:trade-activity:" + owner;
      const saved = sanitizeTradeActivity(JSON.parse(localStorage.getItem(key) || "[]"), owner);
      const updated = upsertTradeActivity(saved, { ...entry, wallet: owner }, owner);
      localStorage.setItem(key, JSON.stringify(updated));
      if (String(walletAddressRef.current || "").toLowerCase() === owner) setActivity(updated);
    } catch {
      if (String(walletAddressRef.current || "").toLowerCase() === owner) {
        setActivity(current => upsertTradeActivity(current, { ...entry, wallet: owner }, owner));
      }
    }
  }

  function updateActivity(hash, status, blockNumber, ownerOverride) {
    const owner = String(ownerOverride || walletAddressRef.current || "").toLowerCase();
    if (!owner) return;
    if (String(walletAddressRef.current || "").toLowerCase() === owner) {
      setActivity(current => updateTradeActivity(current, hash, status, blockNumber, owner));
      return;
    }
    try {
      const saved = sanitizeTradeActivity(JSON.parse(localStorage.getItem("ppc:trade-activity:" + owner) || "[]"), owner);
      const updated = updateTradeActivity(saved, hash, status, blockNumber, owner);
      localStorage.setItem("ppc:trade-activity:" + owner, JSON.stringify(updated));
    } catch {}
  }

  async function refreshActivity() {
    const owner = String(walletAddressRef.current || "").toLowerCase();
    const pending = sanitizeTradeActivity(activity, owner).filter(item => item.status === "submitted");
    if (!owner || !pending.length || activityRefreshing) return;
    setActivityRefreshing(true);
    try {
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect the wallet to check transaction receipts.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch to Base to check transaction receipts.");
      for (const item of pending) {
        const receipt = await provider.getTransactionReceipt(item.hash);
        if (receipt) updateActivity(item.hash, receipt.status === 1 ? "confirmed" : "failed", receipt.blockNumber, owner);
      }
    } catch (cause) {
      setActivityError(cause.message || "Could not refresh transaction receipts.");
    } finally { setActivityRefreshing(false); }
  }

  function clearQuotes() {
    setQuote(null);
    setQuoteRequest(null);
    setFirmQuote(null);
    setUniswapApproval(null);
    setUniswapQuote(null);
    setUniswapTransaction(null);
    setApprovalHash("");
    setSwapHash("");
    setSwapStatus("");
    setPortfolioSync(null);
  }

  async function postQuote(body) {
    const response = await fetch("/api/trade-quote", {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    return { response, payload };
  }

  async function requestRoute(event) {
    event.preventDefault();
    setError("");
    clearQuotes();
    if (!walletAddress) { setError("Connect your wallet before requesting a route."); return; }
    if (!asset) { setError("Choose a verified tokenized stock."); return; }
    if (paused) { setError("The issuer has paused one or more features for this asset."); return; }
    if (!attested) { setError("Confirm the required non-U.S.-person and permitted-jurisdiction attestation."); return; }
    setBusy(true);
    try {
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect your wallet before checking issuer transfer restrictions.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before checking issuer transfer restrictions.");
      const signer = await provider.getSigner();
      const signerAddress = (await signer.getAddress()).toLowerCase();
      if (signerAddress !== String(walletAddress || "").toLowerCase()) throw new Error("The connected wallet changed. Reconnect before requesting a route.");
      const transferPreflight = await checkB20TransferPreflight({
        provider,
        tokenAddress:asset.address,
        account:signerAddress,
        accountRole:side === "buy" ? "receiver" : "sender"
      });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The issuer's live B20 transfer policy could not be verified.");
      const enteredUsdcAmount = parseUnits(String(amount).replace(/,/g, "").trim(), amountDecimals).toString();
      const requestBody = {
        chainId:8453,
        sellToken:side === "buy" ? USDC : asset.address,
        buyToken:side === "buy" ? asset.address : USDC,
        ...(side === "buy" ? { sellAmount:enteredUsdcAmount } : { buyAmount:enteredUsdcAmount }),
        taker:walletAddress,
        assetAddress:asset.address,
        nonUsPersonAttested:attested,
      };
      setQuoteRequest(requestBody);
      const { response, payload } = await postQuote(requestBody);
      if (!response.ok) throw new Error(payload.error || "Could not retrieve an indicative route.");
      setQuote(payload);
    } catch (cause) {
      setError(cause.message || "Could not retrieve an indicative route.");
    } finally { setBusy(false); }
  }

  async function approveExactAmount() {
    if (!tradingEnabled || !attested || !quote?.quote?.approvalRequired || quote.quote.providerId !== "0x" || Number(quote.quote.chainId || quoteRequest?.chainId) !== 8453 || String(quote.quote.approvalSpender || "").toLowerCase() !== BASE_ALLOWANCE_HOLDER || String(quote.quote.sellToken || "").toLowerCase() !== String(quoteRequest?.sellToken || "").toLowerCase() || String(quote.quote.buyToken || "").toLowerCase() !== String(quoteRequest?.buyToken || "").toLowerCase() || String(quote.quote.sellAmount || "") !== String(quoteRequest?.sellAmount || "") || String(quoteRequest?.assetAddress || "").toLowerCase() !== String(assetAddress || "").toLowerCase() || !quoteRequest || String(quoteRequest.taker || "").toLowerCase() !== String(walletAddress || "").toLowerCase()) return;
    const transactionWallet = String(walletAddress || "").toLowerCase();
    setError("");
    setApprovalBusy(true);
    try {
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect your wallet before approving the exact trade amount.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before approving.");
      const signer = await provider.getSigner();
      const signerAddress = (await signer.getAddress()).toLowerCase();
      if (signerAddress !== walletAddress.toLowerCase() || signerAddress !== String(quoteRequest.taker || "").toLowerCase()) throw new Error("The connected wallet changed. Reconnect and request a fresh route.");
      const transferPreflight = await checkB20TransferPreflight({
        provider,
        tokenAddress:assetAddress,
        account:signerAddress,
        accountRole:side === "buy" ? "receiver" : "sender"
      });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The company's current token rules no longer allow this trade.");
      const approvalInterface = new Interface(["function approve(address spender,uint256 amount) returns (bool)"]);
      const data = approvalInterface.encodeFunctionData("approve", [quote.quote.approvalSpender, BigInt(quote.quote.sellAmount)]);
      const approvalRequest = { to:quote.quote.sellToken, data, value:0n };
      const approvalSimulation = await provider.call({ from:signerAddress, ...approvalRequest });
      const approvalResult = approvalInterface.decodeFunctionResult("approve", approvalSimulation)[0];
      if (approvalResult !== true) throw new Error("The exact token approval simulation did not return success.");
      const latestNetwork = await provider.getNetwork();
      const latestSigner = await (await provider.getSigner()).getAddress();
      if (latestNetwork.chainId !== 8453n || latestSigner.toLowerCase() !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) {
        throw new Error("The wallet or network changed during approval simulation. Reconnect and request a fresh route.");
      }
      const transaction = await signer.sendTransaction(approvalRequest);
      setApprovalHash(transaction.hash);
      recordActivity({
        hash:transaction.hash,
        type:"approval",
        status:"submitted",
        side,
        assetSymbol:side === "buy" ? "USDC" : (asset?.symbol || "TOKEN"),
        summary:"Exact allowance · " + formatUnits(quote.quote.sellAmount, sellTokenDecimals) + " " + (side === "buy" ? "USDC" : (asset?.symbol || "TOKEN")),
        createdAt:new Date().toISOString(),
      }, transactionWallet);
      const receipt = await transaction.wait();
      if (!receipt || receipt.status !== 1) {
        updateActivity(transaction.hash, "failed", null, transactionWallet);
        throw new Error("The allowance transaction did not confirm successfully.");
      }
      updateActivity(transaction.hash, "confirmed", receipt.blockNumber, transactionWallet);
      const refreshed = await postQuote(quoteRequest);
      if (!refreshed.response.ok) throw new Error(refreshed.payload.error || "Approval confirmed, but the route could not be refreshed.");
      setQuote(refreshed.payload);
      setFirmQuote(null);
    } catch (cause) {
      setError(cause.message || "The exact token approval was not completed.");
    } finally { setApprovalBusy(false); }
  }

  async function requestFirmQuote() {
    if (!tradingEnabled || !attested || !canGetFirmQuote || !quoteRequest || String(quoteRequest.taker || "").toLowerCase() !== String(walletAddress || "").toLowerCase()) return;
    setError("");
    setBusy(true);
    setFirmQuote(null);
    try {
      const { response, payload } = await postQuote({ ...quoteRequest, providerId:quote?.quote?.providerId, mode:"firm" });
      if (response.status === 409 && payload.approvalRequired && payload.approvalSpender) {
        setQuote(current => current ? { ...current, quote:{ ...current.quote, approvalRequired:true, approvalSpender:payload.approvalSpender } } : current);
        throw new Error("The provider requires an exact token allowance before it can issue a firm quote.");
      }
      if (!response.ok) throw new Error(payload.error || "Could not retrieve a firm quote.");
      setFirmQuote(payload.firmQuote || null);
      if (!payload.firmQuote) throw new Error("The provider returned no firm quote.");
    } catch (cause) {
      setError(cause.message || "Could not retrieve a firm quote.");
    } finally { setBusy(false); }
  }

  async function requestUniswapApproval() {
    if (!config?.uniswapExecutionAvailable || !attested || quoteRequest?.buyAmount || quote?.quote?.providerId !== "uniswap" || !quoteRequest || String(quoteRequest.taker || "").toLowerCase() !== String(walletAddress || "").toLowerCase()) return;
    setError("");
    setUniswapBusy(true);
    setUniswapApproval(null);
    setUniswapQuote(null);
    setUniswapTransaction(null);
    try {
      const { response, payload } = await postQuote({ ...quoteRequest, mode:"uniswap-approval" });
      if (!response.ok) throw new Error(payload.error || "Could not check Uniswap one-time token permission.");
      setUniswapApproval(payload.approval);
      if (!payload.approval?.approvalRequired) {
        const fresh = await postQuote({ ...quoteRequest, mode:"uniswap-quote" });
        if (!fresh.response.ok) throw new Error(fresh.payload.error || "Could not prepare a Uniswap Classic quote.");
        setUniswapQuote(fresh.payload.uniswapQuote);
      }
    } catch (cause) {
      setError(cause.message || "Could not check Uniswap one-time token permission.");
    } finally { setUniswapBusy(false); }
  }

  async function submitUniswapApproval(kind) {
    if (!config?.uniswapExecutionAvailable || !uniswapApproval || !quoteRequest ||
        String(uniswapApproval.wallet || "").toLowerCase() !== String(walletAddress || "").toLowerCase() ||
        String(uniswapApproval.token || "").toLowerCase() !== String(quoteRequest.sellToken || "").toLowerCase() ||
        String(uniswapApproval.amount || "") !== String(quoteRequest.sellAmount || "") ||
        Number(uniswapApproval.chainId) !== 8453) return;
    const tx = kind === "cancel" ? uniswapApproval.cancel : uniswapApproval.approval;
    if (!tx || String(tx.from || "").toLowerCase() !== String(walletAddress || "").toLowerCase() ||
        Number(tx.chainId) !== 8453 || String(tx.to || "").toLowerCase() !== String(quoteRequest.sellToken || "").toLowerCase() ||
        !/^0x(?:[a-fA-F0-9]{2})+$/.test(String(tx.data || "")) || String(tx.value || "0") !== "0") {
      setError("The Uniswap one-time token permission transaction no longer matches this Base wallet and input token.");
      return;
    }
    const transactionWallet = String(walletAddress || "").toLowerCase();
    setError("");
    setUniswapBusy(true);
    try {
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect your wallet before approving Permit2.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before approving Permit2.");
      const signer = await provider.getSigner();
      const signerAddress = (await signer.getAddress()).toLowerCase();
      if (signerAddress !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) throw new Error("The connected wallet changed. Request a fresh Uniswap approval check.");
      const transferPreflight = await checkB20TransferPreflight({ provider, tokenAddress:assetAddress, account:signerAddress, accountRole:side === "buy" ? "receiver" : "sender" });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The company's current token rules do not allow this trade.");
      const approvalInterface = new Interface(["function approve(address spender,uint256 amount) returns (bool)"]);
      const simulation = await provider.call({ from:signerAddress, to:tx.to, data:tx.data, value:0n });
      if (approvalInterface.decodeFunctionResult("approve", simulation)[0] !== true) throw new Error("PPC could not confirm the token permission test.");
      const latestNetwork = await provider.getNetwork();
      const latestSigner = await (await provider.getSigner()).getAddress();
      if (latestNetwork.chainId !== 8453n || latestSigner.toLowerCase() !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) throw new Error("The wallet or network changed while PPC was checking the token permission.");
      const approvalRequest = { to:tx.to, data:tx.data, value:0n };
      if (tx.gasLimit) {
        const gasLimit = BigInt(tx.gasLimit);
        if (gasLimit <= 0n || gasLimit > 10000000n) throw new Error("The one-time token permission gas limit exceeds the supported safety bound.");
        approvalRequest.gasLimit = gasLimit;
      }
      if (tx.gasPrice) approvalRequest.gasPrice = BigInt(tx.gasPrice);
      else {
        if (tx.maxFeePerGas) approvalRequest.maxFeePerGas = BigInt(tx.maxFeePerGas);
        if (tx.maxPriorityFeePerGas) approvalRequest.maxPriorityFeePerGas = BigInt(tx.maxPriorityFeePerGas);
      }
      const transaction = await signer.sendTransaction(approvalRequest);
      setApprovalHash(transaction.hash);
      recordActivity({ hash:transaction.hash, type:"approval", status:"submitted", side, assetSymbol:side === "buy" ? "USDC" : (asset?.symbol || "TOKEN"), summary:(kind === "cancel" ? "Reset token permission · " : "token permission · ") + formatUnits(quoteRequest.sellAmount, sellTokenDecimals) + " " + (side === "buy" ? "USDC" : (asset?.symbol || "TOKEN")), createdAt:new Date().toISOString() }, transactionWallet);
      const receipt = await transaction.wait();
      if (!receipt || receipt.status !== 1) {
        updateActivity(transaction.hash, "failed", null, transactionWallet);
        throw new Error("The token permission was not confirmed on Base.");
      }
      updateActivity(transaction.hash, "confirmed", receipt.blockNumber, transactionWallet);
      await requestUniswapApproval();
    } catch (cause) {
      setError(cause.message || "The token permission was not completed.");
    } finally { setUniswapBusy(false); }
  }

  async function prepareUniswapSwap() {
    if (!config?.uniswapExecutionAvailable || !uniswapQuote || !quoteRequest || !attested ||
        uniswapQuote.providerId !== "uniswap" || uniswapQuote.routing !== "CLASSIC" || uniswapQuote.chainId !== 8453 ||
        String(uniswapQuote.swapper || "").toLowerCase() !== String(walletAddress || "").toLowerCase() ||
        String(uniswapQuote.sellToken || "").toLowerCase() !== String(quoteRequest.sellToken || "").toLowerCase() ||
        String(uniswapQuote.buyToken || "").toLowerCase() !== String(quoteRequest.buyToken || "").toLowerCase() ||
        String(uniswapQuote.sellAmount || "") !== String(quoteRequest.sellAmount || "") ||
        String(quoteRequest.taker || "").toLowerCase() !== String(walletAddress || "").toLowerCase()) return;
    setError("");
    setUniswapBusy(true);
    setUniswapTransaction(null);
    try {
      let signature;
      if (uniswapQuote.permitData) {
        const { appKit } = await import("../../appkit.js");
        const walletProvider = appKit.getWalletProvider();
        if (!walletProvider) throw new Error("Reconnect your wallet before signing the Permit2 message.");
        const provider = new BrowserProvider(walletProvider);
        const network = await provider.getNetwork();
        if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before signing Permit2.");
        const signer = await provider.getSigner();
        const signerAddress = (await signer.getAddress()).toLowerCase();
        if (signerAddress !== String(walletAddress || "").toLowerCase()) throw new Error("The connected wallet changed. Request a fresh Uniswap quote.");
        signature = await signer.signTypedData(uniswapQuote.permitData.domain, uniswapQuote.permitData.types, uniswapQuote.permitData.values);
        if (String(walletAddressRef.current || "").toLowerCase() !== signerAddress) throw new Error("The wallet changed after Permit2 signing. Request a fresh quote.");
      }
      const { response, payload } = await postQuote({ ...quoteRequest, mode:"uniswap-swap", quoteState:uniswapQuote, signature });
      if (!response.ok) throw new Error(payload.error || "Uniswap could not prepare the Classic swap transaction.");
      setUniswapTransaction(payload.uniswapTransaction);
    } catch (cause) {
      setError(cause.message || "Could not prepare the Uniswap Classic swap transaction.");
    } finally { setUniswapBusy(false); }
  }

  async function confirmUniswapSwap() {
    if (!config?.uniswapExecutionAvailable || !uniswapTransaction?.transaction || !uniswapQuote || !quoteRequest || !attested ||
        uniswapQuote.chainId !== 8453 || String(uniswapQuote.swapper || "").toLowerCase() !== String(walletAddress || "").toLowerCase() ||
        String(uniswapQuote.sellToken || "").toLowerCase() !== String(quoteRequest.sellToken || "").toLowerCase() ||
        String(uniswapQuote.buyToken || "").toLowerCase() !== String(quoteRequest.buyToken || "").toLowerCase() ||
        String(uniswapQuote.sellAmount || "") !== String(quoteRequest.sellAmount || "")) return;
    const transactionWallet = String(walletAddress || "").toLowerCase();
    const tx = uniswapTransaction.transaction;
    if (uniswapTransaction.providerId !== "uniswap" || uniswapTransaction.chainId !== 8453 ||
        String(uniswapTransaction.swapper || "").toLowerCase() !== transactionWallet ||
        String(uniswapTransaction.sellToken || "").toLowerCase() !== String(quoteRequest.sellToken || "").toLowerCase() ||
        String(uniswapTransaction.buyToken || "").toLowerCase() !== String(quoteRequest.buyToken || "").toLowerCase() ||
        String(uniswapTransaction.sellAmount || "") !== String(quoteRequest.sellAmount || "") ||
        String(tx.from || "").toLowerCase() !== transactionWallet || Number(tx.chainId) !== 8453 ||
        !/^0x[a-fA-F0-9]{40}$/.test(String(tx.to || "")) ||
        !/^0x(?:[a-fA-F0-9]{2})+$/.test(String(tx.data || "")) || String(tx.value || "0") !== "0") {
      setUniswapTransaction(null);
      setError("The Uniswap transaction does not match the current wallet, Base network and exact trade request.");
      return;
    }
    const expiryTime = Date.parse(uniswapTransaction.expiresAt || "");
    if (!Number.isFinite(expiryTime) || Date.now() >= expiryTime) {
      setUniswapTransaction(null);
      setError("This Uniswap trade offer has expired. Please check the trade options again.");
      return;
    }
    setError("");
    setSwapBusy(true);
    setSwapStatus("");
    try {
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect your wallet before approving the Uniswap trade.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before confirming the Uniswap swap.");
      const signer = await provider.getSigner();
      const signerAddress = (await signer.getAddress()).toLowerCase();
      if (signerAddress !== transactionWallet) throw new Error("The connected wallet changed. Request a fresh Uniswap quote.");
      const transferPreflight = await checkB20TransferPreflight({ provider, tokenAddress:assetAddress, account:signerAddress, accountRole:side === "buy" ? "receiver" : "sender" });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The company's current token rules no longer allow this trade.");
      const value = BigInt(tx.value || "0");
      const gasLimit = tx.gasLimit ? BigInt(tx.gasLimit) : await provider.estimateGas({ from:signerAddress, to:tx.to, data:tx.data, value });
      if (value !== 0n || gasLimit <= 0n || gasLimit > 10000000n) throw new Error("The Uniswap transaction contains unsafe native value or gas-limit parameters.");
      if (Date.now() >= expiryTime) throw new Error("This Uniswap trade offer expired before the test was complete.");
      await provider.call({ from:signerAddress, to:tx.to, data:tx.data, value });
      const latestNetwork = await provider.getNetwork();
      const latestSigner = await (await provider.getSigner()).getAddress();
      if (latestNetwork.chainId !== 8453n || latestSigner.toLowerCase() !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) throw new Error("The wallet or network changed while PPC was checking this trade.");
      if (Date.now() >= expiryTime) throw new Error("This Uniswap trade offer expired while PPC was checking it.");
      const request = { to:tx.to, data:tx.data, value, gasLimit };
      if (tx.gasPrice) request.gasPrice = BigInt(tx.gasPrice);
      else {
        if (tx.maxFeePerGas) request.maxFeePerGas = BigInt(tx.maxFeePerGas);
        if (tx.maxPriorityFeePerGas) request.maxPriorityFeePerGas = BigInt(tx.maxPriorityFeePerGas);
      }
      const transaction = await signer.sendTransaction(request);
      setSwapHash(transaction.hash);
      recordActivity({ hash:transaction.hash, type:"swap", status:"submitted", side, assetSymbol:asset?.symbol || "TOKEN", summary:(side === "buy" ? "Buy " : "Sell ") + (asset?.symbol || "token") + " · " + formatUnits(uniswapTransaction.sellAmount, sellTokenDecimals) + " " + (side === "buy" ? "USDC" : (asset?.symbol || "TOKEN")) + " · min " + formatUnits(uniswapTransaction.minBuyAmount, outputDecimals) + " " + outputSymbol + " · Uniswap Classic", createdAt:new Date().toISOString() }, transactionWallet);
      const receipt = await transaction.wait();
      if (!receipt || receipt.status !== 1) {
        updateActivity(transaction.hash, "failed", null, transactionWallet);
        throw new Error("The Uniswap swap transaction reverted. Check the transaction on BaseScan.");
      }
      updateActivity(transaction.hash, "confirmed", receipt.blockNumber, transactionWallet);
      setSwapStatus("confirmed");
      setUniswapTransaction(null);
      setUniswapQuote(null);
      setUniswapApproval(null);
      setPortfolioSync({ status:"refreshing", message:"Uniswap swap confirmed. Reconciling the wallet's Base holdings…" });
      try {
        const portfolioResponse = await fetch("/api/portfolio?address=" + encodeURIComponent(transactionWallet), { cache:"no-store" });
        const portfolioPayload = await portfolioResponse.json().catch(() => ({}));
        if (!portfolioResponse.ok) throw new Error(portfolioPayload.error || portfolioPayload.message || "Portfolio scan unavailable.");
        if (String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) {
          setPortfolioSync({ status:"wallet-changed", message:"Uniswap swap confirmed for the previous wallet. Reconnect it to view refreshed holdings." });
        } else if (portfolioPayload.scanComplete !== true) {
          setPortfolioSync({ status:"partial", message:"Uniswap swap confirmed. Portfolio scan returned partial data; refresh the Portfolio workspace to review remaining reads." });
        } else {
          const holdings = Array.isArray(portfolioPayload.holdings) ? portfolioPayload.holdings : [];
          setPortfolioSync({ status:"complete", message:"Portfolio reconciled after Uniswap confirmation · " + holdings.length + " supported holdings detected.", holdingsCount:holdings.length });
          window.dispatchEvent(new CustomEvent("ppc:portfolio-refresh", { detail:{ walletAddress:transactionWallet, transactionHash:transaction.hash } }));
        }
      } catch (syncError) {
        setPortfolioSync({ status:"unavailable", message:"Uniswap swap confirmed, but the portfolio refresh could not complete: " + (syncError.message || "scan unavailable") });
      }
    } catch (cause) {
      const b20Failure = decodeB20TransferRevertWithContext(cause);
      setError(b20Failure?.message || cause.message || "The Uniswap swap was not submitted or confirmed.");
    } finally { setSwapBusy(false); }
  }

  async function confirmSwap() {
    if (!tradingEnabled || !attested || !firmQuote?.transaction || !quoteRequest) return;
    const transactionWallet = String(walletAddress || "").toLowerCase();
    const binding = firmQuote.executionBinding || {};
    const requestMatchesFirmQuote =
      firmQuote.providerId === "0x" && firmQuote.executionAdapterId === "0x-allowance-holder" && firmQuote.executionSupported === true &&
      Number(binding.chainId) === 8453 && String(binding.taker || "").toLowerCase() === transactionWallet &&
      String(binding.sellToken || "").toLowerCase() === String(quoteRequest.sellToken || "").toLowerCase() &&
      String(binding.buyToken || "").toLowerCase() === String(quoteRequest.buyToken || "").toLowerCase() &&
      String(binding.sellAmount || "") === String(quoteRequest.sellAmount || "") &&
      firmQuote.chainId === 8453 &&
      String(firmQuote.sellToken || "").toLowerCase() === String(quoteRequest.sellToken || "").toLowerCase() &&
      String(firmQuote.buyToken || "").toLowerCase() === String(quoteRequest.buyToken || "").toLowerCase() &&
      String(firmQuote.sellAmount || "") === String(quoteRequest.sellAmount || "");
    if (!requestMatchesFirmQuote || String(quoteRequest.taker || "").toLowerCase() !== walletAddress.toLowerCase() || String(firmQuote.allowanceTarget || "").toLowerCase() !== BASE_ALLOWANCE_HOLDER || String(firmQuote.transaction?.to || "").toLowerCase() !== BASE_ALLOWANCE_HOLDER || !/^0x(?:[a-fA-F0-9]{2})+$/.test(String(firmQuote.transaction?.data || "")) || String(firmQuote.transaction?.value ?? "0") !== "0") {
      setFirmQuote(null);
      setError("Your wallet or trade details changed. Please check the trade options again.");
      return;
    }
    setError("");
    setSwapBusy(true);
    setSwapStatus("");
    try {
      const expiryTime = Date.parse(firmQuote.expiresAt || "");
      if (!Number.isFinite(expiryTime) || Date.now() >= expiryTime) {
        setFirmQuote(null);
        throw new Error("This trade offer has expired. Please get a new price estimate.");
      }
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect your wallet before approving the trade.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before confirming the swap.");
      const signer = await provider.getSigner();
      const signerAddress = (await signer.getAddress()).toLowerCase();
      if (signerAddress !== walletAddress.toLowerCase()) throw new Error("The connected wallet changed. Request a fresh quote.");
      const transferPreflight = await checkB20TransferPreflight({
        provider,
        tokenAddress:assetAddress,
        account:signerAddress,
        accountRole:side === "buy" ? "receiver" : "sender"
      });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The company's current token rules no longer allow this trade.");
      const txData = firmQuote.transaction;
      const txValue = BigInt(txData.value || "0");
      const txGas = BigInt(txData.gas);
      const txGasPrice = BigInt(txData.gasPrice);
      if (txGas <= 0n || txGas > 10000000n || txGasPrice <= 0n || txValue !== 0n) {
        throw new Error("The trade offer contains fee or payment details that failed PPC's safety checks.");
      }
      if (Date.now() >= expiryTime) {
        setFirmQuote(null);
        throw new Error("This trade offer expired before the test was complete. Please get a new offer.");
      }
      // Simulate the exact provider transaction from the connected wallet against current Base state.
      await provider.call({ from: signerAddress, to: txData.to, data: txData.data, value: txValue });
      const latestNetwork = await provider.getNetwork();
      const latestSigner = await (await provider.getSigner()).getAddress();
      if (latestNetwork.chainId !== 8453n || latestSigner.toLowerCase() !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) {
        setFirmQuote(null);
        throw new Error("The wallet or network changed while PPC was checking this trade. Please get a new offer.");
      }
      if (Date.now() >= expiryTime) {
        setFirmQuote(null);
        throw new Error("This trade offer expired while PPC was checking it. Please get a new offer.");
      }
      const transaction = await signer.sendTransaction({
        to: txData.to,
        data: txData.data,
        value: txValue,
        gasLimit: txGas,
        gasPrice: txGasPrice,
      });
      setSwapHash(transaction.hash);
      recordActivity({
        hash:transaction.hash,
        type:"swap",
        status:"submitted",
        side,
        assetSymbol:asset?.symbol || "TOKEN",
        summary:(side === "buy" ? "Buy " : "Sell ") + (asset?.symbol || "token") + " · " + formatUnits(firmQuote.sellAmount, sellTokenDecimals) + " " + (side === "buy" ? "USDC" : (asset?.symbol || "TOKEN")) + " · min " + formatUnits(firmQuote.minBuyAmount, outputDecimals) + " " + outputSymbol,
        createdAt:new Date().toISOString(),
      }, transactionWallet);
      const receipt = await transaction.wait();
      if (!receipt || receipt.status !== 1) {
        updateActivity(transaction.hash, "failed", null, transactionWallet);
        throw new Error("The swap transaction reverted. Check the transaction on BaseScan.");
      }
      updateActivity(transaction.hash, "confirmed", receipt.blockNumber, transactionWallet);
      setSwapStatus("confirmed");
      setFirmQuote(null);
      setPortfolioSync({ status:"refreshing", message:"Swap confirmed. Reconciling the wallet's Base holdings…" });
      try {
        const portfolioResponse = await fetch("/api/portfolio?address=" + encodeURIComponent(transactionWallet), { cache:"no-store" });
        const portfolioPayload = await portfolioResponse.json().catch(() => ({}));
        if (!portfolioResponse.ok) throw new Error(portfolioPayload.error || portfolioPayload.message || "Portfolio scan unavailable.");
        if (String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) {
          setPortfolioSync({ status:"wallet-changed", message:"Swap confirmed for the previous wallet. Reconnect it to view refreshed holdings." });
        } else if (portfolioPayload.scanComplete !== true) {
          setPortfolioSync({ status:"partial", message:"Swap confirmed. Portfolio scan returned partial data; refresh the Portfolio workspace to review remaining reads." });
        } else {
          const holdings = Array.isArray(portfolioPayload.holdings) ? portfolioPayload.holdings : [];
          setPortfolioSync({ status:"complete", message:"Portfolio reconciled after confirmation · " + holdings.length + " supported holdings detected.", holdingsCount:holdings.length });
          window.dispatchEvent(new CustomEvent("ppc:portfolio-refresh", { detail:{ walletAddress:transactionWallet, transactionHash:transaction.hash } }));
        }
      } catch (syncError) {
        setPortfolioSync({ status:"unavailable", message:"Swap confirmed, but the portfolio refresh could not complete: " + (syncError.message || "scan unavailable") });
      }
    } catch (cause) {
      const b20Failure = decodeB20TransferRevertWithContext(cause);
      setError(b20Failure?.message || cause.message || "The swap was not submitted or confirmed.");
    } finally { setSwapBusy(false); }
  }

  return <div style={{width:"100%",maxWidth:"none",margin:0,display:"grid",gap:18,color:"var(--text)"}}>
    <section style={{display:"flex",justifyContent:"space-between",gap:18,alignItems:"end",flexWrap:"wrap"}}>
      <div>
        <div style={{fontSize:9,letterSpacing:".16em",fontWeight:850,color:"var(--brand)"}}>BASE NETWORK · YOU KEEP CONTROL OF YOUR FUNDS</div>
        <h1 style={{fontSize:34,letterSpacing:"-.04em",margin:"8px 0"}}>Buy or sell stock-linked tokens</h1>
        <p style={{fontSize:12,lineHeight:1.7,color:"var(--muted)",maxWidth:650,margin:0}}>Compare available trade options for a supported stock-linked token on Base. PPC never holds your money. Your wallet asks you to approve every permission and trade.</p>
      </div>
      <div style={{fontSize:10,color:walletAddress?"var(--brand)":"var(--amber)",background:walletAddress?"color-mix(in srgb,var(--brand) 10%,var(--surface))":"var(--surface2)",border:"1px solid "+(walletAddress?"var(--line2)":"var(--line2)"),padding:"8px 11px",borderRadius:20}}>{walletAddress?walletAddress.slice(0,6)+"…"+walletAddress.slice(-4):"Wallet not connected"}</div>
    </section>

    {!loading&&config?.executionReadiness&&<section style={shell} aria-label="Live execution readiness">
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
        <b style={{fontSize:13}}>Live execution readiness</b>
        <span style={{fontSize:9,fontWeight:850,color:config.executionReadiness.ready?"var(--positive, #287449)":"var(--amber)"}}>{config.executionReadiness.ready?"Prerequisites configured":"Execution currently blocked"}</span>
      </div>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7,margin:"7px 0 12px"}}>{config.executionReadiness.ready?"The server-side release prerequisites are configured. PPC will still re-check the selected asset, jurisdiction, wallet, quote freshness, exact simulation and transaction details for every trade.":"Indicative prices and live execution are separate capabilities. The checks below explain what is preventing a firm trade offer; no wallet approval or transaction can proceed until every required gate is satisfied."}</p>
      <div style={{display:"grid",gap:10}}>
        {config.executionReadiness.checks.map(check=><div key={check.id} style={{display:"grid",gridTemplateColumns:"minmax(150px, 0.7fr) minmax(0, 1.8fr)",gap:10,alignItems:"start",borderTop:"1px solid var(--line)",paddingTop:9}}>
          <b style={{fontSize:10,color:check.configured?"var(--positive, #287449)":"var(--amber)"}}>{check.configured?"Configured":"Action required"} · {check.label}</b>
          <div style={{fontSize:10,color:"var(--muted)",lineHeight:1.65}}>{check.detail}{check.requiredChecks?.length>0&&<div style={{marginTop:5}}>Required checks: {check.requiredChecks.map(value=>({person:"investor identity",beneficialOwner:"beneficial owner",sanctions:"sanctions",sourceWallet:"source wallet",destinationWallet:"destination wallet"}[value]||value)).join(" · ")}.</div>}</div>
        </div>)}
      </div>
      <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.6,margin:"12px 0 0"}}>No compliance gate is bypassed. A configured provider or policy does not guarantee that a particular asset, wallet or jurisdiction is eligible.</p>
    </section>}

    <section style={shell} aria-label="Find a stock-linked token">
      <label style={{...label,display:"grid",gap:8}}>
        <span>SEARCH STOCK-LINKED TOKENS</span>
        <input value={tokenSearch} onChange={event=>setTokenSearch(event.target.value)} placeholder="Search by company name, ticker or contract address…" aria-label="Search stock-linked tokens" style={input} disabled={loading||approvalBusy||swapBusy||uniswapBusy}/>
      </label>
      {tokenSearch.trim()&&<div role="listbox" aria-label="Matching supported stock-linked tokens" style={{display:"grid",gap:6,marginTop:10}}>
        {filteredTokens.slice(0,10).map(token=><button key={token.address} type="button" role="option" aria-selected={token.address.toLowerCase()===assetAddress.toLowerCase()} onClick={()=>{setAssetAddress(token.address);setTokenSearch("");clearQuotes();setError("");}} disabled={loading||approvalBusy||swapBusy||uniswapBusy} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,width:"100%",textAlign:"left",padding:"10px 12px",borderRadius:8,border:"1px solid "+(token.address.toLowerCase()===assetAddress.toLowerCase()?"var(--brand)":"var(--line2)"),background:token.address.toLowerCase()===assetAddress.toLowerCase()?"color-mix(in srgb,var(--brand) 9%,var(--surface))":"var(--surface2)",color:"var(--text)",cursor:"pointer"}}>
          <span><b style={{display:"block",fontSize:11}}>{token.name}</b><small style={{fontSize:9,color:"var(--muted)"}}>{token.symbol} · {token.address.slice(0,6)}…{token.address.slice(-4)}</small></span>
          <span style={{fontSize:9,color:"var(--brand)",fontWeight:800}}>{token.address.toLowerCase()===assetAddress.toLowerCase()?"Selected":"Select"}</span>
        </button>)}
        {!filteredTokens.length&&<p role="status" style={{fontSize:10,color:"var(--muted)",margin:0}}>No supported stock-linked tokens match “{tokenSearch}”. Try a company name or ticker.</p>}
        {filteredTokens.length>10&&<p style={{fontSize:9,color:"var(--muted)",margin:0}}>Showing the first 10 matches. Refine your search to narrow the list.</p>}
      </div>}
    </section>

    <section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap",marginBottom:16}}>
        <div><b style={{fontSize:13}}>Compare trade options</b><p style={{fontSize:10,color:"var(--dim)",margin:"5px 0 0"}}>Compare prices → allow the exact token amount (if needed) → review the trade → approve it in your wallet</p></div>
        <div style={{display:"flex",gap:5,background:"var(--surface2)",padding:4,borderRadius:9}}>
          {["buy","sell"].map(value=><button key={value} type="button" className={"trade-side-button trade-side-"+value} aria-pressed={side===value} onClick={()=>{setSide(value);clearQuotes();setError("");}} disabled={approvalBusy||swapBusy||uniswapBusy}>{value}</button>)}
        </div>
      </div>
      <form onSubmit={requestRoute} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}>
        {asset&&<div style={{gridColumn:"1 / -1",padding:"2px 0 4px"}}><AssetIdentity name={asset.name} symbol={asset.symbol} logoUrl={asset.icon||asset.iconUrl} size={38}/></div>}
        <label style={label}>STOCK-LINKED TOKEN
          <select value={assetAddress} onChange={event=>{setAssetAddress(event.target.value);clearQuotes();}} style={input} disabled={loading||approvalBusy||swapBusy||uniswapBusy}>
            {tokens.map(token=><option key={token.address} value={token.address}>{token.name} ({token.symbol})</option>)}
          </select>
        </label>
        <label style={label}>{side==="buy"?"SPEND AMOUNT (USDC)":"RECEIVE AMOUNT (USDC)"}
          <input value={amount} onChange={event=>{setAmount(event.target.value);clearQuotes();}} inputMode="decimal" placeholder="200.00" style={input} disabled={approvalBusy||swapBusy}/>
          <small style={{fontSize:9,color:"var(--muted)",lineHeight:1.5}}>{side==="buy"?"Enter the USDC you want to spend.":"Enter the USDC you want to receive. PPC calculates the maximum stock-token amount needed when you compare trade options."}</small>
        </label>
        <label style={label}>{side==="buy"?"PAYMENT":"SETTLEMENT ASSET"}
          <input value="Native USDC on Base" readOnly style={{...input,background:"var(--surface2)",color:"var(--muted)"}}/>
        </label>
        <div style={{display:"flex",alignItems:"end"}}>
          <button type="submit" disabled={!canRequest} style={{width:"100%",minHeight:42,border:0,borderRadius:8,background:canRequest?"var(--brand)":"var(--dim)",color:"var(--brand-contrast, #fff)",fontSize:10,fontWeight:850,cursor:canRequest?"pointer":"not-allowed"}}>{busy?"Checking trade options…":"Compare trade options →"}</button>
        </div>
        <label style={{gridColumn:"1 / -1",display:"flex",gap:9,alignItems:"flex-start",fontSize:10,lineHeight:1.65,color:"var(--muted)"}}>
          <input type="checkbox" checked={attested} onChange={event=>{setAttested(event.target.checked);clearQuotes();setError("");}} disabled={approvalBusy||swapBusy||uniswapBusy} style={{marginTop:2}}/>
          <span>For this stock-linked token, I confirm that I am not in the United States and that the company allows people in my location to trade it. PPC still checks the token's rules. This confirmation does not replace those checks.</span>
        </label>
        {side === "buy" && asset && <section aria-label="Market sentiment for selected token" aria-live="polite" style={{gridColumn:"1 / -1",border:"1px solid var(--line)",borderRadius:9,padding:14,background:"var(--surface2)",display:"grid",gap:9}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <div><div style={{fontSize:9,fontWeight:850,letterSpacing:".13em",color:"var(--muted)"}}>MARKET SENTIMENT</div><b style={{fontSize:12,display:"block",marginTop:3}}>{asset.name} ({asset.symbol})</b></div>
            <span style={{fontSize:9,color:"var(--muted)"}}>News + SEC filings · 30-day window</span>
          </div>
          {marketSentiment.address !== String(asset.address).toLowerCase() || marketSentiment.status === "loading" ? <p role="status" style={{fontSize:10,color:"var(--muted)",margin:0}}>Checking current issuer-linked news and filings…</p> :
            marketSentiment.status === "ready" && marketSentiment.result ? <div style={{display:"grid",gap:7}}>
              <div style={{display:"flex",alignItems:"baseline",gap:9,flexWrap:"wrap"}}><b style={{fontSize:18}}>{marketSentiment.result.label}</b><span style={{fontSize:11,color:"var(--muted)"}}>Sentiment score: {marketSentiment.result.score > 0 ? "+" : ""}{marketSentiment.result.score} / 100</span></div>
              <div style={{fontSize:9,color:"var(--muted)"}}>{marketSentiment.result.count} unique dated sources · {marketSentiment.result.positive} positive · {marketSentiment.result.negative} negative · {marketSentiment.result.neutral} neutral</div>
              <p style={{fontSize:9,color:"var(--muted)",margin:0,lineHeight:1.6}}>This measures reported article tone, not price direction or investment merit. Verify the original sources before acting.</p>
              {marketSentiment.message && <p style={{fontSize:9,color:"var(--amber)",margin:0}}>{marketSentiment.message}</p>}
              {marketSentiment.result.evidence.slice(0,4).map((item,index)=><div key={item.url || item.title+index} style={{fontSize:9,borderTop:"1px solid var(--line)",paddingTop:6}}><a href={item.url} target="_blank" rel="noreferrer" style={{color:"var(--brand)"}}>{item.title}</a><span style={{color:"var(--muted)"}}> · {item.source} · {new Date(item.publishedAt).toLocaleDateString()}</span></div>)}
            </div> :
            marketSentiment.status === "insufficient" && marketSentiment.result ? <div><b style={{fontSize:12}}>Insufficient data</b><p style={{fontSize:10,color:"var(--muted)",margin:"4px 0 0"}}>{marketSentiment.result.insufficientReason} {marketSentiment.result.count} qualifying unique dated sources found. No directional score is displayed.</p></div> :
            <p role="status" style={{fontSize:10,color:marketSentiment.status === "unavailable" || marketSentiment.status === "unverified" ? "var(--amber)" : "var(--muted)",margin:0}}>{marketSentiment.message || "Market sentiment is not available for this token."}</p>}
        </section>}
      </form>
      {loading&&<p style={{fontSize:10,color:"var(--dim)",margin:"14px 0 0"}}>Loading supported tokens and trade settings…</p>}
      {!loading&&config&&<div style={{marginTop:16,padding:13,borderRadius:8,background:tradingEnabled?"color-mix(in srgb,var(--positive, #287449) 10%,var(--surface))":"var(--surface2)",border:"1px solid "+(tradingEnabled?"var(--line2)":"var(--line2)")}}>
        <b style={{fontSize:10,color:tradingEnabled||config?.uniswapExecutionAvailable?"var(--positive, #287449)":"var(--amber)"}}>{tradingEnabled?"0x trade service and required checks are ready":config?.uniswapExecutionAvailable?"Uniswap trade checks are ready":"Live execution readiness is incomplete — review the remaining prerequisites"}</b>
        <ul style={{fontSize:10,lineHeight:1.8,color:"var(--muted)",paddingLeft:18,margin:"7px 0 0"}}>
          <li>0x broad aggregation adapter: {config.routingConfigured?"configured":"not configured"}</li>
          <li>Uniswap price comparison: {config.uniswapConfigured?"configured":"not configured"}</li>
          <li>Price checks: {config.quoteAggregationConfigured?"available":"no provider keys configured"}</li>
          <li>Services that can prepare a trade: {config.executableProviders?.join(", ")||"none configured"}</li>
          <li>Uniswap safety checks: {config.uniswapExecutionAvailable?"configured":"fail-closed until eligibility policy, screening and API credentials are available"}</li>
          <li>Rules that decide who can trade this token: {config.eligibilityPolicyConfigured?"configured":"not configured — fail-closed"}</li>
          <li>Counterparty screening: {config.counterpartyScreening?.configured?"configured":config.counterpartyScreening?.reason||"not configured — firm quotes and execution remain unavailable"}</li>
          {Array.isArray(config.counterpartyScreening?.requiredChecks)&&config.counterpartyScreening.requiredChecks.map(check=><li key={check}>Required screening check: {check}</li>)}
          <li>Next step: integrate an owner-approved screening provider and populate issuer-sourced, exact-contract eligibility policy. These are readiness dependencies, not environment-flag switches.</li>
          <li>You must approve every trade in your wallet. PPC never holds your money.</li>
        </ul>
      </div>}
      {paused&&<p role="alert" style={{fontSize:10,color:"var(--red)",marginTop:12}}>The company has paused this token. Trade requests are turned off.</p>}
      {error&&<p role="alert" style={{fontSize:10,color:"var(--red)",background:"var(--surface2)",border:"1px solid var(--line2)",padding:10,borderRadius:7,marginTop:12}}>{error}</p>}
    </section>

    {quote?.providerQuotes?.length>0&&<section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        <div><div style={{fontSize:9,color:"var(--brand)",fontWeight:850,letterSpacing:".14em"}}>COMPARE AVAILABLE TRADE OPTIONS</div><h2 style={{fontSize:16,margin:"5px 0"}}>Compare available options</h2></div>
        <span style={{fontSize:9,padding:"6px 9px",borderRadius:20,background:quote.sourceCoverage?.complete?"color-mix(in srgb,var(--positive, #287449) 10%,var(--surface))":"var(--surface2)",color:quote.sourceCoverage?.complete?"var(--positive, #287449)":"var(--amber)"}}>{quote.sourceCoverage?.successfulProviderCount||quote.providerQuotes.length} / {quote.sourceCoverage?.configuredProviderCount||quote.providerQuotes.length} providers returned prices</span>
      </div>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.65,margin:"8px 0 12px"}}>Choose an option to see its estimated price. The option showing the most tokens is not always the cheapest after network fees and provider charges. Some services do not provide enough information to estimate how much the price may change during a trade. PPC will not guess.</p>
      {quote.valuationDisclosure&&<p style={{fontSize:9,color:"var(--muted)",lineHeight:1.55,margin:"0 0 10px"}}>{quote.valuationDisclosure}</p>}
      <div style={{display:"grid",gap:8}}>
        {quote.providerQuotes.map(route=><button key={route.providerId} type="button" onClick={()=>{setQuote(current=>current?{...current,quote:route}:current);setFirmQuote(null);setUniswapApproval(null);setUniswapQuote(null);setUniswapTransaction(null);}} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,textAlign:"left",padding:12,borderRadius:9,border:quote.quote?.providerId===route.providerId?"1px solid var(--brand)":"1px solid var(--line)",background:quote.quote?.providerId===route.providerId?"color-mix(in srgb,var(--brand) 8%,var(--surface))":"var(--surface)",color:"var(--text)",cursor:"pointer"}}>
          <span><b style={{display:"block",fontSize:11}}>{route.provider}</b><small style={{display:"block",fontSize:9,color:"var(--muted)",marginTop:4}}>{route.routing||route.route?.sources?.join(" · ")||"How the trade is routed"} · {quoteRequest?.buyAmount?"Exact USDC output · estimate only":route.executionSupported?"0x trade support":route.providerId==="uniswap"?(config?.uniswapExecutionAvailable?"Trade preparation · safety checks required":"Trade preparation · safety checks not ready"):"Price estimate only"}</small><small style={{display:"block",fontSize:9,color:"var(--muted)",marginTop:3}}>{route.routeEconomics?.networkFee?"Base network fee "+formatUnits(route.routeEconomics.networkFee.amount,18,8)+" ETH":route.routeEconomics?.estimatedGasUsd?"Estimated gas $"+route.routeEconomics.estimatedGasUsd:"Network cost unavailable"} · {route.routeEconomics?.providerFees?.length?route.routeEconomics.providerFees.length+" provider fee component(s)": "No provider fee breakdown"} · {route.fetchedAt?"Price checked "+new Date(route.fetchedAt).toLocaleTimeString():"Price check time unavailable"}</small></span>
          <span style={{textAlign:"right"}}><b style={{display:"block",fontSize:12}}>{formatUnits(route.routeEconomics?.netOutputComparable?route.routeEconomics.netOutputAmount:route.buyAmount,outputDecimals)} {outputSymbol}</b><small style={{display:"block",fontSize:9,color:"var(--muted)",marginTop:4}}>{route.routeEconomics?.netOutputComparable?"Estimated amount after network fees":"Amount before fees"} · Min {formatUnits(route.minBuyAmount,outputDecimals)}</small></span>
        </button>)}
      </div>
      {quote.sourceCoverage?.providers?.some(provider=>provider.status==="unavailable")&&<p style={{fontSize:9,color:"var(--amber)",marginTop:10}}>Some trade providers could not return a valid price offer: {quote.sourceCoverage.providers.filter(provider=>provider.status==="unavailable").map(provider=>provider.name+": "+provider.reason).join(" · ")}</p>}
      <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.6,marginTop:10}}>{quote.sourceCoverage?.comparisonBasis||"Provider costs are displayed in their source denominations. PPC does not calculate net output across providers until a verified output-token price and consistent fee valuation are available."}</p>
    </section>}

    {quote&&<section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        <div><div style={{fontSize:9,color:"var(--brand)",fontWeight:850,letterSpacing:".14em"}}>SELECTED TRADE OPTION · ESTIMATE</div><h2 style={{fontSize:17,margin:"5px 0"}}>{formatUnits(quote.quote.buyAmount,outputDecimals)} {outputSymbol}</h2></div>
        <span style={{fontSize:9,padding:"6px 9px",borderRadius:20,background:"var(--surface2)",color:"var(--amber)",border:"1px solid var(--line2)"}}>Estimate only — cannot be used to trade</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10,marginTop:14}}>
        <div style={{background:"var(--surface2)",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"var(--dim)"}}>Minimum amount you may receive</small><b style={{display:"block",marginTop:5,fontSize:12}}>{formatUnits(quote.quote.minBuyAmount,outputDecimals)} {outputSymbol}</b></div>
        <div style={{background:"var(--surface2)",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"var(--dim)"}}>Steps in this trade</small><b style={{display:"block",marginTop:5,fontSize:12}}>{quote.quote.route.sources.length}</b></div>
        <div style={{background:"var(--surface2)",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"var(--dim)"}}>Estimated network fee</small><b style={{display:"block",marginTop:5,fontSize:12}}>{quote.quote.gasEstimate||"—"}</b></div>
        <div style={{background:"var(--surface2)",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"var(--dim)"}}>Base network fee</small><b style={{display:"block",marginTop:5,fontSize:12}}>{quote.quote.totalNetworkFeeWei?formatUnits(quote.quote.totalNetworkFeeWei,18,8)+" ETH":"—"}</b></div>
      </div>
      <div style={{marginTop:13,fontSize:10,color:"var(--muted)",lineHeight:1.7}}>{quoteRequest?.buyAmount?<>USDC target: {formatUnits(quoteRequest.buyAmount,6)} USDC · estimated stock tokens to sell: up to {formatUnits(quote.quote.maxSellAmount||quote.quote.sellAmount,sellTokenDecimals)} {asset?.symbol}. This is an indicative maximum-input quote; no firm sell execution is enabled for this quote type yet. </>:null}Trade service: {quote.quote.provider} · Route details: {quote.quote.route.sources.join(" · ")||"Not provided"} · Minimum amount safety margin: {quote.quote.minOutputShortfallBps} basis points</div>{quote.quote.routeEconomics?.providerFees?.length>0&&<div style={{marginTop:8,fontSize:9,color:"var(--muted)"}}>Service fees (shown in the service's own units; exact token decimals not checked): {quote.quote.routeEconomics.providerFees.map((fee,index)=><span key={index}>{index?" · ":""}{fee.type}: {fee.amount} units of {shortAddress(fee.token)}</span>)}</div>}{quote.quote.routeEconomics?.netOutputComparable?<><p style={{fontSize:9,color:"var(--positive, #287449)",lineHeight:1.6,marginTop:8}}>Estimated amount after network fees: {formatUnits(quote.quote.routeEconomics.netOutputAmount,outputDecimals)} {outputSymbol} · Gas cost ${quote.quote.routeEconomics.networkFeeUsd} USD · Reference: {quote.quote.routeEconomics.priceReference}. Provider fees are excluded where their treatment is not independently verified.</p></>:<p style={{fontSize:9,color:"var(--amber)",lineHeight:1.6,marginTop:8}}>PPC cannot safely rank the final amount after fees: {quote.quote.routeEconomics?.netOutputReason||"One or more providers lack comparable cost data."}</p>}
      {quote.quote.balanceCheck?.sufficient===false&&<p style={{fontSize:10,color:"var(--red)"}}>This wallet may not have enough tokens or USDC for this trade.</p>}
      {!quote.quote.balanceCheck&&<p style={{fontSize:10,color:"var(--amber)"}}>The service could not confirm your wallet balance, so PPC will not request a trade offer.</p>}
      {quote.quote.simulationIncomplete&&<p style={{fontSize:10,color:"var(--amber)"}}>The service did not finish checking the trade, so PPC will not request a trade offer.</p>}
      {Number(quote.quote.minOutputShortfallBps)>100&&<p style={{fontSize:10,color:"var(--amber)"}}>The minimum amount could change by more than the 1% limit. PPC will not request a trade offer.</p>}
      {(!quote.quote.tokenMetadata||quote.quote.tokenMetadata.buyTaxBps==null||quote.quote.tokenMetadata.sellTaxBps==null)&&<p style={{fontSize:10,color:"var(--amber)"}}>The token's transfer fees could not be checked. PPC will not assume they are zero, so trading stays turned off.</p>}
      {(quote.quote.tokenMetadata&&(quote.quote.tokenMetadata.buyTaxBps!=="0"||quote.quote.tokenMetadata.sellTaxBps!=="0"))&&quote.quote.tokenMetadata.buyTaxBps!=null&&quote.quote.tokenMetadata.sellTaxBps!=null&&<p style={{fontSize:10,color:"var(--amber)"}}>Token transfer fee information: buy {quote.quote.tokenMetadata.buyTaxBps} bps · sell {quote.quote.tokenMetadata.sellTaxBps} bps. PPC will not request a trade offer for this token.</p>}
      {!quoteRequest?.buyAmount&&quote.quote.providerId==="0x"&&quote.quote.approvalRequired&&<div style={{marginTop:14,padding:12,background:"var(--surface2)",border:"1px solid var(--line2)",borderRadius:8}}>
        <b style={{fontSize:10,color:"var(--amber)"}}>Token permission needed</b>
        <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6}}>PPC will ask your wallet to allow exactly {formatUnits(quote.quote.sellAmount,sellTokenDecimals)} {side==="buy"?"USDC":asset?.symbol}, to the verified 0x Base AllowanceHolder {shortAddress(quote.quote.approvalSpender)}. It will not ask for unlimited permission.</p>
        <button type="button" onClick={approveExactAmount} disabled={approvalBusy||!quote.quote.approvalSpender} style={{border:0,borderRadius:7,padding:"9px 13px",background:"var(--amber)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{approvalBusy?"Waiting for approval…":"Allow this exact amount in wallet"}</button>
      </div>}
      {!quoteRequest?.buyAmount&&quote.quote.providerId==="uniswap"&&(!config?.uniswapExecutionAvailable?<p style={{fontSize:10,color:"var(--amber)",marginTop:12}}>The Uniswap Classic execution adapter is implemented. Live preparation becomes available when issuer eligibility and approved counterparty screening are configured.</p>:<div style={{marginTop:14,padding:12,background:"var(--surface2)",border:"1px solid var(--line2)",borderRadius:8}}>
        <b style={{fontSize:10,color:"var(--amber)"}}>Uniswap trade preparation</b>
        <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6}}>PPC checks whether Uniswap has permission to use only the amount needed. It tests the permission request before asking your wallet to approve it. Approving token use is separate from approving the trade.</p>
        {!uniswapApproval&&<button type="button" onClick={requestUniswapApproval} disabled={uniswapBusy||approvalBusy||swapBusy} style={{border:0,borderRadius:7,padding:"9px 13px",background:"var(--brand)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{uniswapBusy?"Checking one-time token permission…":"Check token permission and prepare Uniswap trade offer"}</button>}
        {uniswapApproval?.cancel&&<div style={{marginTop:10}}>
          <p style={{fontSize:10,color:"var(--amber)"}}>This token's previous permission must be reset before a new exact permission can be given.</p>
          <button type="button" onClick={()=>submitUniswapApproval("cancel")} disabled={uniswapBusy||swapBusy} style={{border:0,borderRadius:7,padding:"9px 13px",background:"var(--amber)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{uniswapBusy?"Waiting…":"Reset token permission in wallet"}</button>
        </div>}
        {!uniswapApproval?.cancel&&uniswapApproval?.approval&&<div style={{marginTop:10}}>
          <p style={{fontSize:10,color:"var(--muted)"}}>Exact token permission needed: {formatUnits(uniswapApproval.amount,sellTokenDecimals)} {side==="buy"?"USDC":asset?.symbol}.</p>
          <button type="button" onClick={()=>submitUniswapApproval("approval")} disabled={uniswapBusy||swapBusy} style={{border:0,borderRadius:7,padding:"9px 13px",background:"var(--amber)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{uniswapBusy?"Waiting for approval…":"Allow this exact amount in wallet"}</button>
        </div>}
        {uniswapApproval&&!uniswapApproval.approvalRequired&&<div style={{marginTop:8}}>
          <p style={{fontSize:10,color:"var(--positive, #287449)"}}>Token permission checked for this exact amount.</p>
          <button type="button" onClick={requestUniswapApproval} disabled={uniswapBusy||swapBusy} style={{border:"1px solid var(--line2)",borderRadius:7,padding:"8px 11px",background:"var(--surface)",color:"var(--text)",fontSize:9,fontWeight:750}}>{uniswapQuote?"Refresh Uniswap trade offer":"Try Uniswap trade offer again"}</button>
        </div>}
      </div>)}
      {quote.quote.providerId!=="0x"&&quote.quote.providerId!=="uniswap"&&<p style={{fontSize:10,color:"var(--amber)",marginTop:12}}>This provider only gives a price estimate. PPC has not verified that it can complete a trade through this provider.</p>}
      {approvalHash&&<p style={{fontSize:10,color:"var(--positive, #287449)"}}>Token permission confirmed: <a href={"https://basescan.org/tx/"+approvalHash} target="_blank" rel="noreferrer" style={{color:"var(--brand)"}}>{shortAddress(approvalHash)} ↗</a></p>}
      {canGetFirmQuote&&<button type="button" onClick={requestFirmQuote} disabled={busy} style={{marginTop:14,border:0,borderRadius:8,padding:"11px 15px",background:"var(--brand)",color:"var(--brand-contrast, #fff)",fontSize:10,fontWeight:850}}>{busy?"Getting current trade offer…":"Get current trade offer →"}</button>}
      {uniswapQuote&&<div style={{marginTop:14,padding:13,borderRadius:8,border:"1px solid var(--line2)",background:"var(--surface2)"}}>
        <b style={{fontSize:11}}>Uniswap trade offer</b>
        <p style={{fontSize:11,color:"var(--text)",margin:"7px 0"}}>Estimated amount you receive: {formatUnits(uniswapQuote.buyAmount,outputDecimals)} {outputSymbol} · minimum: {formatUnits(uniswapQuote.minBuyAmount,outputDecimals)} {outputSymbol}</p>
        <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6}}>Amount you spend: {formatUnits(uniswapQuote.sellAmount,sellTokenDecimals)} {side==="buy"?"USDC":asset?.symbol} · Trade route: Uniswap · The amount you receive may be up to 1% lower than the estimate · {uniswapQuote.requiresPermitSignature?"Your wallet must approve a one-time Uniswap permission for this offer.":"Uniswap did not ask for an extra permission signature."}</p>
        <button type="button" onClick={prepareUniswapSwap} disabled={uniswapBusy||swapBusy} style={{border:0,borderRadius:7,padding:"10px 13px",background:"var(--brand)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{uniswapBusy?"Preparing trade…":uniswapQuote.requiresPermitSignature?"Approve Uniswap permission and prepare trade":"Prepare Uniswap trade"}</button>
      </div>}
      {uniswapTransaction&&<div style={{marginTop:14,padding:13,borderRadius:8,border:"1px solid var(--line2)",background:"var(--surface2)"}}>
        <b style={{fontSize:11}}>Uniswap trade ready for your approval</b>
        <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6}}>Target: {shortAddress(uniswapTransaction.transaction.to)} · PPC tested the trade details on Base before asking your wallet · PPC freshness cap ends {new Date(uniswapTransaction.expiresAt).toLocaleTimeString()}.</p>
        <p style={{fontSize:10,color:"var(--amber)",lineHeight:1.6}}>This trade has not been approved yet. No money moves unless you approve it in your wallet.</p>
        <button type="button" onClick={confirmUniswapSwap} disabled={swapBusy||uniswapBusy} style={{border:0,borderRadius:8,padding:"11px 15px",background:"var(--positive, #287449)",color:"var(--brand-contrast, #fff)",fontSize:10,fontWeight:850}}>{swapBusy?"Waiting for wallet / confirmation…":"Approve Uniswap trade in wallet"}</button>
      </div>}
      <p style={{fontSize:10,color:"var(--dim)",lineHeight:1.7,borderTop:"1px solid var(--line)",paddingTop:12,marginTop:12}}>Prices from trading services can change quickly. PPC does not claim to find the best possible price: some services do not provide enough fee information for a complete comparison.</p>
    </section>}

    {firmQuote&&<section style={{...shell,borderColor:"var(--line2)"}}>
      <div style={{fontSize:9,color:"var(--positive, #287449)",fontWeight:850,letterSpacing:".14em"}}>CURRENT TRADE OFFER · YOUR WALLET APPROVAL REQUIRED</div>
      <h2 style={{fontSize:18,margin:"6px 0"}}>{formatUnits(firmQuote.buyAmount,outputDecimals)} {outputSymbol}</h2>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7}}>You spend: {formatUnits(firmQuote.sellAmount,sellTokenDecimals)} {side==="buy"?"USDC":asset?.symbol} · Minimum amount you may receive: {formatUnits(firmQuote.minBuyAmount,outputDecimals)} {outputSymbol}</p>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7}}>Route: {firmQuote.route.sources.join(" · ")} · Estimated network fee: {firmQuote.totalNetworkFeeWei?formatUnits(firmQuote.totalNetworkFeeWei,18,8)+" ETH":"Not supplied"}</p>
      <p style={{fontSize:10,color:"var(--amber)"}}>PPC will keep this offer current until {new Date(firmQuote.expiresAt).toLocaleTimeString()}; this is not an expiry time promised by the provider. Ask for a new offer if the time limit is reached.</p>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7}}>Trade contract: {shortAddress(firmQuote.transaction.to)} · Address allowed to use your tokens: {shortAddress(firmQuote.allowanceTarget)} · Base network fee: {firmQuote.totalNetworkFeeWei?formatUnits(firmQuote.totalNetworkFeeWei,18,8)+" ETH":"—"}</p>
      <button type="button" onClick={confirmSwap} disabled={swapBusy} style={{border:0,borderRadius:8,padding:"12px 16px",background:"var(--positive, #287449)",color:"var(--brand-contrast, #fff)",fontSize:10,fontWeight:850}}>{swapBusy?"Waiting for wallet / confirmation…":"Approve trade in wallet"}</button>
      <p style={{fontSize:9,color:"var(--dim)",marginTop:10}}>Your wallet will ask you to approve this trade. PPC cannot approve or send it for you.</p>
    </section>}

    {portfolioSync&&<section role="status" style={{...shell,borderColor:portfolioSync.status==="complete"?"var(--line2)":"var(--line)"}}>
      <b style={{fontSize:11,color:portfolioSync.status==="complete"?"var(--positive, #287449)":"var(--muted)"}}>Update your portfolio after the trade</b>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7,marginBottom:0}}>{portfolioSync.message}</p>
    </section>}

    {swapHash&&<section style={{...shell,borderColor:"var(--line2)"}}>
      <b style={{fontSize:11,color:swapStatus==="confirmed"?"var(--positive, #287449)":"var(--amber)"}}>{swapStatus==="confirmed"?"Trade confirmed on Base":"Swap submitted; awaiting confirmation"}</b>
      <p style={{fontSize:10,marginBottom:0}}><a href={"https://basescan.org/tx/"+swapHash} target="_blank" rel="noreferrer" style={{color:"var(--brand)"}}>View transaction {shortAddress(swapHash)} ↗</a></p>
    </section>}

    <section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
        <div><b style={{fontSize:13}}>Recent wallet transactions</b><p style={{fontSize:10,color:"var(--dim)",margin:"5px 0 0"}}>Locally saved for this wallet · verified against Base receipts when available</p></div>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <span style={{fontSize:9,color:"var(--muted)"}}>{activity.length} records</span>
          {walletAddress&&activity.some(item=>item.status==="submitted")&&<button type="button" onClick={refreshActivity} disabled={activityRefreshing} style={{border:"1px solid var(--line2)",background:"var(--surface)",borderRadius:7,padding:"7px 10px",fontSize:9,color:"var(--brand)",fontWeight:800}}>{activityRefreshing?"Checking…":"Check transaction status"}</button>}
        </div>
      </div>
      {!walletAddress&&<p style={{fontSize:10,color:"var(--dim)",marginBottom:0}}>Connect the wallet to view its saved trade activity.</p>}
      {activityError&&<p role="status" style={{fontSize:10,color:"var(--amber)"}}>{activityError}</p>}
      {walletAddress&&activity.length===0&&<p style={{fontSize:10,color:"var(--dim)",marginBottom:0}}>No approval or swap transactions recorded for this wallet in this browser yet.</p>}
      {walletAddress&&activity.length>0&&<div style={{display:"grid",gap:9,marginTop:12}}>
        {activity.map(item=><div key={item.hash} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",borderTop:"1px solid var(--line)",paddingTop:10}}>
          <div style={{minWidth:0}}>
            <b style={{fontSize:10,color:"var(--text)"}}>{item.summary || (item.type==="approval"?"Token permission":"Stock-token trade")}</b>
            <div style={{fontSize:9,color:"var(--dim)",marginTop:4}}>{item.type==="approval"?"Approval":"Swap"} · {new Date(item.createdAt).toLocaleString()} · {shortAddress(item.hash)}</div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <span style={{fontSize:9,fontWeight:800,color:item.status==="confirmed"?"var(--positive, #287449)":item.status==="failed"?"var(--red)":"var(--amber)"}}>{item.status==="confirmed"?"Confirmed":item.status==="failed"?"Failed":"Submitted"}</span>
            <a href={"https://basescan.org/tx/"+item.hash} target="_blank" rel="noreferrer" style={{fontSize:9,color:"var(--brand)"}}>BaseScan ↗</a>
          </div>
        </div>)}
      </div>}
    </section>
  </div>;
}
