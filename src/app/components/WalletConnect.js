"use client";

import { useEffect, useState } from "react";
import { formatWalletConnectionError } from "../../lib/wallet-errors.js";

export default function WalletConnect() {
  const [kit,setKit]=useState(null);
  const [address,setAddress]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let unsubscribe;
    let unsubscribeEvents;
    let active=true;
    import("../../appkit.js").then(({appKit})=>{
      if(!active)return;
      setKit(appKit);
      unsubscribeEvents=appKit.subscribeEvents?.(({data})=>{
        if(data?.event==="CONNECT_ERROR"){
          const detail=data?.properties?.message||data?.properties?.error||"Wallet connection could not be completed.";
          setError(formatWalletConnectionError(detail));
        }
      });
      try {
        unsubscribe=appKit.subscribeAccount((state)=>{
          setAddress(state?.isConnected && state?.address ? state.address : "");
          setError("");
        });
      } catch {}
    }).catch(()=>active&&setError("Wallet service could not initialize."));
    return ()=>{active=false;if(typeof unsubscribe==="function")unsubscribe();if(typeof unsubscribeEvents==="function")unsubscribeEvents();};
  },[]);
  async function connect(){
    if(!kit){setError("Wallet service is still loading. Please try again.");return;}
    setBusy(true);setError("");
    try { await kit.open({view:"Connect"}); }
    catch(e){setError(formatWalletConnectionError(e));}
    finally{setBusy(false);}
  }
  async function openAccount(){
    if(!kit){setError("Wallet service is still loading. Please try again.");return;}
    setError("");
    try { await kit.open({view:"Account"}); }
    catch(e){setError(formatWalletConnectionError(e));}
  }
  const button={border:"1px solid #245bd6",background:address?"#edf3ff":"#245bd6",color:address?"#174bbd":"#ffffff",fontWeight:750,padding:"9px 13px",borderRadius:8,fontSize:10,cursor:"pointer"};
  const label=address?address.slice(0,6)+"…"+address.slice(-4):"Connect Wallet";
  return <div style={{display:"flex",alignItems:"center",gap:8}}>
    <button type="button" onClick={address?openAccount:connect} disabled={busy} aria-label={address?"Open wallet account controls for "+label:"Connect wallet"} aria-haspopup="dialog" style={button}>{busy?"Opening…":label}</button>
    {error&&<span role="status" style={{color:"#c94b55",fontSize:10,maxWidth:240}}>{error}</span>}
  </div>;
}
