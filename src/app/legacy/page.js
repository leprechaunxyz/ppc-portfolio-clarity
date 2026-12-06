"use client";

import { useEffect } from "react";

export default function HomePage() {
  useEffect(() => {
    const root = document.getElementById("root");
    let watchdog;

    const showFailure = (message) => {
      if (!root || root.childElementCount > 0) return;
      root.innerHTML = `<main role="alert" style="max-width:760px;margin:12vh auto;padding:32px;color:#edf3fc;background:#101b2a;border:1px solid #40516a;font:14px/1.6 system-ui"><h1 style="margin-top:0">PPC could not start</h1><p>The application runtime failed before the interface mounted.</p><p style="color:#9aa9bc;font-size:12px">${String(message || "Unknown startup error")}</p><button onclick="location.reload()" style="padding:10px 16px;background:#c4ed89;border:0;cursor:pointer">Reload application</button></main>`;
    };

    const onError = (event) => showFailure(event.message || event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onError);

    const script = document.createElement("script");
    script.type = "module";
    script.src = "/assets/index-CzdTiGqH.js";
    script.dataset.ppcLegacyBridge = "true";
    script.onerror = () => showFailure("The PPC application bundle could not be downloaded.");
    document.body.appendChild(script);

    watchdog = window.setTimeout(() => {
      if (root && root.childElementCount === 0) {
        showFailure("The application bundle loaded, but did not render its interface.");
      }
    }, 12000);

    return () => {
      window.clearTimeout(watchdog);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onError);
      script.remove();
      if (root) root.replaceChildren();
    };
  }, []);

  return (
    <>
      <div style={{position:"relative",zIndex:20,padding:"7px 16px",background:"#172119",borderBottom:"1px solid #40513a",textAlign:"right",font:"11px system-ui"}}><span style={{display:"flex",gap:18,justifyContent:"flex-end"}}><a href="/overview" style={{color:"#c5f27b",fontWeight:700,textDecoration:"none"}}>Native React Overview →</a><a href="/portfolio" style={{color:"#c5f27b",fontWeight:700,textDecoration:"none"}}>Native React Portfolio →</a><a href="/research" style={{color:"#c5f27b",fontWeight:700,textDecoration:"none"}}>Native React Research →</a><a href="/watchlist" style={{color:"#c5f27b",fontWeight:700,textDecoration:"none"}}>Native React Watchlist →</a></span></div>
      <div id="root" suppressHydrationWarning />
      <div className="modal" id="walletmodal" aria-label="Wallet connection">
        <div className="dialog">
          <button type="button" className="popup-close" id="walletclose" aria-label="Close wallet dialog">×</button>
          <div className="overline">SECURE WALLET CONNECTION</div>
          <h2>Choose a wallet</h2>
          <p id="walletmessage">Connect a wallet to read your public Base address and supported stock-token balances. Portfolio access is read-only: no asset-moving transactions or token approvals. Optional Cloud Sync uses a separate message signature.</p>
          <button type="button" className="ppc-button ppc-button--primary btn lime" id="connectconfirm">Open wallet picker</button>
          <a className="ppc-button ppc-button--secondary btn" href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer" style={{display:"block",textAlign:"center",textDecoration:"none",marginTop:9}}>Get MetaMask</a>
          <a className="ppc-button ppc-button--secondary btn" href="https://www.coinbase.com/wallet/downloads" target="_blank" rel="noopener noreferrer" style={{display:"block",textAlign:"center",textDecoration:"none",marginTop:9}}>Get Coinbase Wallet</a>
          <button type="button" className="ppc-button ppc-button--secondary btn" id="walletcancel">Close</button>
          <p style={{fontSize:10,marginTop:13}}>On mobile, scan the wallet picker QR code or open a compatible wallet app. PPC only reads public wallet information.</p>
        </div>
      </div>
      <div className="toast" id="toast" role="status" aria-live="polite">
        <span data-toast-message />
        <button type="button" className="toast-close" aria-label="Dismiss notification" data-toast-close>×</button>
      </div>
    </>
  );
}
