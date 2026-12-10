"use client";

import { useEffect, useState } from "react";
import { formatWalletConnectionError } from "../../lib/wallet-errors.js";
import { base } from "@reown/appkit/networks";

export default function WalletConnect() {
  const [kit,setKit]=useState(null);
  const [address,setAddress]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [chainId,setChainId]=useState(null);
  const [switching,setSwitching]=useState(false);
  useEffect(()=>{
    let unsubscribe;
    let unsubscribeEvents;
    let unsubscribeNetwork;
    let active=true;
    import("../../appkit.js").then(({appKit})=>{
      if(!active)return;
      setKit(appKit);
      try { unsubscribeNetwork=appKit.subscribeNetwork(state=>setChainId(Number(state?.chainId)||null)); } catch {}
      unsubscribeEvents=appKit.subscribeEvents?.(({data})=>{
        if(data?.event==="CONNECT_ERROR"){
          const detail=data?.properties?.message||data?.properties?.error||"Wallet connection could not be completed.";
          setError(formatWalletConnectionError(detail));
        }
      });
      try {
        unsubscribe=appKit.subscribeAccount((state)=>{
          const nextAddress=state?.isConnected && state?.address ? state.address : "";
          setAddress(nextAddress);
          if(typeof window!=="undefined"){
            try{if(nextAddress)localStorage.setItem("ppc:connected-wallet-address",nextAddress);else localStorage.removeItem("ppc:connected-wallet-address");}catch{}
            window.dispatchEvent(new CustomEvent("ppc:wallet-account-changed",{detail:{address:nextAddress}}));
          }
          setError("");
        });
      } catch {}
    }).catch(()=>active&&setError("Wallet service could not initialize."));
    return ()=>{active=false;if(typeof unsubscribe==="function")unsubscribe();if(typeof unsubscribeEvents==="function")unsubscribeEvents();if(typeof unsubscribeNetwork==="function")unsubscribeNetwork();};
  },[]);
  async function connect(){
    if(!kit){setError("Wallet service is still loading. Please try again.");return;}
    setBusy(true);setError("");
    try {
      await new Promise((resolve,reject)=>{
        let settled=false;
        let unsubscribeWait=()=>{};
        let unsubscribeEventsWait=()=>{};
        const finish=(error)=>{
          if(settled)return;
          settled=true;
          window.clearTimeout(timeout);
          try{unsubscribeWait();}catch{}
          try{unsubscribeEventsWait();}catch{}
          if(error)reject(error);else resolve();
        };
        const timeout=window.setTimeout(()=>finish(new Error("Wallet connection timed out after 60 seconds. Close the wallet picker and retry. If WalletConnect relay is unavailable, choose a browser-injected wallet in the wallet list.")),60000);
        try {
          unsubscribeWait=kit.subscribeAccount(state=>{
            if(state?.isConnected&&state?.address)finish();
          });
          unsubscribeEventsWait=kit.subscribeEvents?.(({data})=>{
            if(data?.event==="CONNECT_ERROR")finish(new Error(data?.properties?.message||data?.properties?.error||"Wallet connection could not be completed."));
          })||(()=>{});
          Promise.resolve(kit.open({view:"Connect"})).catch(finish);
        } catch(error) { finish(error); }
      });
    } catch(e){setError(formatWalletConnectionError(e));}
    finally{setBusy(false);}
  }
  async function openAccount(){
    if(!kit){setError("Wallet service is still loading. Please try again.");return;}
    setError("");
    try { await kit.open({view:"Account"}); }
    catch(e){setError(formatWalletConnectionError(e));}
  }
  async function switchToBase(){
    if(!kit)return;
    setSwitching(true);setError("");
    try { await kit.switchNetwork(base); }
    catch(e){setError(formatWalletConnectionError(e)||"Base network switch was not completed. Confirm the request in your wallet.");}
    finally{setSwitching(false);}
  }
  const button={border:"1px solid #245bd6",background:address?"#edf3ff":"#245bd6",color:address?"#174bbd":"#ffffff",fontWeight:750,padding:"9px 13px",borderRadius:8,fontSize:10,cursor:"pointer"};
  const label=address?address.slice(0,6)+"…"+address.slice(-4):"Connect Wallet";
  return <div className="wallet-connect-wrap" style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>
    {address&&chainId!==null&&chainId!==8453&&<button type="button" onClick={switchToBase} disabled={switching} style={{border:"1px solid #d2b56d",background:"#fff8e6",color:"#775a16",fontWeight:750,padding:"8px 10px",borderRadius:8,fontSize:10,cursor:"pointer"}}>{switching?"Switching…":"Switch to Base"}</button>}
    <button type="button" className="wallet-connect-trigger" onClick={address?openAccount:connect} disabled={busy} aria-label={address?"Open wallet account controls for "+label:"Connect wallet"} aria-haspopup="dialog" style={button}>{busy?"Opening…":label}</button>
    {error&&<span role="status" style={{color:"#c94b55",fontSize:10,maxWidth:240}}>{error}</span>}
  </div>;
}
