"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createCloudSyncClient } from "../../lib/cloud-sync-client";
import { mergeCloudSyncViewState } from "../../lib/cloud-sync-view-state";
import Pagination from "./Pagination";
import AssetIdentity from "./AssetIdentity";

const WATCHLIST_KEY = "ppc-watchlist";

function decodeVapidKey(value) {
  const base64=String(value||"").replace(/-/g,"+").replace(/_/g,"/");
  const padded=base64+"=".repeat((4-base64.length%4)%4);
  return Uint8Array.from(atob(padded),char=>char.charCodeAt(0));
}

export default function CloudSync({ compact = false }) {
  const kitRef=useRef(null);
  const providerRef=useRef(null);
  const clientRef=useRef(null);
  const accountRef=useRef(null);
  const panelRef=useRef(null);
  const triggerRef=useRef(null);
  const previousFocusRef=useRef(null);
  const consentTriggerRef=useRef(null);
  const consentOpenRef=useRef(false);
  const consentRef=useRef(false);
  const [account,setAccount]=useState(null);
  const [sync,setSync]=useState({authenticated:false,cloudReviews:{},alertSubscriptions:{},alertEvents:[],notificationPreferences:{notifyElevated:true,notifyStandard:true},emailPreferences:{email:"",enabled:false,cadence:"immediate",counts:{queued:0,retry:0,sent:0,failed:0},recentFailures:[]},pushDeliveryStatus:{counts:{queued:0,retry:0,sent:0,failed:0,expired:0,cancelled:0},providerConfigured:false,recentFailures:[]},monitoringStatus:[],monitoringIntervalHours:1,transferMonitoringIntervalMinutes:5});
  const [message,setMessage]=useState("Checking wallet connection…");
  const [busy,setBusy]=useState(false);
  const [consent,setConsent]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const [alertsPage,setAlertsPage]=useState(1),[watchlistPage,setWatchlistPage]=useState(1);
  const [watchlist,setWatchlist]=useState([]);
  const [preferenceBusy,setPreferenceBusy]=useState(false);
  const [emailDraft,setEmailDraft]=useState("");
  const [emailEnabled,setEmailEnabled]=useState(false);
  const [emailCadence,setEmailCadence]=useState("immediate");
  const [emailSaveState,setEmailSaveState]=useState("idle");

  useEffect(()=>{consentRef.current=consent;},[consent]);

  useEffect(()=>{const openPanel=()=>setExpanded(true);window.addEventListener("ppc:open-cloud-sync",openPanel);return()=>window.removeEventListener("ppc:open-cloud-sync",openPanel);},[]);

  useEffect(()=>{
    if(!compact||!expanded)return;
    const appRoot=document.querySelector(".app");
    const previousInert=appRoot?.inert??false;
    const previousAriaHidden=appRoot?.getAttribute("aria-hidden");
    const scrollY=window.scrollY;
    const bodyStyles={
      overflow:document.body.style.overflow,
      position:document.body.style.position,
      top:document.body.style.top,
      width:document.body.style.width,
    };
    previousFocusRef.current=document.activeElement;
    if(appRoot){
      appRoot.inert=true;
      appRoot.setAttribute("aria-hidden","true");
    }
    document.body.style.overflow="hidden";
    document.body.style.position="fixed";
    document.body.style.top="-"+scrollY+"px";
    document.body.style.width="100%";
    const focusFrame=requestAnimationFrame(()=>{
      const target=panelRef.current?.querySelector("[data-cloud-sync-close]")||panelRef.current?.querySelector("button:not([disabled])");
      (target||panelRef.current)?.focus?.({preventScroll:true});
    });
    const focusableSelector='button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    const walletModalOpen=()=>[...document.querySelectorAll("w3m-modal,appkit-modal,[data-appkit-modal]")].some(element=>element.getClientRects().length>0&&getComputedStyle(element).visibility!=="hidden");
    const onKeyDown=event=>{
      if(walletModalOpen())return;
      if(event.key==="Escape"){
        event.preventDefault();
        if(consentRef.current)setConsent(false);else setExpanded(false);
        return;
      }
      if(event.key!=="Tab")return;
      const scope=consentRef.current
        ?panelRef.current?.querySelector('[aria-labelledby="cloud-sync-consent-title"]')
        :panelRef.current;
      if(!scope)return;
      const focusable=[...scope.querySelectorAll(focusableSelector)].filter(element=>element.getClientRects().length>0);
      if(!focusable.length){event.preventDefault();scope.focus?.();return;}
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    document.addEventListener("keydown",onKeyDown,true);
    return ()=>{
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown",onKeyDown,true);
      if(appRoot){
        appRoot.inert=previousInert;
        if(previousAriaHidden===null)appRoot.removeAttribute("aria-hidden");
        else appRoot.setAttribute("aria-hidden",previousAriaHidden);
      }
      document.body.style.overflow=bodyStyles.overflow;
      document.body.style.position=bodyStyles.position;
      document.body.style.top=bodyStyles.top;
      document.body.style.width=bodyStyles.width;
      window.scrollTo(0,scrollY);
      const target=previousFocusRef.current;
      if(target?.isConnected)target.focus?.({preventScroll:true});
    };
  },[compact,expanded]);

  useEffect(()=>{
    if(!compact||!expanded)return;
    if(consent){
      consentOpenRef.current=true;
      const dialog=panelRef.current?.querySelector('[aria-labelledby="cloud-sync-consent-title"]');
      dialog?.querySelector("button:not([disabled])")?.focus?.({preventScroll:true});
    }else if(consentOpenRef.current){
      consentOpenRef.current=false;
      consentTriggerRef.current?.focus?.({preventScroll:true});
    }
  },[compact,expanded,consent]);

  useEffect(()=>{
    let active=true;
    try { const local=JSON.parse(localStorage.getItem(WATCHLIST_KEY)||"[]"); setWatchlist(Array.isArray(local)?local:[]); } catch {}
    const syncLocalWatchlist=()=>{try{const local=JSON.parse(localStorage.getItem(WATCHLIST_KEY)||"[]");setWatchlist(Array.isArray(local)?local:[]);}catch{setWatchlist([]);}clientRef.current?.syncWatchlistFromLocal?.().catch(error=>active&&setMessage(error?.message||"Could not sync changes to your followed companies."));};
    const onWatchlistAlertUpdated=event=>{
      const symbol=String(event.detail?.symbol||"").toUpperCase();
      if(!symbol)return;
      setSync(current=>{
        const next={...current.alertSubscriptions};
        if(event.detail?.enabled)next[symbol]="all";else delete next[symbol];
        return {...current,alertSubscriptions:next};
      });
    };
    window.addEventListener("ppc:watchlist-updated",syncLocalWatchlist);
    window.addEventListener("ppc:watchlist-alert-updated",onWatchlistAlertUpdated);
    window.addEventListener("storage",syncLocalWatchlist);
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
          if(active)setWatchlist(items);
          window.dispatchEvent(new CustomEvent("ppc:watchlist-reconciled",{detail:items}));
        },
        onState:next=>{if(active){setSync(current=>mergeCloudSyncViewState(next,current));window.dispatchEvent(new CustomEvent("ppc:agent-monitoring-updated",{detail:next}));}},
        onError:error=>{if(active)setMessage(error?.message||"Cloud Sync could not refresh account data.");}
      });
      clientRef.current=client;
      unsubProviders=appKit.subscribeProviders(state=>{providerRef.current=state?.eip155||null;});
      unsubAccount=appKit.subscribeAccount(state=>{
        const next=state?.isConnected&&state?.address?state.address:null;
        if(!active)return;
        accountRef.current=next;
        setAccount(next);
        setConsent(false);
        setMessage(next?"Checking this wallet's Cloud Sync session…":"Connect a wallet to enable Cloud Sync.");
        client.setAccount(next).then(()=>{
          if(!active)return;
          setMessage(client.getState().authenticated?"Cloud Sync connected for this wallet.":next?"Wallet connected. Enable Cloud Sync to authenticate this account.":"Connect a wallet to enable Cloud Sync.");
        }).catch(error=>active&&setMessage(error?.message||"Could not restore the Cloud Sync session."));
      });
    }).catch(()=>active&&setMessage("Cloud Sync could not initialize. You can still connect a wallet to check its holdings."));
    return ()=>{
      active=false;
      window.removeEventListener("ppc:watchlist-updated",syncLocalWatchlist);
      window.removeEventListener("ppc:watchlist-alert-updated",onWatchlistAlertUpdated);
      window.removeEventListener("storage",syncLocalWatchlist);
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
    if(!providerRef.current){setMessage("Your wallet is not ready to approve this message. Reconnect and try again.");return;}
    setBusy(true);setConsent(false);setMessage("Asking your wallet to confirm a one-time message…");
    try{
      await clientRef.current.signIn();
      setMessage("Cloud Sync connected. Research reviews, Watchlist entries and agent alert settings are synced for this wallet.");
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
  async function disconnectCloudSync(){
    if(!clientRef.current)return;
    setBusy(true);setMessage("Disconnecting private Cloud Sync…");
    try{
      await clientRef.current.signOut();
      setMessage("Cloud Sync disconnected. Your wallet remains connected.");
    }catch(error){setMessage(error?.message||"Cloud Sync could not be disconnected. Please retry.");}
    finally{setBusy(false);}
  }


  useEffect(()=>{
    if(!sync.authenticated)return;
    setEmailDraft(sync.emailPreferences?.email||"");
    setEmailEnabled(!!sync.emailPreferences?.enabled);
    setEmailCadence(sync.emailPreferences?.cadence||"immediate");
    const requestedAccount=accountRef.current;
    cloudRequest("/api/reviews?action=notification-preferences",{},requestedAccount)
      .then(payload=>{if(payload&&accountRef.current===requestedAccount)setSync(current=>({...current,notificationPreferences:payload.preferences||current.notificationPreferences}));})
      .catch(()=>{});
    cloudRequest("/api/reviews?action=email-preferences",{},requestedAccount)
      .then(payload=>{
        if(!payload||accountRef.current!==requestedAccount)return;
        const preferences={...(payload.preferences||{}),providerConfigured:!!payload.providerConfigured};
        setSync(current=>({...current,emailPreferences:{...current.emailPreferences,...preferences}}));
        setEmailDraft(preferences.email||"");setEmailEnabled(!!preferences.enabled);setEmailCadence(preferences.cadence||"immediate");
      })
      .catch(()=>{});
    refreshEmailDeliveryStatus(requestedAccount);
    cloudRequest("/api/reviews?action=push-subscription",{},requestedAccount)
      .then(payload=>{if(payload&&accountRef.current===requestedAccount)setSync(current=>({...current,pushEnabled:!!payload.enabled}));})
      .catch(()=>{});
    refreshPushDeliveryStatus(requestedAccount);
  },[sync.authenticated,account]);

  async function cloudRequest(url,options={},requestedAccount=accountRef.current) {
    const response=await fetch(url,{credentials:"include",...options,headers:{Accept:"application/json",...(options.headers||{})}});
    const payload=await response.json().catch(()=>({}));
    if(requestedAccount!==accountRef.current)return null;
    if(!response.ok)throw new Error(payload.error||payload.message||"Cloud Sync request failed.");
    return payload;
  }
  async function toggleAlert(symbol,enabled) {
    setPreferenceBusy(true);
    try{
      const asset=watchlist.find(item=>String(item.symbol||"").toUpperCase()===String(symbol||"").toUpperCase());
      const tokenAddress=asset?.address||asset?.token_address||asset?.tokenAddress||undefined;
      const payload=await cloudRequest("/api/reviews?action=alerts",{method:enabled?"POST":"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol,tokenAddress,enabled,minPriority:"all"})});
      if(!payload)return;
      setSync(current=>{
        const next={...current.alertSubscriptions};
        if(enabled)next[symbol]="all";else delete next[symbol];
        return {...current,alertSubscriptions:next};
      });
      setMessage(enabled?symbol+" alerts enabled.":symbol+" alerts disabled.");
    }catch(error){setMessage(error?.message||"Could not update company alerts.");}
    finally{setPreferenceBusy(false);}
  }
  async function markAlertRead(eventKey) {
    setPreferenceBusy(true);
    try{
      const payload=await cloudRequest("/api/reviews?action=alert-events/read",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({eventKey})});
      if(!payload)return;
      setSync(current=>({...current,alertEvents:current.alertEvents.map(item=>item.event_key===eventKey?{...item,is_read:1}:item)}));
    }catch(error){setMessage(error?.message||"Could not update alert status.");}
    finally{setPreferenceBusy(false);}
  }
  async function markAllAlertsRead() {
    setPreferenceBusy(true);
    try{
      const payload=await cloudRequest("/api/reviews?action=alert-events/read",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({all:true})});
      if(!payload)return;
      setSync(current=>({...current,alertEvents:current.alertEvents.map(item=>({...item,is_read:1}))}));
    }catch(error){setMessage(error?.message||"Could not update alert status.");}
    finally{setPreferenceBusy(false);}
  }
  async function saveNotificationPreferences(patch) {
    setPreferenceBusy(true);
    const next={...sync.notificationPreferences,...patch};
    try{
      const payload=await cloudRequest("/api/reviews?action=notification-preferences",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(next)});
      if(!payload)return;
      setSync(current=>({...current,notificationPreferences:payload.preferences||next}));
      setMessage("Browser notification preferences saved.");
    }catch(error){setMessage(error?.message||"Could not save notification preferences.");}
    finally{setPreferenceBusy(false);}
  }
  async function saveEmailPreferences() {
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailDraft.trim())){setEmailSaveState("error");setMessage("Enter a valid email address to save email delivery settings.");return;}
    setEmailSaveState("saving");setPreferenceBusy(true);
    try{
      const payload=await cloudRequest("/api/reviews?action=email-preferences",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:emailDraft.trim(),enabled:emailEnabled,cadence:emailCadence})});
      if(!payload)return;
      setSync(current=>({...current,emailPreferences:{...current.emailPreferences,...(payload.preferences||{}),providerConfigured:!!payload.providerConfigured}}));
      setEmailSaveState("success");
      setMessage(emailEnabled
        ?payload.providerConfigured?"Email alerts enabled. Delivery provider is configured.":"Email preferences saved, but delivery is not active because the email provider is not configured. Your alerts will remain queued."
        :"Email alerts disabled.");
      refreshEmailDeliveryStatus(accountRef.current);
    }catch(error){setEmailSaveState("error");setMessage(error?.message||"Could not save email settings.");}
    finally{setPreferenceBusy(false);}
  }
  async function refreshEmailDeliveryStatus(requestedAccount=accountRef.current) {
    try{
      const payload=await cloudRequest("/api/reviews?action=email-delivery-status",{},requestedAccount);
      if(payload&&accountRef.current===requestedAccount)setSync(current=>({...current,emailPreferences:{...current.emailPreferences,counts:payload.counts||current.emailPreferences?.counts||{},providerConfigured:!!payload.providerConfigured,recentFailures:Array.isArray(payload.recentFailures)?payload.recentFailures:[]}}));
    }catch{}
  }

  async function refreshPushDeliveryStatus(requestedAccount=accountRef.current) {
    try{
      const payload=await cloudRequest("/api/reviews?action=push-delivery-status",{},requestedAccount);
      if(payload&&accountRef.current===requestedAccount)setSync(current=>({...current,pushDeliveryStatus:payload}));
    }catch{}
  }

  async function togglePush() {
    const requestedAccount=accountRef.current;
    if(!requestedAccount)return;
    setPreferenceBusy(true);
    try{
      if(!("serviceWorker" in navigator)||!("PushManager" in window)||!window.isSecureContext)throw new Error("Background push is not supported in this browser context.");
      const registration=await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      if(accountRef.current!==requestedAccount)return;
      let subscription=await registration.pushManager.getSubscription();
      if(accountRef.current!==requestedAccount)return;
      if(subscription&&sync.pushEnabled){
        const payload=await cloudRequest("/api/reviews?action=push-subscription",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({endpoint:subscription.endpoint})},requestedAccount);
        if(!payload)return;
        setSync(current=>({...current,pushEnabled:false}));
        await subscription.unsubscribe();
        setMessage("Background push disabled.");
        refreshPushDeliveryStatus(requestedAccount);
      }else{
        let created=false;
        if(!subscription){
          if(!("Notification" in window))throw new Error("This browser does not support notifications.");
          if(Notification.permission==="denied")throw new Error("Notifications are blocked for this site in your browser settings. Allow them there, then try again.");
          if(await Notification.requestPermission()!=="granted")throw new Error("Browser notification permission was not granted. No push subscription was created.");
          const key=await cloudRequest("/api/reviews?action=push-public-key",{},requestedAccount);
          if(!key)return;
          subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeVapidKey(key.publicKey)});
          created=true;
        }
        try{
          const payload=await cloudRequest("/api/reviews?action=push-subscription",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(subscription.toJSON())},requestedAccount);
          if(!payload){if(created)await subscription.unsubscribe();return;}
        }catch(error){if(created)await subscription.unsubscribe();throw error;}
        setSync(current=>({...current,pushEnabled:true}));
        setMessage("Background push enabled for this wallet.");
        refreshPushDeliveryStatus(requestedAccount);
      }
    }catch(error){setMessage(error?.message||"Could not configure background push.");}
    finally{setPreferenceBusy(false);}
  }

  const button={border:"1px solid var(--line2)",background:sync.authenticated?"color-mix(in srgb,var(--brand) 10%,var(--surface))":"var(--brand)",color:sync.authenticated?"var(--brand)":"var(--brand-contrast, #fff)",fontWeight:750,padding:"8px 11px",borderRadius:3,fontSize:9,cursor:"pointer"};
  const muted={color:"var(--muted)",fontSize:10};
  const panel=<section ref={panelRef} role={compact?"dialog":undefined} aria-modal={compact?"true":undefined} aria-labelledby={compact?"cloud-sync-panel-title":undefined} tabIndex={compact?-1:undefined} style={{...(compact?{position:"relative",width:"min(520px,calc(100vw - 28px))",maxHeight:"calc(100dvh - 104px - env(safe-area-inset-top, 0px))",overflowY:"auto",overscrollBehavior:"contain",touchAction:"pan-y",background:"var(--surface)",border:"1px solid var(--line)",borderRadius:12,padding:14,boxShadow:"0 18px 55px rgba(23,34,53,.16)",marginTop:0}:{border:"1px solid var(--line)",background:"var(--surface)",padding:14,marginTop:12})}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",...(compact?{paddingRight:32}:{})}}>{compact&&<button type="button" data-cloud-sync-close onClick={()=>setExpanded(false)} aria-label="Close Cloud Sync" style={{position:"absolute",top:9,right:12,border:0,background:"transparent",fontSize:20,color:"var(--muted)"}}>×</button>}
      <div><div style={{color:"var(--brand)",fontSize:9,letterSpacing:".14em",fontWeight:750}}>PRIVATE ACCOUNT DATA</div><b id={compact?"cloud-sync-panel-title":undefined} style={{display:"block",marginTop:4,fontSize:12}}>Cloud Sync</b></div>
      <span style={{color:sync.authenticated?"var(--brand)":"var(--muted)",fontSize:9}}>{sync.authenticated?"AUTHENTICATED":"NOT AUTHENTICATED"}</span>
    </div>
    <p style={{...muted,margin:"9px 0"}}>{message}</p>
    {account&&<p style={{...muted,overflowWrap:"anywhere",margin:"6px 0"}}>Active wallet: {account}</p>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginTop:10}}>
      {!sync.authenticated?<button type="button" disabled={busy} onClick={()=>{if(account){consentTriggerRef.current=document.activeElement;setConsent(true);}else openWallet();}} style={{...button,opacity:busy ? 0.6 : 1}}>{busy?"Working…":account?"Enable Cloud Sync":"Connect wallet"}</button>:<>
        <button type="button" disabled={busy} onClick={refresh} style={{...button,opacity:busy ? 0.6 : 1}}>{busy?"Refreshing…":"Refresh Cloud Sync"}</button>
        <button type="button" disabled={busy} onClick={disconnectCloudSync} style={{...button,background:"transparent",color:"var(--amber)",borderColor:"var(--line2)"}}>Disconnect Cloud Sync</button>
      </>}
      {sync.authenticated&&<span style={muted}>{Object.keys(sync.cloudReviews||{}).length} saved notes · {sync.alertEvents?.length||0} alerts · {sync.monitoringStatus?.length||0} automatic checks</span>}
    </div>

    {sync.authenticated&&<details style={{marginTop:14,borderTop:"1px solid var(--line)",paddingTop:10}}>
      <summary style={{cursor:"pointer",color:"var(--brand)",fontSize:10}}>PPC research helper · company updates</summary>
      <div style={{display:"grid",gap:14,marginTop:14}}>
        <section>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
            <b style={{fontSize:10}}>Recent company updates</b>
            {!!sync.alertEvents?.some(item=>!item.is_read)&&<button type="button" disabled={preferenceBusy} onClick={markAllAlertsRead} style={{...button,padding:"5px 8px"}}>Mark all read</button>}
          </div>
          {sync.alertEvents?.length?sync.alertEvents.slice((alertsPage-1)*5,alertsPage*5).map(item=><article key={item.event_key} style={{padding:"9px 0",borderTop:"1px solid var(--line)",opacity:item.is_read?0.65:1}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"start"}}>
              <div style={{display:"flex",alignItems:"center",gap:8}}><AssetIdentity name={watchlist.find(asset=>String(asset.symbol).toUpperCase()===String(item.symbol).toUpperCase())?.name||item.symbol} symbol={item.symbol} logoUrl={watchlist.find(asset=>String(asset.symbol).toUpperCase()===String(item.symbol).toUpperCase())?.icon} size={26}/><b style={{fontSize:11}}>· {item.title}</b></div>
              {!item.is_read&&<button type="button" disabled={preferenceBusy} onClick={()=>markAlertRead(item.event_key)} style={{...button,padding:"4px 7px",flex:"0 0 auto"}}>Mark read</button>}
            </div>
            <small style={muted}>{item.priority||"Company development"} · {item.created_at||item.published_at||"Recent"}</small>
            {item.source_url&&<a href={item.source_url} target="_blank" rel="noreferrer" style={{display:"block",color:"var(--brand)",fontSize:10,marginTop:4}}>Open original source ↗</a>}
          </article>):<p style={muted}>No company updates have been recorded yet.</p>}
          <Pagination total={sync.alertEvents?.length||0} page={alertsPage} pageSize={5} onChange={setAlertsPage}/>
        </section>
        <section>
          <b style={{fontSize:10}}>Companies with automatic updates</b>
          <p style={muted}>Choose which companies PPC should check for new company information.</p>
          {watchlist.length?watchlist.slice((watchlistPage-1)*5,watchlistPage*5).map(item=><label key={item.address} style={{display:"flex",alignItems:"center",gap:9,padding:"6px 0",fontSize:11,color:"var(--text)"}}>
            <input type="checkbox" checked={!!sync.alertSubscriptions?.[String(item.symbol).toUpperCase()]} disabled={preferenceBusy} onChange={event=>toggleAlert(String(item.symbol).toUpperCase(),event.target.checked)} />
            <span style={{minWidth:0,display:"flex",alignItems:"center"}}><AssetIdentity name={item.name||item.symbol} symbol={item.symbol} logoUrl={item.icon} size={26}/></span>
          </label>):<p style={muted}>Add companies in Following to turn on alerts.</p>}
          <Pagination total={watchlist.length} page={watchlistPage} pageSize={5} onChange={setWatchlistPage}/>
        </section>
        <section>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
            <b style={{fontSize:10}}>Automatic check status</b>
            <small style={muted}>Company updates and supported tokens checked every {sync.monitoringIntervalHours||1} hour{(sync.monitoringIntervalHours||1)===1?"":"s"} · Wallet activity on Base checked every {sync.transferMonitoringIntervalMinutes||5} minutes</small>
          </div>
          {sync.monitoringStatus?.length?sync.monitoringStatus.map(item=><article key={item.symbol} style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",padding:"8px 0",borderTop:"1px solid var(--line)"}}>
            <div><AssetIdentity name={watchlist.find(asset=>String(asset.symbol).toUpperCase()===String(item.symbol).toUpperCase())?.name||item.symbol} symbol={item.symbol} logoUrl={watchlist.find(asset=>String(asset.symbol).toUpperCase()===String(item.symbol).toUpperCase())?.icon} size={26}/><small style={{display:"block",...muted}}>{item.last_checked_at?"Company sources checked "+new Date(item.last_checked_at).toLocaleString():"Company check pending"} · {Number(item.items_seen||0)} source items</small><small style={{display:"block",...muted}}>Supported tokens and trading-pool prices: {item.token_status==="success"?"checked":item.token_status==="error"?"error":"pending"}{item.token_last_checked_at?" · "+new Date(item.token_last_checked_at).toLocaleString():""}</small><small style={{display:"block",...muted}}>Wallet activity on Base: {item.transfer_status==="success"?"checked":item.transfer_status==="catching_up"?"catching up":item.transfer_status==="baseline"?"baseline set":item.transfer_status==="not_configured"?"RPC not configured":item.transfer_status==="error"?"error":"pending"}{Number.isSafeInteger(Number(item.transfer_last_scanned_block))&&item.transfer_last_scanned_block!==null?" · through block "+Number(item.transfer_last_scanned_block).toLocaleString():""}{item.transfer_last_checked_at?" · "+new Date(item.transfer_last_checked_at).toLocaleString():""}</small>{item.transfer_error&&<small style={{display:"block",...muted,color:"var(--amber)"}}>{item.transfer_error}</small>}</div>
            <span style={{fontSize:10,fontWeight:700,color:item.status==="success"?"var(--positive, #16805d)":"var(--amber)"}}>{item.status==="success"?"Checked":"Needs review"}</span>
          </article>):<p style={muted}>PPC has not completed its first automatic check for these companies yet.</p>}
        </section>
        <section style={{borderTop:"1px solid var(--line)",paddingTop:12}}>
          <b style={{fontSize:10}}>Notifications on this device</b>
          {["notifyElevated","notifyStandard"].map(key=><label key={key} style={{display:"flex",alignItems:"center",gap:9,padding:"6px 0",fontSize:11,color:"var(--text)"}}>
            <input type="checkbox" checked={!!sync.notificationPreferences?.[key]} disabled={preferenceBusy} onChange={event=>saveNotificationPreferences({[key]:event.target.checked})} />
            {key==="notifyElevated"?"Notify on elevated-priority developments":"Notify on standard-priority developments"}
          </label>)}
          <button type="button" disabled={preferenceBusy} onClick={togglePush} style={{...button,marginTop:7}}>{sync.pushEnabled?"Disable background push":"Enable background push"}</button>
          <small style={muted}>Push queue · Queued {sync.pushDeliveryStatus?.counts?.queued||0} · Retry {sync.pushDeliveryStatus?.counts?.retry||0} · Sent {sync.pushDeliveryStatus?.counts?.sent||0} · Failed {sync.pushDeliveryStatus?.counts?.failed||0} · Expired {sync.pushDeliveryStatus?.counts?.expired||0} · Provider {sync.pushDeliveryStatus?.providerConfigured?"configured":"not configured"}</small>
          {sync.pushDeliveryStatus?.recentFailures?.[0]&&<small role="status" style={{...muted,color:"var(--amber)"}}>Latest push issue: {sync.pushDeliveryStatus.recentFailures[0].error}</small>}
        </section>
        <section style={{borderTop:"1px solid var(--line)",paddingTop:12,display:"grid",gap:8}}>
          <b style={{fontSize:10}}>Email delivery</b>
          <label style={{fontSize:10,color:"var(--muted)"}}>Email address<input type="email" value={emailDraft} onChange={event=>setEmailDraft(event.target.value)} placeholder="name@example.com" style={{display:"block",width:"100%",boxSizing:"border-box",marginTop:5,background:"var(--surface2)",border:"1px solid var(--line2)",color:"var(--text)",padding:9}} /></label>
          <label style={{display:"flex",alignItems:"center",gap:8,fontSize:11,color:"var(--text)"}}><input type="checkbox" checked={emailEnabled} onChange={event=>setEmailEnabled(event.target.checked)} />Enable email alerts</label>
          <label style={{fontSize:10,color:"var(--muted)"}}>Delivery cadence<select value={emailCadence} onChange={event=>setEmailCadence(event.target.value)} style={{display:"block",width:"100%",marginTop:5,background:"var(--surface2)",border:"1px solid var(--line2)",color:"var(--text)",padding:9}}><option value="immediate">Immediate</option><option value="daily">Daily digest</option></select></label>
          <button type="button" disabled={preferenceBusy||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailDraft.trim())} onClick={saveEmailPreferences} style={{...button,justifySelf:"start",background:emailSaveState==="success"?"var(--positive, #287449)":emailSaveState==="error"?"var(--red, #b42318)":emailSaveState==="saving"?"var(--dim)":button.background,borderColor:emailSaveState==="success"?"var(--positive, #287449)":emailSaveState==="error"?"var(--red, #b42318)":button.borderColor,color:emailSaveState==="success"||emailSaveState==="error"?"#fff":button.color}}>{emailSaveState==="saving"?"Saving…":emailSaveState==="success"?"Saved successfully ✓":emailSaveState==="error"?"Save failed — retry":"Save email settings"}</button>
          <small style={muted}>Email queue · Queued {sync.emailPreferences?.counts?.queued||0} · Retry {sync.emailPreferences?.counts?.retry||0} · Sent {sync.emailPreferences?.counts?.sent||0} · Failed {sync.emailPreferences?.counts?.failed||0} · Provider {sync.emailPreferences?.providerConfigured?"configured":"not configured"}</small>
          {sync.emailPreferences?.recentFailures?.[0]&&<small role="status" style={{...muted,color:"var(--amber)"}}>Latest email issue: {sync.emailPreferences.recentFailures[0].error}</small>}
          {!sync.emailPreferences?.providerConfigured&&emailEnabled&&<small role="status" style={{...muted,color:"var(--amber)"}}>Email preferences can be saved, but no email will be delivered until the provider is configured. Nothing is sent by saving this setting.</small>}
        </section>
      </div>
    </details>}

    {consent&&<div role="dialog" aria-modal="true" aria-labelledby="cloud-sync-consent-title" style={{position:"fixed",inset:0,zIndex:10050,background:"rgba(23,34,53,.35)",display:"grid",placeItems:"center",padding:18}}>
      <div style={{maxWidth:520,width:"100%",background:"var(--surface)",border:"1px solid var(--line2)",padding:22,boxShadow:"0 20px 80px rgba(0,0,0,.5)"}}>
        <div style={{color:"var(--brand)",fontSize:9,letterSpacing:".14em"}}>PPC CLOUD SYNC / CONNECT YOUR WALLET</div>
        <h2 id="cloud-sync-consent-title" style={{fontSize:22,margin:"10px 0"}}>Confirm your wallet</h2>
        <p style={{color:"var(--text)",fontSize:12,lineHeight:1.65}}>Your wallet will ask you to approve a one-time message to prove you control this address and turn on private Cloud Sync.</p>
        <div style={{borderTop:"1px solid var(--line)",borderBottom:"1px solid var(--line)",padding:"12px 0",margin:"14px 0",fontSize:11,color:"var(--muted)"}}>
          <p><b style={{color:"var(--text)"}}>What it does:</b> confirms you control this wallet and lets you save selected information privately.</p>
          <p><b style={{color:"var(--text)"}}>What it does not do:</b> no transaction, no network fee, no permission to use tokens and no transfer of funds.</p>
        </div>
        <p style={{color:"var(--amber)",fontSize:10}}>Only continue if your wallet asks you to approve a message. Do not approve a transaction or a request to use your tokens.</p>
        <div style={{display:"flex",justifyContent:"flex-end",gap:8,marginTop:18}}>
          <button type="button" onClick={()=>setConsent(false)} style={{...button,background:"transparent",color:"var(--text)"}}>Cancel</button>
          <button type="button" onClick={signIn} disabled={busy} style={button}>Continue to wallet</button>
        </div>
      </div>
    </div>}
  </section>;
  const modal=compact&&expanded&&typeof document!=="undefined"
    ?createPortal(
      <div
        className="cloudsync-modal-backdrop"
        onMouseDown={event=>{if(event.target===event.currentTarget){setConsent(false);setExpanded(false);}}}
        style={{position:"fixed",inset:0,zIndex:10020,display:"flex",justifyContent:"flex-end",alignItems:"flex-start",paddingTop:"calc(env(safe-area-inset-top, 0px) + 72px)",paddingRight:"max(14px, env(safe-area-inset-right, 14px))",paddingBottom:"max(14px, env(safe-area-inset-bottom, 14px))",paddingLeft:"max(14px, env(safe-area-inset-left, 14px))",overflowY:"auto",background:"rgba(11,18,32,.34)",backdropFilter:"blur(10px)",WebkitBackdropFilter:"blur(10px)"}}
      >{panel}</div>,
      document.body
    )
    :null;
  return <>{compact&&<button ref={triggerRef} type="button" className="cloudsync-trigger" onClick={()=>setExpanded(value=>!value)} aria-label="Open Cloud Sync" aria-expanded={expanded}>☁ <span>Cloud Sync</span></button>}{compact?modal:panel}</>;
}
