"use client";

import { useEffect, useRef, useState } from "react";
import { createCloudSyncClient } from "../../lib/cloud-sync-client";

const WATCHLIST_KEY = "ppc-watchlist";

export default function CloudSync() {
  const kitRef=useRef(null);
  const providerRef=useRef(null);
  const clientRef=useRef(null);
  const [account,setAccount]=useState(null);
  const [sync,setSync]=useState({authenticated:false,cloudReviews:{},alertSubscriptions:{},alertEvents:[],emailPreferences:{email:"",enabled:false,counts:{queued:0,retry:0,sent:0,failed:0}},monitoringStatus:[]});
  const [message,setMessage]=useState("Checking wallet connection…");
  const [busy,setBusy]=useState(false);
  const [consent,setConsent]=useState(false);

  useEffect(()=>{
    let active=true;
    let unsubAccount;
    let unsubProviders;
    import("../../appkit.js").then(({appKit})=>{
      if(!active)return;
      kitRef.current=appKit;
      const client=createCloudSyncClient({
        getProvider:()=>providerRef.current,
        getLocalWatchlist:()=>{
          try{return JSON.parse(localStorage.getItem(WATCHLIST_KEY)||"[]");}catch{return [];}
        },
        setLocalWatchlist:items=>{
          localStorage.setItem(WATCHLIST_KEY,JSON.stringify(items));
          window.dispatchEvent(new CustomEvent("ppc:watchlist-updated",{detail:items}));
        },
        onState:next=>{if(active)setSync(next);},
        onError:error=>{if(active)setMessage(error?.message||"Cloud Sync could not refresh account data.");}
      });
      clientRef.current=client;
      unsubProviders=appKit.subscribeProviders(state=>{providerRef.current=state?.eip155||null;});
      unsubAccount=appKit.subscribeAccount(state=>{
        const next=state?.isConnected&&state?.address?state.address:null;
        if(!active)return;
        setAccount(next);
        setConsent(false);
        setMessage(next?"Checking this wallet's Cloud Sync session…":"Connect a wallet to enable Cloud Sync.");
        client.setAccount(next).then(()=>{
          if(!active)return;
          setMessage(client.getState().authenticated?"Cloud Sync connected for this wallet.":next?"Wallet connected. Enable Cloud Sync to authenticate this account.":"Connect a wallet to enable Cloud Sync.");
        }).catch(error=>active&&setMessage(error?.message||"Could not restore the Cloud Sync session."));
      });
    }).catch(()=>active&&setMessage("Cloud Sync could not initialize. Wallet connection may still be used for portfolio scans."));
    return ()=>{
      active=false;
      if(typeof unsubAccount==="function")unsubAccount();
      if(typeof unsubProviders==="function")unsubProviders();
      clientRef.current?.destroy();
      clientRef.current=null;
    };
  },[]);

  async function openWallet(){
    if(!kitRef.current){setMessage("Wallet connection is still initializing. Please retry.");return;}
    try{await kitRef.current.open({view:"Connect"});}
    catch(error){setMessage(error?.message||"Wallet connection could not be opened.");}
  }
  async function signIn(){
    if(!account){setConsent(false);await openWallet();return;}
    if(!clientRef.current){setMessage("Cloud Sync is still initializing. Please retry.");return;}
    if(!providerRef.current){setMessage("Wallet signing provider is not ready. Reconnect your wallet and retry.");return;}
    setBusy(true);setConsent(false);setMessage("Requesting a one-time wallet message signature…");
    try{
      await clientRef.current.signIn();
      setMessage("Cloud Sync connected. Reviews, saved companies and alert settings are synced for this wallet.");
    }catch(error){setMessage(error?.message||"Cloud Sync sign-in failed. Please retry.");}
    finally{setBusy(false);}
  }
  async function refresh(){
    if(!clientRef.current){setMessage("Cloud Sync is still initializing. Please retry.");return;}
    setBusy(true);setMessage("Refreshing private Cloud Sync data…");
    try{await clientRef.current.refresh();setMessage("Cloud Sync data refreshed.");}
    catch(error){setMessage(error?.message||"Cloud Sync refresh failed. Re-authenticate if the session expired.");}
    finally{setBusy(false);}
  }

  const button={border:"1px solid #536244",background:sync.authenticated?"#172119":"#c5f27b",color:sync.authenticated?"#c5f27b":"#10160b",fontWeight:750,padding:"8px 11px",borderRadius:3,fontSize:9,cursor:"pointer"};
  const muted={color:"#929d94",fontSize:10};
  return <section style={{border:"1px solid #27312b",background:"#111614",padding:14,marginTop:12}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
      <div><div style={{color:"#c5f27b",fontSize:9,letterSpacing:".14em",fontWeight:750}}>PRIVATE ACCOUNT DATA</div><b style={{display:"block",marginTop:4,fontSize:12}}>Cloud Sync</b></div>
      <span style={{color:sync.authenticated?"#c5f27b":"#929d94",fontSize:9}}>{sync.authenticated?"AUTHENTICATED":"NOT AUTHENTICATED"}</span>
    </div>
    <p style={{...muted,margin:"9px 0"}}>{message}</p>
    {account&&<p style={{...muted,overflowWrap:"anywhere",margin:"6px 0"}}>Active wallet: {account}</p>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginTop:10}}>
      {!sync.authenticated?<button type="button" disabled={busy} onClick={()=>account?setConsent(true):openWallet()} style={{...button,opacity:busy ? 0.6 : 1}}>{busy?"Working…":account?"Enable Cloud Sync":"Connect wallet"}</button>:<button type="button" disabled={busy} onClick={refresh} style={{...button,opacity:busy?.6:1}}>{busy?"Refreshing…":"Refresh Cloud Sync"}</button>}
      {sync.authenticated&&<span style={muted}>{Object.keys(sync.cloudReviews||{}).length} reviews · {sync.alertEvents?.length||0} alerts · {sync.monitoringStatus?.length||0} monitors</span>}
    </div>
    {consent&&<div role="dialog" aria-modal="true" aria-labelledby="cloud-sync-consent-title" style={{position:"fixed",inset:0,zIndex:10050,background:"rgba(0,0,0,.78)",display:"grid",placeItems:"center",padding:18}}>
      <div style={{maxWidth:520,width:"100%",background:"#111614",border:"1px solid #536244",padding:22,boxShadow:"0 20px 80px rgba(0,0,0,.5)"}}>
        <div style={{color:"#c5f27b",fontSize:9,letterSpacing:".14em"}}>PPC CLOUD SYNC / WALLET AUTHENTICATION</div>
        <h2 id="cloud-sync-consent-title" style={{fontSize:22,margin:"10px 0"}}>One message signature required</h2>
        <p style={{color:"#c1cbc2",fontSize:12,lineHeight:1.65}}>Your wallet will ask you to sign a one-time authentication message to prove you control this address and enable private account sync.</p>
        <div style={{borderTop:"1px solid #27312b",borderBottom:"1px solid #27312b",padding:"12px 0",margin:"14px 0",fontSize:11,color:"#aab6ab"}}>
          <p><b style={{color:"#eef2ec"}}>What it does:</b> authenticates your wallet for private Cloud Sync.</p>
          <p><b style={{color:"#eef2ec"}}>What it does not do:</b> no transaction, no gas fee, no token approval, and no transfer of funds.</p>
        </div>
        <p style={{color:"#edb57a",fontSize:10}}>Only continue if your wallet requests a message signature. Reject any transaction or token-approval request.</p>
        <div style={{display:"flex",justifyContent:"flex-end",gap:8,marginTop:18}}>
          <button type="button" onClick={()=>setConsent(false)} style={{...button,background:"transparent",color:"#c1cbc2"}}>Cancel</button>
          <button type="button" onClick={signIn} disabled={busy} style={button}>Continue to wallet</button>
        </div>
      </div>
    </div>}
  </section>;
}
