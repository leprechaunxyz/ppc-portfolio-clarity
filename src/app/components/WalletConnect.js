"use client";

import { useEffect, useState } from "react";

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
          setError(typeof detail==="string"?detail:"Wallet connection failed. Check the wallet and retry.");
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
    catch(e){setError(e?.message||"Wallet connection failed. Please retry.");}
    finally{setBusy(false);}
  }
  async function disconnect(){
    try{await kit?.disconnect();setAddress("");}catch(e){setError(e?.message||"Could not disconnect wallet.");}
  }
  const button={border:"1px solid #245bd6",background:address?"#edf3ff":"#245bd6",color:address?"#174bbd":"#ffffff",fontWeight:750,padding:"9px 13px",borderRadius:8,fontSize:10,cursor:"pointer"};
  return <div style={{display:"flex",alignItems:"center",gap:8}}>
    <button type="button" className="walletbtn" onClick={address?disconnect:connect} disabled={busy} style={button}>{busy?"Opening…":address?<span className="wallet-address">{address.slice(0,6)+"…"+address.slice(-4)}</span>:<><span className="wallet-connect-full">Connect Wallet</span><span className="wallet-connect-short">Connect</span></>}</button>
    {error&&<span role="status" style={{color:"#c94b55",fontSize:10,maxWidth:240}}>{error}</span>}
  </div>;
}
