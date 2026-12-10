"use client";

import { useEffect, useState } from "react";

const LOGO_SYMBOL_ALIASES = { AAPLX: "AAPL", TSLAX: "TSLA", NVDAX: "NVDA", COINX: "COIN" };

function initials(name, symbol) {
  const source = String(symbol || name || "?").trim();
  const letters = source.replace(/[^a-z0-9]/gi, "");
  return (letters.slice(0, 2) || "?").toUpperCase();
}

export default function AssetIdentity({ name, symbol, logoUrl, size = 32 }) {
  const safeLogo = /^https:\/\//i.test(String(logoUrl || "").trim()) ? String(logoUrl).trim() : "";
  // Coinbase exposes a stable image redirect for each tokenized-stock ticker.
  // Use it when registry metadata is missing, and as a fallback if a supplied CDN URL fails.
  const normalizedSymbol = String(symbol || "").trim().toUpperCase();
  const logoSymbol = LOGO_SYMBOL_ALIASES[normalizedSymbol] || normalizedSymbol;
  const officialLogo = logoSymbol
    ? "https://api.coinbase.com/v1/tokenized-stocks/images/" + encodeURIComponent(logoSymbol) + ".png"
    : "";
  const logoCandidates = [...new Set([safeLogo, officialLogo].filter(Boolean))];
  const [failedLogos, setFailedLogos] = useState([]);
  useEffect(() => setFailedLogos([]), [safeLogo, officialLogo]);
  const activeLogo = logoCandidates.find(url => !failedLogos.includes(url));
  const label = [name, symbol].filter(Boolean).join(" · ") || "Unknown asset";
  const dimension = Math.max(22, Math.min(48, Number(size) || 32));
  return <span role="img" aria-label={label} title={label} style={{display:"inline-flex",alignItems:"center",gap:Math.max(6,Math.round(dimension*.25)),minWidth:0,maxWidth:"100%",verticalAlign:"middle"}}>
    <span aria-hidden="true" style={{width:dimension,height:dimension,flex:"0 0 auto",display:"grid",placeItems:"center",overflow:"hidden",borderRadius:"50%",border:"1px solid var(--line, #dbe3ee)",background:"var(--surface2, #f1f5fb)",color:"var(--text, #334155)",fontSize:Math.max(10,Math.round(dimension*.34)),fontWeight:800,letterSpacing:"-.04em"}}>
      {activeLogo ? <img src={activeLogo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailedLogos(current=>current.includes(activeLogo)?current:[...current,activeLogo])} style={{width:"100%",height:"100%",objectFit:"contain",display:"block"}}/> : initials(name, symbol)}
    </span>
    <span style={{display:"grid",gap:2,minWidth:0,textAlign:"left"}}>
      <strong style={{fontSize:"inherit",fontWeight:700,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{name || symbol || "Unknown asset"}</strong>
      {symbol && <small style={{fontSize:"0.82em",color:"var(--dim, #718096)",fontWeight:500,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{symbol}</small>}
    </span>
  </span>;
}
