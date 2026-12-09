"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BrowserProvider, Interface } from "ethers";
import { sanitizeTradeActivity, upsertTradeActivity, updateTradeActivity } from "../../lib/trade-activity.js";
import { BASE_ALLOWANCE_HOLDER } from "../../lib/zeroex-price offer.js";
import { checkB20TransferPreflight, decodeB20TransferRevertWithContext } from "../../lib/b20-transfer-policy.js";
import AssetIdentity from "../components/AssetIdentity";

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
  const [amount, setAmount] = useState("");
  const [walletAddress, setWalletAddress] = useState("");
  const [config, setConfig] = useState(null);
  const [attested, setAttested] = useState(false);
  const [price offer, setQuote] = useState(null);
  const [price offerRequest, setQuoteRequest] = useState(null);
  const [firmQuote, setFirmQuote] = useState(null);
  const [uniswapToken permission, setUniswapToken permission] = useState(null);
  const [uniswapQuote, setUniswapQuote] = useState(null);
  const [uniswapTransaction, setUniswapTransaction] = useState(null);
  const [uniswapBusy, setUniswapBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [permissionBusy, setToken permissionBusy] = useState(false);
  const [swapBusy, setSwapBusy] = useState(false);
  const [permissionHash, setToken permissionHash] = useState("");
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

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/assets", { cache:"no-store" }).then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Verified asset registry is unavailable.");
        return Array.isArray(payload.tokens) ? payload.tokens : [];
      }),
      fetch("/api/trade-price offer", { cache:"no-store" }).then(async response => {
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
    import("../../appkit.js").then(({ appKit }) => {
      if (!active) return;
      try {
        unsubscribe = appKit.subscribeAccount(state => {
          setWalletAddress(state?.isConnected && state?.address ? state.address : "");
        });
      } catch {}
    }).catch(() => {});
    return () => { active = false; if (typeof unsubscribe === "function") unsubscribe(); };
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
    if (!price offerRequest) return;
    const price offerdWallet = String(price offerRequest.taker || "").toLowerCase();
    const activeWallet = String(walletAddress || "").toLowerCase();
    if (!activeWallet || price offerdWallet !== activeWallet) {
      setQuote(null);
      setQuoteRequest(null);
      setFirmQuote(null);
      setUniswapToken permission(null);
      setUniswapQuote(null);
      setUniswapTransaction(null);
    }
  }, [walletAddress, price offerRequest]);

  const asset = useMemo(() => tokens.find(item => item.address.toLowerCase() === assetAddress.toLowerCase()) || null, [tokens, assetAddress]);
  const tradingEnabled = config?.tradingEnabled === true;
  const paused = Boolean(asset?.pausedFeatures?.length);
  const canRequest = Boolean(config?.price offerAggregationConfigured && config?.eligibilityPolicyConfigured && walletAddress && asset && !paused && attested && amount.trim() && !busy && !permissionBusy && !swapBusy && !uniswapBusy);
  const outputDecimals = side === "buy" ? Number(asset?.decimals || 0) : 6;
  const outputSymbol = side === "buy" ? asset?.symbol : "USDC";
  const amountDecimals = side === "buy" ? 6 : Number(asset?.decimals || 0);
  const canGetFirmQuote = Boolean(tradingEnabled && price offer?.price offer?.providerId === "0x" && price offer.price offer.tradeSupported === true && attested && walletAddress && price offerRequest && String(price offerRequest.taker || "").toLowerCase() === walletAddress.toLowerCase() && price offer?.price offer && Number(price offer.price offer.minOutputShortfallBps) <= 100 && !price offer.price offer.permissionRequired && price offer.price offer.balanceCheck?.sufficient === true && !price offer.price offer.test runIncomplete && price offer.price offer.tokenMetadata && price offer.price offer.tokenMetadata.buyTaxBps === "0" && price offer.price offer.tokenMetadata.sellTaxBps === "0" && !busy && !permissionBusy && !swapBusy);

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
    setUniswapToken permission(null);
    setUniswapQuote(null);
    setUniswapTransaction(null);
    setToken permissionHash("");
    setSwapHash("");
    setSwapStatus("");
    setPortfolioSync(null);
  }

  async function postQuote(body) {
    const response = await fetch("/api/trade-price offer", {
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
      const sellAmount = parseUnits(amount, amountDecimals);
      const requestBody = {
        chainId:8453,
        sellToken:side === "buy" ? USDC : asset.address,
        buyToken:side === "buy" ? asset.address : USDC,
        sellAmount,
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
    if (!tradingEnabled || !attested || !price offer?.price offer?.permissionRequired || price offer.price offer.providerId !== "0x" || Number(price offer.price offer.chainId || price offerRequest?.chainId) !== 8453 || String(price offer.price offer.permissionSpender || "").toLowerCase() !== BASE_ALLOWANCE_HOLDER || String(price offer.price offer.sellToken || "").toLowerCase() !== String(price offerRequest?.sellToken || "").toLowerCase() || String(price offer.price offer.buyToken || "").toLowerCase() !== String(price offerRequest?.buyToken || "").toLowerCase() || String(price offer.price offer.sellAmount || "") !== String(price offerRequest?.sellAmount || "") || String(price offerRequest?.assetAddress || "").toLowerCase() !== String(assetAddress || "").toLowerCase() || !price offerRequest || String(price offerRequest.taker || "").toLowerCase() !== String(walletAddress || "").toLowerCase()) return;
    const transactionWallet = String(walletAddress || "").toLowerCase();
    setError("");
    setToken permissionBusy(true);
    try {
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect your wallet before approving the exact trade amount.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before approving.");
      const signer = await provider.getSigner();
      const signerAddress = (await signer.getAddress()).toLowerCase();
      if (signerAddress !== walletAddress.toLowerCase() || signerAddress !== String(price offerRequest.taker || "").toLowerCase()) throw new Error("The connected wallet changed. Reconnect and request a fresh route.");
      const transferPreflight = await checkB20TransferPreflight({
        provider,
        tokenAddress:assetAddress,
        account:signerAddress,
        accountRole:side === "buy" ? "receiver" : "sender"
      });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The issuer's live B20 transfer policy no longer authorizes this route.");
      const permissionInterface = new Interface(["function approve(address spender,uint256 amount) returns (bool)"]);
      const data = permissionInterface.encodeFunctionData("approve", [price offer.price offer.permissionSpender, BigInt(price offer.price offer.sellAmount)]);
      const permissionRequest = { to:price offer.price offer.sellToken, data, value:0n };
      const permissionSimulation = await provider.call({ from:signerAddress, ...permissionRequest });
      const permissionResult = permissionInterface.decodeFunctionResult("approve", permissionSimulation)[0];
      if (permissionResult !== true) throw new Error("The exact token permission test run did not return success.");
      const latestNetwork = await provider.getNetwork();
      const latestSigner = await (await provider.getSigner()).getAddress();
      if (latestNetwork.chainId !== 8453n || latestSigner.toLowerCase() !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) {
        throw new Error("The wallet or network changed during permission test run. Reconnect and request a fresh route.");
      }
      const transaction = await signer.sendTransaction(permissionRequest);
      setToken permissionHash(transaction.hash);
      recordActivity({
        hash:transaction.hash,
        type:"permission",
        status:"submitted",
        side,
        assetSymbol:side === "buy" ? "USDC" : (asset?.symbol || "TOKEN"),
        summary:"Exact token permission · " + formatUnits(price offer.price offer.sellAmount, amountDecimals) + " " + (side === "buy" ? "USDC" : (asset?.symbol || "TOKEN")),
        createdAt:new Date().toISOString(),
      }, transactionWallet);
      const receipt = await transaction.wait();
      if (!receipt || receipt.status !== 1) {
        updateActivity(transaction.hash, "failed", null, transactionWallet);
        throw new Error("The token permission transaction did not confirm successfully.");
      }
      updateActivity(transaction.hash, "confirmed", receipt.blockNumber, transactionWallet);
      const refreshed = await postQuote(price offerRequest);
      if (!refreshed.response.ok) throw new Error(refreshed.payload.error || "Token permission confirmed, but the route could not be refreshed.");
      setQuote(refreshed.payload);
      setFirmQuote(null);
    } catch (cause) {
      setError(cause.message || "The exact token permission was not completed.");
    } finally { setToken permissionBusy(false); }
  }

  async function requestFirmQuote() {
    if (!tradingEnabled || !attested || !canGetFirmQuote || !price offerRequest || String(price offerRequest.taker || "").toLowerCase() !== String(walletAddress || "").toLowerCase()) return;
    setError("");
    setBusy(true);
    setFirmQuote(null);
    try {
      const { response, payload } = await postQuote({ ...price offerRequest, providerId:price offer?.price offer?.providerId, mode:"firm" });
      if (response.status === 409 && payload.permissionRequired && payload.permissionSpender) {
        setQuote(current => current ? { ...current, price offer:{ ...current.price offer, permissionRequired:true, permissionSpender:payload.permissionSpender } } : current);
        throw new Error("The provider requires an exact token token permission before it can issue a current trade offer.");
      }
      if (!response.ok) throw new Error(payload.error || "Could not retrieve a current trade offer.");
      setFirmQuote(payload.firmQuote || null);
      if (!payload.firmQuote) throw new Error("The provider returned no current trade offer.");
    } catch (cause) {
      setError(cause.message || "Could not retrieve a current trade offer.");
    } finally { setBusy(false); }
  }

  async function requestUniswapToken permission() {
    if (!config?.uniswapExecutionAvailable || !attested || price offer?.price offer?.providerId !== "uniswap" || !price offerRequest || String(price offerRequest.taker || "").toLowerCase() !== String(walletAddress || "").toLowerCase()) return;
    setError("");
    setUniswapBusy(true);
    setUniswapToken permission(null);
    setUniswapQuote(null);
    setUniswapTransaction(null);
    try {
      const { response, payload } = await postQuote({ ...price offerRequest, mode:"uniswap-permission" });
      if (!response.ok) throw new Error(payload.error || "Could not check Uniswap token permission.");
      setUniswapToken permission(payload.permission);
      if (!payload.permission?.permissionRequired) {
        const fresh = await postQuote({ ...price offerRequest, mode:"uniswap-price offer" });
        if (!fresh.response.ok) throw new Error(fresh.payload.error || "Could not prepare a Uniswap Classic price offer.");
        setUniswapQuote(fresh.payload.uniswapQuote);
      }
    } catch (cause) {
      setError(cause.message || "Could not check Uniswap token permission.");
    } finally { setUniswapBusy(false); }
  }

  async function submitUniswapToken permission(kind) {
    if (!config?.uniswapExecutionAvailable || !uniswapToken permission || !price offerRequest ||
        String(uniswapToken permission.wallet || "").toLowerCase() !== String(walletAddress || "").toLowerCase() ||
        String(uniswapToken permission.token || "").toLowerCase() !== String(price offerRequest.sellToken || "").toLowerCase() ||
        String(uniswapToken permission.amount || "") !== String(price offerRequest.sellAmount || "") ||
        Number(uniswapToken permission.chainId) !== 8453) return;
    const tx = kind === "cancel" ? uniswapToken permission.cancel : uniswapToken permission.permission;
    if (!tx || String(tx.from || "").toLowerCase() !== String(walletAddress || "").toLowerCase() ||
        Number(tx.chainId) !== 8453 || String(tx.to || "").toLowerCase() !== String(price offerRequest.sellToken || "").toLowerCase() ||
        !/^0x(?:[a-fA-F0-9]{2})+$/.test(String(tx.data || "")) || String(tx.value || "0") !== "0") {
      setError("The Uniswap token permission transaction no longer matches this Base wallet and input token.");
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
      if (signerAddress !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) throw new Error("The connected wallet changed. Request a fresh Uniswap permission check.");
      const transferPreflight = await checkB20TransferPreflight({ provider, tokenAddress:assetAddress, account:signerAddress, accountRole:side === "buy" ? "receiver" : "sender" });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The issuer's live B20 transfer policy does not authorize this route.");
      const permissionInterface = new Interface(["function approve(address spender,uint256 amount) returns (bool)"]);
      const test run = await provider.call({ from:signerAddress, to:tx.to, data:tx.data, value:0n });
      if (permissionInterface.decodeFunctionResult("approve", test run)[0] !== true) throw new Error("The token permission test run did not return success.");
      const latestNetwork = await provider.getNetwork();
      const latestSigner = await (await provider.getSigner()).getAddress();
      if (latestNetwork.chainId !== 8453n || latestSigner.toLowerCase() !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) throw new Error("The wallet or network changed during token permission test run.");
      const permissionRequest = { to:tx.to, data:tx.data, value:0n };
      if (tx.gasLimit) {
        const gasLimit = BigInt(tx.gasLimit);
        if (gasLimit <= 0n || gasLimit > 10000000n) throw new Error("The token permission gas limit exceeds the supported safety bound.");
        permissionRequest.gasLimit = gasLimit;
      }
      if (tx.gasPrice) permissionRequest.gasPrice = BigInt(tx.gasPrice);
      else {
        if (tx.maxFeePerGas) permissionRequest.maxFeePerGas = BigInt(tx.maxFeePerGas);
        if (tx.maxPriorityFeePerGas) permissionRequest.maxPriorityFeePerGas = BigInt(tx.maxPriorityFeePerGas);
      }
      const transaction = await signer.sendTransaction(permissionRequest);
      setToken permissionHash(transaction.hash);
      recordActivity({ hash:transaction.hash, type:"permission", status:"submitted", side, assetSymbol:side === "buy" ? "USDC" : (asset?.symbol || "TOKEN"), summary:(kind === "cancel" ? "Reset Permit2 token permission · " : "Permit2 token permission · ") + formatUnits(price offerRequest.sellAmount, amountDecimals) + " " + (side === "buy" ? "USDC" : (asset?.symbol || "TOKEN")), createdAt:new Date().toISOString() }, transactionWallet);
      const receipt = await transaction.wait();
      if (!receipt || receipt.status !== 1) {
        updateActivity(transaction.hash, "failed", null, transactionWallet);
        throw new Error("The token permission transaction did not confirm successfully.");
      }
      updateActivity(transaction.hash, "confirmed", receipt.blockNumber, transactionWallet);
      await requestUniswapToken permission();
    } catch (cause) {
      setError(cause.message || "The token permission was not completed.");
    } finally { setUniswapBusy(false); }
  }

  async function prepareUniswapSwap() {
    if (!config?.uniswapExecutionAvailable || !uniswapQuote || !price offerRequest || !attested ||
        uniswapQuote.providerId !== "uniswap" || uniswapQuote.routing !== "CLASSIC" || uniswapQuote.chainId !== 8453 ||
        String(uniswapQuote.swapper || "").toLowerCase() !== String(walletAddress || "").toLowerCase() ||
        String(uniswapQuote.sellToken || "").toLowerCase() !== String(price offerRequest.sellToken || "").toLowerCase() ||
        String(uniswapQuote.buyToken || "").toLowerCase() !== String(price offerRequest.buyToken || "").toLowerCase() ||
        String(uniswapQuote.sellAmount || "") !== String(price offerRequest.sellAmount || "") ||
        String(price offerRequest.taker || "").toLowerCase() !== String(walletAddress || "").toLowerCase()) return;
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
        if (signerAddress !== String(walletAddress || "").toLowerCase()) throw new Error("The connected wallet changed. Request a fresh Uniswap price offer.");
        signature = await signer.signTypedData(uniswapQuote.permitData.domain, uniswapQuote.permitData.types, uniswapQuote.permitData.values);
        if (String(walletAddressRef.current || "").toLowerCase() !== signerAddress) throw new Error("The wallet changed after Permit2 signing. Request a fresh price offer.");
      }
      const { response, payload } = await postQuote({ ...price offerRequest, mode:"uniswap-swap", price offerState:uniswapQuote, signature });
      if (!response.ok) throw new Error(payload.error || "Uniswap could not prepare the Classic swap transaction.");
      setUniswapTransaction(payload.uniswapTransaction);
    } catch (cause) {
      setError(cause.message || "Could not prepare the Uniswap Classic swap transaction.");
    } finally { setUniswapBusy(false); }
  }

  async function confirmUniswapSwap() {
    if (!config?.uniswapExecutionAvailable || !uniswapTransaction?.transaction || !uniswapQuote || !price offerRequest || !attested ||
        uniswapQuote.chainId !== 8453 || String(uniswapQuote.swapper || "").toLowerCase() !== String(walletAddress || "").toLowerCase() ||
        String(uniswapQuote.sellToken || "").toLowerCase() !== String(price offerRequest.sellToken || "").toLowerCase() ||
        String(uniswapQuote.buyToken || "").toLowerCase() !== String(price offerRequest.buyToken || "").toLowerCase() ||
        String(uniswapQuote.sellAmount || "") !== String(price offerRequest.sellAmount || "")) return;
    const transactionWallet = String(walletAddress || "").toLowerCase();
    const tx = uniswapTransaction.transaction;
    if (uniswapTransaction.providerId !== "uniswap" || uniswapTransaction.chainId !== 8453 ||
        String(uniswapTransaction.swapper || "").toLowerCase() !== transactionWallet ||
        String(uniswapTransaction.sellToken || "").toLowerCase() !== String(price offerRequest.sellToken || "").toLowerCase() ||
        String(uniswapTransaction.buyToken || "").toLowerCase() !== String(price offerRequest.buyToken || "").toLowerCase() ||
        String(uniswapTransaction.sellAmount || "") !== String(price offerRequest.sellAmount || "") ||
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
      setError("The Uniswap transaction freshness window has expired. Request a new route.");
      return;
    }
    setError("");
    setSwapBusy(true);
    setSwapStatus("");
    try {
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect your wallet before confirming the Uniswap swap.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before confirming the Uniswap swap.");
      const signer = await provider.getSigner();
      const signerAddress = (await signer.getAddress()).toLowerCase();
      if (signerAddress !== transactionWallet) throw new Error("The connected wallet changed. Request a fresh Uniswap price offer.");
      const transferPreflight = await checkB20TransferPreflight({ provider, tokenAddress:assetAddress, account:signerAddress, accountRole:side === "buy" ? "receiver" : "sender" });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The issuer's live B20 transfer policy no longer authorizes this route.");
      const value = BigInt(tx.value || "0");
      const gasLimit = tx.gasLimit ? BigInt(tx.gasLimit) : await provider.estimateGas({ from:signerAddress, to:tx.to, data:tx.data, value });
      if (value !== 0n || gasLimit <= 0n || gasLimit > 10000000n) throw new Error("The Uniswap transaction contains unsafe native value or gas-limit parameters.");
      if (Date.now() >= expiryTime) throw new Error("The Uniswap transaction freshness window expired before test run.");
      await provider.call({ from:signerAddress, to:tx.to, data:tx.data, value });
      const latestNetwork = await provider.getNetwork();
      const latestSigner = await (await provider.getSigner()).getAddress();
      if (latestNetwork.chainId !== 8453n || latestSigner.toLowerCase() !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) throw new Error("The wallet or network changed during Uniswap transaction test run.");
      if (Date.now() >= expiryTime) throw new Error("The Uniswap transaction freshness window expired during test run.");
      const request = { to:tx.to, data:tx.data, value, gasLimit };
      if (tx.gasPrice) request.gasPrice = BigInt(tx.gasPrice);
      else {
        if (tx.maxFeePerGas) request.maxFeePerGas = BigInt(tx.maxFeePerGas);
        if (tx.maxPriorityFeePerGas) request.maxPriorityFeePerGas = BigInt(tx.maxPriorityFeePerGas);
      }
      const transaction = await signer.sendTransaction(request);
      setSwapHash(transaction.hash);
      recordActivity({ hash:transaction.hash, type:"swap", status:"submitted", side, assetSymbol:asset?.symbol || "TOKEN", summary:(side === "buy" ? "Buy " : "Sell ") + (asset?.symbol || "token") + " · " + formatUnits(uniswapTransaction.sellAmount, amountDecimals) + " " + (side === "buy" ? "USDC" : (asset?.symbol || "TOKEN")) + " · min " + formatUnits(uniswapTransaction.minBuyAmount, outputDecimals) + " " + outputSymbol + " · Uniswap Classic", createdAt:new Date().toISOString() }, transactionWallet);
      const receipt = await transaction.wait();
      if (!receipt || receipt.status !== 1) {
        updateActivity(transaction.hash, "failed", null, transactionWallet);
        throw new Error("The Uniswap swap transaction reverted. Check the transaction on BaseScan.");
      }
      updateActivity(transaction.hash, "confirmed", receipt.blockNumber, transactionWallet);
      setSwapStatus("confirmed");
      setUniswapTransaction(null);
      setUniswapQuote(null);
      setUniswapToken permission(null);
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
    if (!tradingEnabled || !attested || !firmQuote?.transaction || !price offerRequest) return;
    const transactionWallet = String(walletAddress || "").toLowerCase();
    const binding = firmQuote.tradeBinding || {};
    const requestMatchesFirmQuote =
      firmQuote.providerId === "0x" && firmQuote.tradeAdapterId === "0x-token permission-holder" && firmQuote.tradeSupported === true &&
      Number(binding.chainId) === 8453 && String(binding.taker || "").toLowerCase() === transactionWallet &&
      String(binding.sellToken || "").toLowerCase() === String(price offerRequest.sellToken || "").toLowerCase() &&
      String(binding.buyToken || "").toLowerCase() === String(price offerRequest.buyToken || "").toLowerCase() &&
      String(binding.sellAmount || "") === String(price offerRequest.sellAmount || "") &&
      firmQuote.chainId === 8453 &&
      String(firmQuote.sellToken || "").toLowerCase() === String(price offerRequest.sellToken || "").toLowerCase() &&
      String(firmQuote.buyToken || "").toLowerCase() === String(price offerRequest.buyToken || "").toLowerCase() &&
      String(firmQuote.sellAmount || "") === String(price offerRequest.sellAmount || "");
    if (!requestMatchesFirmQuote || String(price offerRequest.taker || "").toLowerCase() !== walletAddress.toLowerCase() || String(firmQuote.token permissionTarget || "").toLowerCase() !== BASE_ALLOWANCE_HOLDER || String(firmQuote.transaction?.to || "").toLowerCase() !== BASE_ALLOWANCE_HOLDER || !/^0x(?:[a-fA-F0-9]{2})+$/.test(String(firmQuote.transaction?.data || "")) || String(firmQuote.transaction?.value ?? "0") !== "0") {
      setFirmQuote(null);
      setError("The wallet or trade details changed after this price offer was prepared. Request a fresh route.");
      return;
    }
    setError("");
    setSwapBusy(true);
    setSwapStatus("");
    try {
      const expiryTime = Date.parse(firmQuote.expiresAt || "");
      if (!Number.isFinite(expiryTime) || Date.now() >= expiryTime) {
        setFirmQuote(null);
        throw new Error("The current trade offer has expired. Request a fresh indicative route.");
      }
      const { appKit } = await import("../../appkit.js");
      const walletProvider = appKit.getWalletProvider();
      if (!walletProvider) throw new Error("Reconnect your wallet before confirming the swap.");
      const provider = new BrowserProvider(walletProvider);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Switch your wallet to Base before confirming the swap.");
      const signer = await provider.getSigner();
      const signerAddress = (await signer.getAddress()).toLowerCase();
      if (signerAddress !== walletAddress.toLowerCase()) throw new Error("The connected wallet changed. Request a fresh price offer.");
      const transferPreflight = await checkB20TransferPreflight({
        provider,
        tokenAddress:assetAddress,
        account:signerAddress,
        accountRole:side === "buy" ? "receiver" : "sender"
      });
      if (!transferPreflight.allowed) throw new Error(transferPreflight.reason || "The issuer's live B20 transfer policy no longer authorizes this route.");
      const txData = firmQuote.transaction;
      const txValue = BigInt(txData.value || "0");
      const txGas = BigInt(txData.gas);
      const txGasPrice = BigInt(txData.gasPrice);
      if (txGas <= 0n || txGas > 10000000n || txGasPrice <= 0n || txValue !== 0n) {
        throw new Error("The current trade offer contains unsafe transaction fee or value parameters.");
      }
      if (Date.now() >= expiryTime) {
        setFirmQuote(null);
        throw new Error("The current trade offer expired before test run. Request a fresh route.");
      }
      // Simulate the exact provider transaction from the connected wallet against current Base state.
      await provider.call({ from: signerAddress, to: txData.to, data: txData.data, value: txValue });
      const latestNetwork = await provider.getNetwork();
      const latestSigner = await (await provider.getSigner()).getAddress();
      if (latestNetwork.chainId !== 8453n || latestSigner.toLowerCase() !== transactionWallet || String(walletAddressRef.current || "").toLowerCase() !== transactionWallet) {
        setFirmQuote(null);
        throw new Error("The wallet or network changed during transaction test run. Request a fresh price offer.");
      }
      if (Date.now() >= expiryTime) {
        setFirmQuote(null);
        throw new Error("The current trade offer expired during test run. Request a fresh route.");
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
        summary:(side === "buy" ? "Buy " : "Sell ") + (asset?.symbol || "token") + " · " + formatUnits(firmQuote.sellAmount, amountDecimals) + " " + (side === "buy" ? "USDC" : (asset?.symbol || "TOKEN")) + " · min " + formatUnits(firmQuote.minBuyAmount, outputDecimals) + " " + outputSymbol,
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

  return <div style={{maxWidth:980,margin:"0 auto",display:"grid",gap:18,color:"var(--text)"}}>
    <section style={{display:"flex",justifyContent:"space-between",gap:18,alignItems:"end",flexWrap:"wrap"}}>
      <div>
        <div style={{fontSize:9,letterSpacing:".16em",fontWeight:850,color:"var(--brand)"}}>BASE MAINNET · NON-CUSTODIAL DEX AGGREGATION</div>
        <h1 style={{fontSize:34,letterSpacing:"-.04em",margin:"8px 0"}}>Trade tokenized equities</h1>
        <p style={{fontSize:12,lineHeight:1.7,color:"var(--muted)",maxWidth:650,margin:0}}>Compare an aggregated route for a supported Base stock token. PPC never holds your funds; your wallet remains in control of every permission and transaction.</p>
      </div>
      <div style={{fontSize:10,color:walletAddress?"var(--brand)":"var(--amber)",background:walletAddress?"color-mix(in srgb,var(--brand) 10%,var(--surface))":"var(--surface2)",border:"1px solid "+(walletAddress?"var(--line2)":"var(--line2)"),padding:"8px 11px",borderRadius:20}}>{walletAddress?walletAddress.slice(0,6)+"…"+walletAddress.slice(-4):"Wallet not connected"}</div>
    </section>

    <section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap",marginBottom:16}}>
        <div><b style={{fontSize:13}}>Route builder</b><p style={{fontSize:10,color:"var(--dim)",margin:"5px 0 0"}}>Indicative price → exact token permission → current trade offer → wallet confirmation</p></div>
        <div style={{display:"flex",gap:5,background:"var(--surface2)",padding:4,borderRadius:9}}>
          {["buy","sell"].map(value=><button key={value} type="button" onClick={()=>{setSide(value);clearQuotes();setError("");}} disabled={permissionBusy||swapBusy||uniswapBusy} style={{border:0,borderRadius:7,padding:"9px 18px",background:side===value?"var(--brand)":"transparent",color:side===value?"var(--brand-contrast, #fff)":"var(--muted)",fontSize:10,fontWeight:800,textTransform:"uppercase",cursor:"pointer"}}>{value}</button>)}
        </div>
      </div>
      <form onSubmit={requestRoute} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}>
        {asset&&<div style={{gridColumn:"1 / -1",padding:"2px 0 4px"}}><AssetIdentity name={asset.name} symbol={asset.symbol} logoUrl={asset.icon||asset.iconUrl} size={38}/></div>}
        <label style={label}>TOKENIZED STOCK
          <select value={assetAddress} onChange={event=>{setAssetAddress(event.target.value);clearQuotes();}} style={input} disabled={loading||permissionBusy||swapBusy||uniswapBusy}>
            {tokens.map(token=><option key={token.address} value={token.address}>{token.name} ({token.symbol})</option>)}
          </select>
        </label>
        <label style={label}>{side==="buy"?"SPEND AMOUNT (USDC)":"SELL AMOUNT ("+(asset?.symbol||"TOKEN")+")"}
          <input value={amount} onChange={event=>{setAmount(event.target.value);clearQuotes();}} inputMode="decimal" placeholder={side==="buy"?"200.00":"1.0"} style={input} disabled={permissionBusy||swapBusy}/>
        </label>
        <label style={label}>PAYMENT / SETTLEMENT
          <input value="Native USDC on Base" readOnly style={{...input,background:"var(--surface2)",color:"var(--muted)"}}/>
        </label>
        <div style={{display:"flex",alignItems:"end"}}>
          <button type="submit" disabled={!canRequest} style={{width:"100%",minHeight:42,border:0,borderRadius:8,background:canRequest?"var(--brand)":"var(--dim)",color:"var(--brand-contrast, #fff)",fontSize:10,fontWeight:850,cursor:canRequest?"pointer":"not-allowed"}}>{busy?"Finding route…":"Request indicative route →"}</button>
        </div>
        <label style={{gridColumn:"1 / -1",display:"flex",gap:9,alignItems:"flex-start",fontSize:10,lineHeight:1.65,color:"var(--muted)"}}>
          <input type="checkbox" checked={attested} onChange={event=>{setAttested(event.target.checked);clearQuotes();setError("");}} disabled={permissionBusy||swapBusy||uniswapBusy} style={{marginTop:2}}/>
          <span>For the current Coinbase tokenized-stock offering, I confirm that I am not a U.S. person and am accessing this asset from a jurisdiction where the issuer permits me to trade. This self-attestation does not replace issuer eligibility checks.</span>
        </label>
      </form>
      {loading&&<p style={{fontSize:10,color:"var(--dim)",margin:"14px 0 0"}}>Loading verified token registry and routing configuration…</p>}
      {!loading&&config&&<div style={{marginTop:16,padding:13,borderRadius:8,background:tradingEnabled?"color-mix(in srgb,var(--positive, #287449) 10%,var(--surface))":"var(--surface2)",border:"1px solid "+(tradingEnabled?"var(--line2)":"var(--line2)")}}>
        <b style={{fontSize:10,color:tradingEnabled||config?.uniswapExecutionAvailable?"var(--positive, #287449)":"var(--amber)"}}>{tradingEnabled?"0x routing, eligibility and screening configuration detected":config?.uniswapExecutionAvailable?"Uniswap Classic trade gate configured":"Trading is not enabled — compliance checks incomplete"}</b>
        <ul style={{fontSize:10,lineHeight:1.8,color:"var(--muted)",paddingLeft:18,margin:"7px 0 0"}}>
          <li>0x broad aggregation adapter: {config.routingConfigured?"configured":"not configured"}</li>
          <li>Uniswap independent comparison adapter: {config.uniswapConfigured?"configured":"not configured"}</li>
          <li>Quote aggregation: {config.price offerAggregationConfigured?"available":"no provider keys configured"}</li>
          <li>Wallet trade adapter: {config.executableProviders?.join(", ")||"none configured"}</li>
          <li>Uniswap Classic trade gate: {config.uniswapExecutionAvailable?"configured":"fail-closed until eligibility policy, screening and API credentials are available"}</li>
          <li>Platform and asset-specific eligibility policy: {config.eligibilityPolicyConfigured?"configured":"not configured — fail-closed"}</li>
          <li>Person, beneficial-owner, sanctions and source/destination wallet screening: {config.trading providerScreening?.configured?"configured":config.trading providerScreening?.reason||"not configured — current trade offers and trade fail-closed"}</li>
          <li>Execution: user wallet confirmation required; PPC never takes custody.</li>
        </ul>
      </div>}
      {paused&&<p role="alert" style={{fontSize:10,color:"var(--red)",marginTop:12}}>Issuer pause flags are present for this token. Route requests are disabled.</p>}
      {error&&<p role="alert" style={{fontSize:10,color:"var(--red)",background:"var(--surface2)",border:"1px solid var(--line2)",padding:10,borderRadius:7,marginTop:12}}>{error}</p>}
    </section>

    {price offer?.providerQuotes?.length>0&&<section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        <div><div style={{fontSize:9,color:"var(--brand)",fontWeight:850,letterSpacing:".14em"}}>PPC LIQUIDITY AGGREGATION</div><h2 style={{fontSize:16,margin:"5px 0"}}>Provider route comparison</h2></div>
        <span style={{fontSize:9,padding:"6px 9px",borderRadius:20,background:price offer.sourceCoverage?.complete?"color-mix(in srgb,var(--positive, #287449) 10%,var(--surface))":"var(--surface2)",color:price offer.sourceCoverage?.complete?"var(--positive, #287449)":"var(--amber)"}}>{price offer.sourceCoverage?.successfulProviderCount||price offer.providerQuotes.length} / {price offer.sourceCoverage?.configuredProviderCount||price offer.providerQuotes.length} providers price offerd</span>
      </div>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.65,margin:"8px 0 12px"}}>Select a route source to inspect its indicative output. A higher price offerd token output is not automatically the best net trade after gas, fees and provider-specific restrictions. The current provider APIs do not expose a comparable price-impact field, so PPC does not infer one from issuer NAV or gross price offer output.</p>
      {price offer.valuationDisclosure&&<p style={{fontSize:9,color:"var(--muted)",lineHeight:1.55,margin:"0 0 10px"}}>{price offer.valuationDisclosure}</p>}
      <div style={{display:"grid",gap:8}}>
        {price offer.providerQuotes.map(route=><button key={route.providerId} type="button" onClick={()=>{setQuote(current=>current?{...current,price offer:route}:current);setFirmQuote(null);setUniswapToken permission(null);setUniswapQuote(null);setUniswapTransaction(null);}} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,textAlign:"left",padding:12,borderRadius:9,border:price offer.price offer?.providerId===route.providerId?"1px solid var(--brand)":"1px solid var(--line)",background:price offer.price offer?.providerId===route.providerId?"color-mix(in srgb,var(--brand) 8%,var(--surface))":"var(--surface)",color:"var(--text)",cursor:"pointer"}}>
          <span><b style={{display:"block",fontSize:11}}>{route.provider}</b><small style={{display:"block",fontSize:9,color:"var(--muted)",marginTop:4}}>{route.routing||route.route?.sources?.join(" · ")||"Provider route"} · {route.tradeSupported?"0x trade adapter":route.providerId==="uniswap"?(config?.uniswapExecutionAvailable?"Classic trade adapter · compliance-gated":"Classic trade adapter · compliance gate closed"):"Indicative comparison only"}</small><small style={{display:"block",fontSize:9,color:"var(--muted)",marginTop:3}}>{route.routeEconomics?.networkFee?"Network fee "+formatUnits(route.routeEconomics.networkFee.amount,18,8)+" ETH":route.routeEconomics?.estimatedGasUsd?"Estimated gas $"+route.routeEconomics.estimatedGasUsd:"Network cost unavailable"} · {route.routeEconomics?.providerFees?.length?route.routeEconomics.providerFees.length+" provider fee component(s)": "No provider fee breakdown"} · {route.fetchedAt?"Quoted "+new Date(route.fetchedAt).toLocaleTimeString():"Quote time unavailable"}</small></span>
          <span style={{textAlign:"right"}}><b style={{display:"block",fontSize:12}}>{formatUnits(route.routeEconomics?.netOutputComparable?route.routeEconomics.netOutputAmount:route.buyAmount,outputDecimals)} {outputSymbol}</b><small style={{display:"block",fontSize:9,color:"var(--muted)",marginTop:4}}>{route.routeEconomics?.netOutputComparable?"Est. net after gas":"Gross price offer"} · Min {formatUnits(route.minBuyAmount,outputDecimals)}</small></span>
        </button>)}
      </div>
      {price offer.sourceCoverage?.providers?.some(provider=>provider.status==="unavailable")&&<p style={{fontSize:9,color:"var(--amber)",marginTop:10}}>Some configured providers did not return a valid price offer: {price offer.sourceCoverage.providers.filter(provider=>provider.status==="unavailable").map(provider=>provider.name+": "+provider.reason).join(" · ")}</p>}
      <p style={{fontSize:9,color:"var(--dim)",lineHeight:1.6,marginTop:10}}>{price offer.sourceCoverage?.comparisonBasis||"Provider costs are displayed in their source denominations. PPC does not calculate net output across providers until a verified output-token price and consistent fee valuation are available."}</p>
    </section>}

    {price offer&&<section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        <div><div style={{fontSize:9,color:"var(--brand)",fontWeight:850,letterSpacing:".14em"}}>SELECTED PROVIDER ROUTE · INDICATIVE</div><h2 style={{fontSize:17,margin:"5px 0"}}>{formatUnits(price offer.price offer.buyAmount,outputDecimals)} {outputSymbol}</h2></div>
        <span style={{fontSize:9,padding:"6px 9px",borderRadius:20,background:"var(--surface2)",color:"var(--amber)",border:"1px solid var(--line2)"}}>Not executable</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10,marginTop:14}}>
        <div style={{background:"var(--surface2)",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"var(--dim)"}}>Minimum received</small><b style={{display:"block",marginTop:5,fontSize:12}}>{formatUnits(price offer.price offer.minBuyAmount,outputDecimals)} {outputSymbol}</b></div>
        <div style={{background:"var(--surface2)",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"var(--dim)"}}>Route sources</small><b style={{display:"block",marginTop:5,fontSize:12}}>{price offer.price offer.route.sources.length}</b></div>
        <div style={{background:"var(--surface2)",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"var(--dim)"}}>Gas estimate</small><b style={{display:"block",marginTop:5,fontSize:12}}>{price offer.price offer.gasEstimate||"—"}</b></div>
        <div style={{background:"var(--surface2)",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"var(--dim)"}}>Network fee</small><b style={{display:"block",marginTop:5,fontSize:12}}>{price offer.price offer.totalNetworkFeeWei?formatUnits(price offer.price offer.totalNetworkFeeWei,18,8)+" ETH":"—"}</b></div>
      </div>
      <div style={{marginTop:13,fontSize:10,color:"var(--muted)",lineHeight:1.7}}>Provider: {price offer.price offer.provider} · Sources: {price offer.price offer.route.sources.join(" · ")||"Not provided"} · Minimum-output buffer: {price offer.price offer.minOutputShortfallBps} bps</div>{price offer.price offer.routeEconomics?.providerFees?.length>0&&<div style={{marginTop:8,fontSize:9,color:"var(--muted)"}}>Provider fee components (raw base units; token decimals not verified): {price offer.price offer.routeEconomics.providerFees.map((fee,index)=><span key={index}>{index?" · ":""}{fee.type}: {fee.amount} units of {shortAddress(fee.token)}</span>)}</div>}{price offer.price offer.routeEconomics?.netOutputComparable?<><p style={{fontSize:9,color:"var(--positive, #287449)",lineHeight:1.6,marginTop:8}}>Estimated net output after network gas: {formatUnits(price offer.price offer.routeEconomics.netOutputAmount,outputDecimals)} {outputSymbol} · Gas cost ${price offer.price offer.routeEconomics.networkFeeUsd} USD · Reference: {price offer.price offer.routeEconomics.priceReference}. Provider fees are excluded where their treatment is not independently verified.</p></>:<p style={{fontSize:9,color:"var(--amber)",lineHeight:1.6,marginTop:8}}>Net-output ranking unavailable: {price offer.price offer.routeEconomics?.netOutputReason||"One or more providers lack comparable cost data."}</p>}
      {price offer.price offer.balanceCheck?.sufficient===false&&<p style={{fontSize:10,color:"var(--red)"}}>The connected wallet's token balance appears insufficient for this amount.</p>}
      {!price offer.price offer.balanceCheck&&<p style={{fontSize:10,color:"var(--amber)"}}>The provider did not return a verifiable balance check; current trade offer is disabled.</p>}
      {price offer.price offer.test runIncomplete&&<p style={{fontSize:10,color:"var(--amber)"}}>Provider test run is incomplete. Current trade offer is disabled.</p>}
      {Number(price offer.price offer.minOutputShortfallBps)>100&&<p style={{fontSize:10,color:"var(--amber)"}}>The minimum output implies more than the 1% price movement limit. Current trade offer is disabled.</p>}
      {(!price offer.price offer.tokenMetadata||price offer.price offer.tokenMetadata.buyTaxBps==null||price offer.price offer.tokenMetadata.sellTaxBps==null)&&<p style={{fontSize:10,color:"var(--amber)"}}>Token transfer-tax metadata is incomplete. Unknown transfer taxes are not treated as zero; current trade offer and trade remain disabled.</p>}
      {(price offer.price offer.tokenMetadata&&(price offer.price offer.tokenMetadata.buyTaxBps!=="0"||price offer.price offer.tokenMetadata.sellTaxBps!=="0"))&&price offer.price offer.tokenMetadata.buyTaxBps!=null&&price offer.price offer.tokenMetadata.sellTaxBps!=null&&<p style={{fontSize:10,color:"var(--amber)"}}>Token transfer tax metadata: buy {price offer.price offer.tokenMetadata.buyTaxBps} bps · sell {price offer.price offer.tokenMetadata.sellTaxBps} bps. Current trade offer is disabled in this initial flow.</p>}
      {price offer.price offer.providerId==="0x"&&price offer.price offer.permissionRequired&&<div style={{marginTop:14,padding:12,background:"var(--surface2)",border:"1px solid var(--line2)",borderRadius:8}}>
        <b style={{fontSize:10,color:"var(--amber)"}}>Token token permission required</b>
        <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6}}>PPC will request an token permission for exactly {formatUnits(price offer.price offer.sellAmount,amountDecimals)} {side==="buy"?"USDC":asset?.symbol}, to the verified 0x Base AllowanceHolder {shortAddress(price offer.price offer.permissionSpender)}. It will not request an unlimited permission.</p>
        <button type="button" onClick={approveExactAmount} disabled={permissionBusy||!price offer.price offer.permissionSpender} style={{border:0,borderRadius:7,padding:"9px 13px",background:"var(--amber)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{permissionBusy?"Waiting for permission…":"Approve exact amount in wallet"}</button>
      </div>}
      {price offer.price offer.providerId==="uniswap"&&(!config?.uniswapExecutionAvailable?<p style={{fontSize:10,color:"var(--amber)",marginTop:12}}>Uniswap Classic trade code is implemented, but eligibility policy and trading-provider checks are not configured. Token permission, Permit2 signing and swap trade remain fail-closed.</p>:<div style={{marginTop:14,padding:12,background:"var(--surface2)",border:"1px solid var(--line2)",borderRadius:8}}>
        <b style={{fontSize:10,color:"var(--amber)"}}>Uniswap Classic permission and trade</b>
        <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6}}>PPC checks the exact input-token token permission for Uniswap Permit2 on Base. Any permission transaction is tested before your wallet is asked to approve it. The swap remains a separate user-confirmed transaction.</p>
        {!uniswapToken permission&&<button type="button" onClick={requestUniswapToken permission} disabled={uniswapBusy||permissionBusy||swapBusy} style={{border:0,borderRadius:7,padding:"9px 13px",background:"var(--brand)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{uniswapBusy?"Checking token permission…":"Check token permission and prepare Classic price offer"}</button>}
        {uniswapToken permission?.cancel&&<div style={{marginTop:10}}>
          <p style={{fontSize:10,color:"var(--amber)"}}>The token requires its existing Permit2 token permission to be reset before a new exact token permission can be granted.</p>
          <button type="button" onClick={()=>submitUniswapToken permission("cancel")} disabled={uniswapBusy||swapBusy} style={{border:0,borderRadius:7,padding:"9px 13px",background:"var(--amber)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{uniswapBusy?"Waiting…":"Reset Permit2 token permission in wallet"}</button>
        </div>}
        {!uniswapToken permission?.cancel&&uniswapToken permission?.permission&&<div style={{marginTop:10}}>
          <p style={{fontSize:10,color:"var(--muted)"}}>Exact token permission required: {formatUnits(uniswapToken permission.amount,amountDecimals)} {side==="buy"?"USDC":asset?.symbol}.</p>
          <button type="button" onClick={()=>submitUniswapToken permission("permission")} disabled={uniswapBusy||swapBusy} style={{border:0,borderRadius:7,padding:"9px 13px",background:"var(--amber)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{uniswapBusy?"Waiting for permission…":"Approve exact Permit2 amount in wallet"}</button>
        </div>}
        {uniswapToken permission&&!uniswapToken permission.permissionRequired&&<div style={{marginTop:8}}>
          <p style={{fontSize:10,color:"var(--positive, #287449)"}}>Permit2 token permission verified for this exact input amount.</p>
          <button type="button" onClick={requestUniswapToken permission} disabled={uniswapBusy||swapBusy} style={{border:"1px solid var(--line2)",borderRadius:7,padding:"8px 11px",background:"var(--surface)",color:"var(--text)",fontSize:9,fontWeight:750}}>{uniswapQuote?"Refresh Classic trade price offer":"Retry Classic trade price offer"}</button>
        </div>}
      </div>)}
      {price offer.price offer.providerId!=="0x"&&price offer.price offer.providerId!=="uniswap"&&<p style={{fontSize:10,color:"var(--amber)",marginTop:12}}>This provider currently contributes an indicative comparison price offer only and has no verified trade lifecycle.</p>}
      {permissionHash&&<p style={{fontSize:10,color:"var(--positive, #287449)"}}>Token permission confirmed: <a href={"https://basescan.org/tx/"+permissionHash} target="_blank" rel="noreferrer" style={{color:"var(--brand)"}}>{shortAddress(permissionHash)} ↗</a></p>}
      {canGetFirmQuote&&<button type="button" onClick={requestFirmQuote} disabled={busy} style={{marginTop:14,border:0,borderRadius:8,padding:"11px 15px",background:"var(--brand)",color:"var(--brand-contrast, #fff)",fontSize:10,fontWeight:850}}>{busy?"Requesting current trade offer…":"Get current trade offer →"}</button>}
      {uniswapQuote&&<div style={{marginTop:14,padding:13,borderRadius:8,border:"1px solid var(--line2)",background:"var(--surface2)"}}>
        <b style={{fontSize:11}}>Uniswap Classic trade price offer</b>
        <p style={{fontSize:11,color:"var(--text)",margin:"7px 0"}}>Estimated amount you receive: {formatUnits(uniswapQuote.buyAmount,outputDecimals)} {outputSymbol} · minimum amount: {formatUnits(uniswapQuote.minBuyAmount,outputDecimals)} {outputSymbol}</p>
        <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6}}>Amount you spend: {formatUnits(uniswapQuote.sellAmount,amountDecimals)} {side==="buy"?"USDC":asset?.symbol} · Trade option: Classic V2/V3/V4 · Maximum price movement: 1% · {uniswapQuote.requiresPermitSignature?"A price offer-specific Permit2 EIP-712 signature is required.":"No Permit2 signature was requested by Uniswap."}</p>
        <button type="button" onClick={prepareUniswapSwap} disabled={uniswapBusy||swapBusy} style={{border:0,borderRadius:7,padding:"10px 13px",background:"var(--brand)",color:"var(--brand-contrast, #fff)",fontSize:9,fontWeight:850}}>{uniswapBusy?"Preparing transaction…":uniswapQuote.requiresPermitSignature?"Sign Permit2 and prepare swap":"Prepare Classic swap transaction"}</button>
      </div>}
      {uniswapTransaction&&<div style={{marginTop:14,padding:13,borderRadius:8,border:"1px solid var(--line2)",background:"var(--surface2)"}}>
        <b style={{fontSize:11}}>Uniswap Classic transaction ready</b>
        <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.6}}>Target: {shortAddress(uniswapTransaction.transaction.to)} · Trade details tested on Base before your wallet is asked to approve · PPC freshness cap ends {new Date(uniswapTransaction.expiresAt).toLocaleTimeString()}.</p>
        <p style={{fontSize:10,color:"var(--amber)",lineHeight:1.6}}>This trade has not been approved yet. No funds move unless you approve it in your wallet.</p>
        <button type="button" onClick={confirmUniswapSwap} disabled={swapBusy||uniswapBusy} style={{border:0,borderRadius:8,padding:"11px 15px",background:"var(--positive, #287449)",color:"var(--brand-contrast, #fff)",fontSize:10,fontWeight:850}}>{swapBusy?"Waiting for wallet / confirmation…":"Approve Uniswap trade in wallet"}</button>
      </div>}
      <p style={{fontSize:10,color:"var(--dim)",lineHeight:1.7,borderTop:"1px solid var(--line)",paddingTop:12,marginTop:12}}>Provider price estimate is time-sensitive. PPC does not claim best trade: route comparison currently ranks price offerd output before full cross-provider gas and fee normalization.</p>
    </section>}

    {firmQuote&&<section style={{...shell,borderColor:"var(--line2)"}}>
      <div style={{fontSize:9,color:"var(--positive, #287449)",fontWeight:850,letterSpacing:".14em"}}>CURRENT TRADE OFFER · USER SIGNATURE REQUIRED</div>
      <h2 style={{fontSize:18,margin:"6px 0"}}>{formatUnits(firmQuote.buyAmount,outputDecimals)} {outputSymbol}</h2>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7}}>You pay: {formatUnits(firmQuote.sellAmount,amountDecimals)} {side==="buy"?"USDC":asset?.symbol} · Minimum received: {formatUnits(firmQuote.minBuyAmount,outputDecimals)} {outputSymbol}</p>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7}}>Trade option: {firmQuote.route.sources.join(" · ")} · Estimated Base network fee: {firmQuote.totalNetworkFeeWei?formatUnits(firmQuote.totalNetworkFeeWei,18,8)+" ETH":"Not supplied"}</p>
      <p style={{fontSize:10,color:"var(--amber)"}}>PPC local offer time limit ends at {new Date(firmQuote.expiresAt).toLocaleTimeString()}; this is not a provider-guaranteed expiry timestamp. Request a fresh price offer if the cap is reached.</p>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7}}>Transaction target: {shortAddress(firmQuote.transaction.to)} · Allowance target: {shortAddress(firmQuote.token permissionTarget)} · Base network fee: {firmQuote.totalNetworkFeeWei?formatUnits(firmQuote.totalNetworkFeeWei,18,8)+" ETH":"—"}</p>
      <button type="button" onClick={confirmSwap} disabled={swapBusy} style={{border:0,borderRadius:8,padding:"12px 16px",background:"var(--positive, #287449)",color:"var(--brand-contrast, #fff)",fontSize:10,fontWeight:850}}>{swapBusy?"Waiting for wallet / confirmation…":"Approve trade in wallet"}</button>
      <p style={{fontSize:9,color:"var(--dim)",marginTop:10}}>Your wallet will ask you to approve this action. PPC cannot approve or send it for you.</p>
    </section>}

    {portfolioSync&&<section role="status" style={{...shell,borderColor:portfolioSync.status==="complete"?"var(--line2)":"var(--line)"}}>
      <b style={{fontSize:11,color:portfolioSync.status==="complete"?"var(--positive, #287449)":"var(--muted)"}}>Post-trade portfolio reconciliation</b>
      <p style={{fontSize:10,color:"var(--muted)",lineHeight:1.7,marginBottom:0}}>{portfolioSync.message}</p>
    </section>}

    {swapHash&&<section style={{...shell,borderColor:"var(--line2)"}}>
      <b style={{fontSize:11,color:swapStatus==="confirmed"?"var(--positive, #287449)":"var(--amber)"}}>{swapStatus==="confirmed"?"Swap confirmed on Base":"Swap submitted; awaiting confirmation"}</b>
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
      {walletAddress&&activity.length===0&&<p style={{fontSize:10,color:"var(--dim)",marginBottom:0}}>No permission or swap transactions recorded for this wallet in this browser yet.</p>}
      {walletAddress&&activity.length>0&&<div style={{display:"grid",gap:9,marginTop:12}}>
        {activity.map(item=><div key={item.hash} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",borderTop:"1px solid var(--line)",paddingTop:10}}>
          <div style={{minWidth:0}}>
            <b style={{fontSize:10,color:"var(--text)"}}>{item.summary || (item.type==="permission"?"Token token permission":"Stock swap")}</b>
            <div style={{fontSize:9,color:"var(--dim)",marginTop:4}}>{item.type==="permission"?"Token permission":"Swap"} · {new Date(item.createdAt).toLocaleString()} · {shortAddress(item.hash)}</div>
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
