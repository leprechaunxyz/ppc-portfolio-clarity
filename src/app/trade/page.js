"use client";

import { useEffect, useMemo, useState } from "react";

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bdA02913";
const shell = { background:"#fff", border:"1px solid #e3e8ef", borderRadius:12, padding:18 };
const label = { display:"grid", gap:7, fontSize:10, fontWeight:750, color:"#526174" };
const input = { width:"100%", minHeight:42, padding:"10px 12px", border:"1px solid #d2dbe6", borderRadius:8, background:"#fff", color:"#172235", font:"inherit", fontSize:12 };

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

export default function TradePage() {
  const [side, setSide] = useState("buy");
  const [tokens, setTokens] = useState([]);
  const [assetAddress, setAssetAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [walletAddress, setWalletAddress] = useState("");
  const [config, setConfig] = useState(null);
  const [attested, setAttested] = useState(false);
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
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
      const requested = new URLSearchParams(window.location.search).get("assetAddress") || "";
      setAssetAddress(valid.find(item => item.address.toLowerCase() === requested.toLowerCase())?.address || valid[0]?.address || "");
      const requestedSide = new URLSearchParams(window.location.search).get("side");
      if (requestedSide === "buy" || requestedSide === "sell") setSide(requestedSide);
      const requestedAmount = new URLSearchParams(window.location.search).get("amount") || "";
      const denomination = new URLSearchParams(window.location.search).get("denomination") || "";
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

  const asset = useMemo(() => tokens.find(item => item.address.toLowerCase() === assetAddress.toLowerCase()) || null, [tokens, assetAddress]);
  const tradingEnabled = config?.tradingEnabled === true;
  const paused = Boolean(asset?.pausedFeatures?.length);
  const canRequest = Boolean(tradingEnabled && walletAddress && asset && !paused && attested && amount.trim() && !busy);

  async function requestRoute(event) {
    event.preventDefault();
    setError("");
    setQuote(null);
    if (!walletAddress) { setError("Connect your wallet before requesting a route."); return; }
    if (!asset) { setError("Choose a verified tokenized stock."); return; }
    if (paused) { setError("The issuer has paused one or more features for this asset."); return; }
    if (!attested) { setError("Confirm the required non-U.S.-person and permitted-jurisdiction attestation."); return; }
    setBusy(true);
    try {
      const sellAmount = parseUnits(amount, side === "buy" ? 6 : Number(asset.decimals));
      const response = await fetch("/api/trade-quote", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          chainId:8453,
          sellToken:side === "buy" ? USDC : asset.address,
          buyToken:side === "buy" ? asset.address : USDC,
          sellAmount,
          taker:walletAddress,
          assetAddress:asset.address,
          nonUsPersonAttested:attested
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not retrieve an indicative route.");
      setQuote(payload);
    } catch (cause) {
      setError(cause.message || "Could not retrieve an indicative route.");
    } finally { setBusy(false); }
  }

  const outputDecimals = side === "buy" ? Number(asset?.decimals || 0) : 6;
  const outputSymbol = side === "buy" ? asset?.symbol : "USDC";

  return <div style={{maxWidth:980,margin:"0 auto",display:"grid",gap:18}}>
    <section style={{display:"flex",justifyContent:"space-between",gap:18,alignItems:"end",flexWrap:"wrap"}}>
      <div>
        <div style={{fontSize:9,letterSpacing:".16em",fontWeight:850,color:"#245bd6"}}>BASE MAINNET · NON-CUSTODIAL DEX AGGREGATION</div>
        <h1 style={{fontSize:34,letterSpacing:"-.04em",margin:"8px 0"}}>Trade tokenized equities</h1>
        <p style={{fontSize:12,lineHeight:1.7,color:"#64748b",maxWidth:650,margin:0}}>Compare an aggregated route for a supported Base stock token. PPC never holds your funds; your wallet remains in control of every approval and transaction.</p>
      </div>
      <div style={{fontSize:10,color:walletAddress?"#245bd6":"#9a5a32",background:walletAddress?"#edf3ff":"#fff7ed",border:"1px solid "+(walletAddress?"#c9d8f5":"#f1d3b2"),padding:"8px 11px",borderRadius:20}}>{walletAddress?walletAddress.slice(0,6)+"…"+walletAddress.slice(-4):"Wallet not connected"}</div>
    </section>

    <section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap",marginBottom:16}}>
        <div><b style={{fontSize:13}}>Route builder</b><p style={{fontSize:10,color:"#718096",margin:"5px 0 0"}}>Indicative price only · Base · USDC settlement</p></div>
        <div style={{display:"flex",gap:5,background:"#f3f6fa",padding:4,borderRadius:9}}>
          {["buy","sell"].map(value=><button key={value} type="button" onClick={()=>{setSide(value);setQuote(null);setError("");}} style={{border:0,borderRadius:7,padding:"9px 18px",background:side===value?"#245bd6":"transparent",color:side===value?"#fff":"#526174",fontSize:10,fontWeight:800,textTransform:"uppercase",cursor:"pointer"}}>{value}</button>)}
        </div>
      </div>
      <form onSubmit={requestRoute} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}>
        <label style={label}>TOKENIZED STOCK
          <select value={assetAddress} onChange={event=>{setAssetAddress(event.target.value);setQuote(null);}} style={input} disabled={loading}>
            {tokens.map(token=><option key={token.address} value={token.address}>{token.name} ({token.symbol})</option>)}
          </select>
        </label>
        <label style={label}>{side==="buy"?"SPEND AMOUNT (USDC)":"SELL AMOUNT ("+(asset?.symbol||"TOKEN")+")"}
          <input value={amount} onChange={event=>{setAmount(event.target.value);setQuote(null);}} inputMode="decimal" placeholder={side==="buy"?"200.00":"1.0"} style={input}/>
        </label>
        <label style={label}>PAYMENT / SETTLEMENT
          <input value="Native USDC on Base" readOnly style={{...input,background:"#f5f7fa",color:"#64748b"}}/>
        </label>
        <div style={{display:"flex",alignItems:"end"}}>
          <button type="submit" disabled={!canRequest} style={{width:"100%",minHeight:42,border:0,borderRadius:8,background:canRequest?"#245bd6":"#9aacc9",color:"#fff",fontSize:10,fontWeight:850,cursor:canRequest?"pointer":"not-allowed"}}>{busy?"Finding route…":"Request indicative route →"}</button>
        </div>
        <label style={{gridColumn:"1 / -1",display:"flex",gap:9,alignItems:"flex-start",fontSize:10,lineHeight:1.65,color:"#526174"}}>
          <input type="checkbox" checked={attested} onChange={event=>setAttested(event.target.checked)} style={{marginTop:2}}/>
          <span>I confirm that I am not a U.S. person and that I am accessing this asset from a jurisdiction where the issuer permits me to trade it. This attestation does not replace issuer eligibility checks.</span>
        </label>
      </form>
      {loading&&<p style={{fontSize:10,color:"#718096",margin:"14px 0 0"}}>Loading verified token registry and routing configuration…</p>}
      {!loading&&config&&<div style={{marginTop:16,padding:13,borderRadius:8,background:tradingEnabled?"#f0f8f3":"#fff8ed",border:"1px solid "+(tradingEnabled?"#c5e5d0":"#f0dfbd")}}>
        <b style={{fontSize:10,color:tradingEnabled?"#287449":"#98651f"}}>{tradingEnabled?"Routing and eligibility configuration detected":"Trading is not enabled in this preview yet"}</b>
        <ul style={{fontSize:10,lineHeight:1.8,color:"#64748b",paddingLeft:18,margin:"7px 0 0"}}>
          <li>0x routing key: {config.routingConfigured?"configured":"not configured"}</li>
          <li>Platform and asset-specific eligibility policy: {config.eligibilityPolicyConfigured?"configured":"not configured — fail-closed"}</li>
          <li>Execution: not available in this first route-preview slice; no approval or swap is submitted.</li>
        </ul>
      </div>}
      {paused&&<p role="alert" style={{fontSize:10,color:"#a33c3c",marginTop:12}}>Issuer pause flags are present for this token. Route requests are disabled.</p>}
      {error&&<p role="alert" style={{fontSize:10,color:"#b93845",background:"#fff5f5",border:"1px solid #f0c5c8",padding:10,borderRadius:7,marginTop:12}}>{error}</p>}
    </section>

    {quote&&<section style={shell}>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        <div><div style={{fontSize:9,color:"#245bd6",fontWeight:850,letterSpacing:".14em"}}>INDICATIVE AGGREGATED ROUTE</div><h2 style={{fontSize:17,margin:"5px 0"}}>{formatUnits(quote.quote.buyAmount,outputDecimals)} {outputSymbol}</h2></div>
        <span style={{fontSize:9,padding:"6px 9px",borderRadius:20,background:"#fff7ed",color:"#98651f",border:"1px solid #f0dfbd"}}>Not executable</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10,marginTop:14}}>
        <div style={{background:"#f7f9fc",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"#718096"}}>Minimum received</small><b style={{display:"block",marginTop:5,fontSize:12}}>{formatUnits(quote.quote.minBuyAmount,outputDecimals)} {outputSymbol}</b></div>
        <div style={{background:"#f7f9fc",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"#718096"}}>Route sources</small><b style={{display:"block",marginTop:5,fontSize:12}}>{quote.quote.route.sources.length}</b></div>
        <div style={{background:"#f7f9fc",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"#718096"}}>Gas estimate</small><b style={{display:"block",marginTop:5,fontSize:12}}>{quote.quote.gasEstimate||"—"}</b></div>
        <div style={{background:"#f7f9fc",padding:11,borderRadius:8}}><small style={{fontSize:9,color:"#718096"}}>Approval status</small><b style={{display:"block",marginTop:5,fontSize:12}}>{quote.quote.approvalRequired?"Approval needed":"No approval flagged"}</b></div>
      </div>
      <div style={{marginTop:13,fontSize:10,color:"#526174",lineHeight:1.7}}>Sources: {quote.quote.route.sources.join(" · ")||"Not provided"}</div>
      {quote.quote.balanceCheck&&!quote.quote.balanceCheck.sufficient&&<p style={{fontSize:10,color:"#b93845"}}>The connected wallet's token balance appears insufficient for this amount.</p>}
      {quote.quote.simulationIncomplete&&<p style={{fontSize:10,color:"#98651f"}}>Provider simulation is incomplete. Treat this route as higher uncertainty.</p>}
      {(Number(quote.quote.tokenMetadata?.buyTaxBps||0)>0||Number(quote.quote.tokenMetadata?.sellTaxBps||0)>0)&&<p style={{fontSize:10,color:"#98651f"}}>Token transfer tax metadata: buy {quote.quote.tokenMetadata.buyTaxBps} bps · sell {quote.quote.tokenMetadata.sellTaxBps} bps.</p>}
      <p style={{fontSize:10,color:"#718096",lineHeight:1.7,borderTop:"1px solid #e3e8ef",paddingTop:12,marginTop:12}}>This is a time-sensitive indicative price from 0x, not a firm quote. It does not create an order, approval, signature or transaction. Firm quote validation and wallet-confirmed execution are the next implementation stage.</p>
    </section>}
  </div>;
}
