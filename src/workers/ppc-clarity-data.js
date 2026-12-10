import { compareTokenRegistrySnapshots, indexMarketPairsByAddress, normalizeTokenRegistrySnapshot } from "../lib/token-registry-monitor.js";
import { normalizeAlchemyAssetTransfer, formatTokenAmount, formatBaseRpcHttpError } from "../lib/base-transfer-monitor.js";
import { validateAssetSubscription } from "../lib/asset-subscription.js";
import { buildDeterministicAgentAnalysis } from "../lib/agent-reasoning.js";
import { runBoundedAgentInvestigation } from "../lib/agent-investigation-loop.js";
import { collectAgentReadOnlyEvidence, collectAgentMonitoringEvidence, collectAgentTransferMonitoringEvidence, collectAgentB20PolicyEvidence } from "../lib/agent-readonly-tools.js";

const VAPID_PUBLIC_KEY="BHgGAPA9zhVb7Re8SVGMocngGN2Hs4rCe1PoKIgX5aG7p4yX3uBhUrZe7tfrgcaCPMyQDmldCFTdLGgLYi4SYcQ";
const enc=new TextEncoder();
const bytes=(s)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((s.length+3)%4)),c=>c.charCodeAt(0));
const b64u=(data)=>{let s="";for(const b of new Uint8Array(data))s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")};
const join=(...parts)=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length}return out};
async function hmac(key,data){const k=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",k,data))}
async function expand(prk,info,length){let t=new Uint8Array(),out=new Uint8Array(),i=1;while(out.length<length){t=await hmac(prk,join(t,info,new Uint8Array([i++])));out=join(out,t)}return out.slice(0,length)}
async function sendWebPush(env,sub,payload){
 const endpoint=new URL(sub.endpoint);if(endpoint.protocol!=="https:")throw new Error("Push endpoint must use HTTPS");
 const ua=bytes(sub.p256dh),auth=bytes(sub.auth);if(ua.length!==65||auth.length!==16)throw new Error("Invalid push encryption keys");
 const pair=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
 const asPub=new Uint8Array(await crypto.subtle.exportKey("raw",pair.publicKey));
 const uaKey=await crypto.subtle.importKey("raw",ua,{name:"ECDH",namedCurve:"P-256"},false,[]);
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:uaKey},pair.privateKey,256));
 const authPrk=await hmac(auth,shared),keyInfo=join(enc.encode("WebPush: info\0"),ua,asPub);
 const ikm=await expand(authPrk,keyInfo,32),salt=crypto.getRandomValues(new Uint8Array(16));
 const prk=await hmac(salt,ikm),cek=await expand(prk,enc.encode("Content-Encoding: aes128gcm\0"),16);
 const nonce=await expand(prk,enc.encode("Content-Encoding: nonce\0"),12);
 const aes=await crypto.subtle.importKey("raw",cek,{name:"AES-GCM"},false,["encrypt"]);
 const plain=join(enc.encode(JSON.stringify(payload)),new Uint8Array([2]));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},aes,plain));
 const body=join(salt,new Uint8Array([0,0,16,0,65]),asPub,cipher);
 const now=Math.floor(Date.now()/1000),aud=endpoint.origin;
 const jwtHead=b64u(enc.encode(JSON.stringify({typ:"JWT",alg:"ES256"})));
 const jwtBody=b64u(enc.encode(JSON.stringify({aud,exp:now+43200,sub:getVapidSubject(env)})));
 const unsigned=jwtHead+"."+jwtBody;
 const signingKey=await crypto.subtle.importKey("pkcs8",bytes(env.PPC_VAPID_PRIVATE_KEY_TEXT),{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
 const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},signingKey,enc.encode(unsigned));
 const token=unsigned+"."+b64u(signature);
 const response=await fetch(sub.endpoint,{method:"POST",headers:{"Authorization":"vapid t="+token+", k="+VAPID_PUBLIC_KEY,"Content-Encoding":"aes128gcm","Content-Type":"application/octet-stream","TTL":"86400","Urgency":"normal"},body,signal:AbortSignal.timeout(10000)});
 if(response.status===404||response.status===410)return {expired:true};
 if(!response.ok)throw new Error("Push service returned HTTP "+response.status);
 return {sent:true};
}

export async function ensurePushQueueTable(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS alert_push_queue (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,event_key TEXT NOT NULL,endpoint TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'queued',attempts INTEGER NOT NULL DEFAULT 0,next_attempt_at TEXT NOT NULL,created_at TEXT NOT NULL,sent_at TEXT,last_error TEXT,UNIQUE(user_id,event_key,endpoint))").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_alert_push_queue_due ON alert_push_queue(status,next_attempt_at,created_at)").run();
}
export async function queuePushNotifications(env,userId,eventKey,payload,createdAt){
 const {results:pushSubs=[]}=await env.DB.prepare("SELECT endpoint FROM alert_push_subscriptions WHERE user_id=?").bind(userId).all();
 for(const pushSub of pushSubs){
  await env.DB.prepare("INSERT OR IGNORE INTO alert_push_queue(id,user_id,event_key,endpoint,payload,status,attempts,next_attempt_at,created_at) VALUES(?,?,?,?,?,'queued',0,?,?)").bind(crypto.randomUUID(),userId,eventKey,pushSub.endpoint,JSON.stringify(payload),createdAt,createdAt).run();
 }
}
function getVapidSubject(env){
 if(!env.PPC_APP_BASE_URL)return null;
 try{
  const url=new URL(env.PPC_APP_BASE_URL);
  if(url.protocol!=="https:"||url.username||url.password)return null;
  return url.origin+"/";
 }catch{return null}
}

export async function deliverQueuedPushes(env){
 if(!env.PPC_VAPID_PRIVATE_KEY_TEXT||!getVapidSubject(env))return;
 const now=new Date().toISOString();
 const {results:due=[]}=await env.DB.prepare("SELECT * FROM alert_push_queue WHERE status IN ('queued','retry') AND next_attempt_at<=? ORDER BY created_at LIMIT 100").bind(now).all();
 for(const item of due){
  const subscription=await env.DB.prepare("SELECT endpoint,p256dh,auth FROM alert_push_subscriptions WHERE user_id=? AND endpoint=?").bind(item.user_id,item.endpoint).first();
  if(!subscription){
   await env.DB.prepare("UPDATE alert_push_queue SET status='cancelled',last_error=? WHERE id=?").bind("Push subscription no longer exists",item.id).run();
   continue;
  }
  try{
   const sent=await sendWebPush(env,subscription,JSON.parse(item.payload));
   if(sent.expired){
    await env.DB.prepare("DELETE FROM alert_push_subscriptions WHERE user_id=? AND endpoint=?").bind(item.user_id,item.endpoint).run();
    await env.DB.prepare("UPDATE alert_push_queue SET status='expired',last_error=? WHERE id=?").bind("Push endpoint returned HTTP 404 or 410",item.id).run();
   }else{
    await env.DB.prepare("UPDATE alert_push_queue SET status='sent',sent_at=?,last_error=NULL WHERE id=?").bind(new Date().toISOString(),item.id).run();
   }
  }catch(error){
   const attempts=Number(item.attempts||0)+1,status=attempts>=5?"failed":"retry";
   const next=new Date(Date.now()+Math.min(86400000,Math.pow(2,attempts)*15*60000)).toISOString();
   await env.DB.prepare("UPDATE alert_push_queue SET status=?,attempts=?,next_attempt_at=?,last_error=? WHERE id=?").bind(status,attempts,next,String(error?.message||error).slice(0,240),item.id).run();
   console.warn("PPC push delivery failed",String(error?.message||error).slice(0,160));
  }
 }
}

async function queueAlertEmail(env,userId,eventKey,symbol,title,priority,sourceUrl,createdAt){
 const pref=await env.DB.prepare("SELECT email,enabled,cadence,last_digest_at FROM alert_email_preferences WHERE user_id=?").bind(userId).first();
 if(!pref||!pref.enabled||!/^\S+@\S+\.\S+$/.test(pref.email||""))return;
 const cadence=pref.cadence==="daily"?"daily":"immediate";
 const due=cadence==="daily"?(pref.last_digest_at?new Date(Date.parse(pref.last_digest_at)+86400000).toISOString():new Date(Date.parse(createdAt)+86400000).toISOString()):createdAt;
 const subject=symbol+" · "+priority;
 const body=title+"\n\n"+(sourceUrl||"")+(sourceUrl?"\n\n":"")+"PPC Portfolio Clarity · "+symbol+" · "+priority;
 await env.DB.prepare("INSERT INTO alert_email_queue(id,user_id,event_key,to_email,subject,body,status,attempts,next_attempt_at,created_at) VALUES(?,?,?,?,?,?,'queued',0,?,?) ON CONFLICT(user_id,event_key) DO NOTHING").bind(crypto.randomUUID(),userId,eventKey,pref.email,subject,body,due,createdAt).run();
}
async function emailDeliveryIdempotencyKey(userId,items){
 const identities=items.map(item=>String(item.id||"")).sort();
 const input=new TextEncoder().encode(String(userId)+"\n"+identities.join("\n"));
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",input));
 const fingerprint=Array.from(digest,value=>value.toString(16).padStart(2,"0")).join("");
 return "ppc-email-"+fingerprint;
}
async function deliverQueuedEmails(env){
 if(!env.RESEND_API_KEY||!env.PPC_EMAIL_FROM)return;
 const now=new Date().toISOString();
 const {results:due=[]}=await env.DB.prepare("SELECT * FROM alert_email_queue WHERE status IN ('queued','retry') AND next_attempt_at<=? ORDER BY user_id,created_at LIMIT 100").bind(now).all();
 const groups=new Map();for(const item of due){if(!groups.has(item.user_id))groups.set(item.user_id,[]);groups.get(item.user_id).push(item)}
 for(const [userId,items] of groups){
  const pref=await env.DB.prepare("SELECT email,enabled,cadence FROM alert_email_preferences WHERE user_id=?").bind(userId).first();
  if(!pref?.enabled||!pref.email){
   for(const item of items)await env.DB.prepare("UPDATE alert_email_queue SET status='cancelled',last_error=? WHERE id=?").bind("Email notifications are disabled or no longer configured",item.id).run();
   continue;
  }
  const eligible=[];
  for(const item of items){
   if(String(item.to_email||"").toLowerCase()!==String(pref.email).toLowerCase())await env.DB.prepare("UPDATE alert_email_queue SET status='cancelled',last_error=? WHERE id=?").bind("Email destination changed after this alert was queued",item.id).run();
   else eligible.push(item);
  }
  if(!eligible.length)continue;
  const daily=pref.cadence==="daily";
  const batches=daily?[eligible]:eligible.map(x=>[x]);
  for(const batch of batches){
   const stableBatch=[...batch].sort((a,b)=>String(a.created_at||"").localeCompare(String(b.created_at||""))||String(a.id||"").localeCompare(String(b.id||"")));
   const first=stableBatch[0],body=daily?stableBatch.map(x=>"• "+x.subject+"\n"+x.body).join("\n\n────────────\n\n"):first.body,subject=daily?"PPC daily company-development digest":first.subject;
   try{
    const idempotencyKey=await emailDeliveryIdempotencyKey(userId,stableBatch);
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":idempotencyKey},body:JSON.stringify({from:env.PPC_EMAIL_FROM,to:[first.to_email],subject,text:body}),signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error("Resend HTTP "+response.status+": "+(await response.text()).slice(0,180));
    const sentAt=new Date().toISOString();for(const item of stableBatch)await env.DB.prepare("UPDATE alert_email_queue SET status='sent',sent_at=?,last_error=NULL WHERE id=?").bind(sentAt,item.id).run();
    if(daily)await env.DB.prepare("UPDATE alert_email_preferences SET last_digest_at=? WHERE user_id=?").bind(sentAt,userId).run();
   }catch(error){for(const item of stableBatch){const attempts=Number(item.attempts||0)+1,status=attempts>=5?"failed":"retry",next=new Date(Date.now()+Math.min(86400000,Math.pow(2,attempts)*15*60000)).toISOString();await env.DB.prepare("UPDATE alert_email_queue SET status=?,attempts=?,next_attempt_at=?,last_error=? WHERE id=?").bind(status,attempts,next,String(error?.message||error).slice(0,240),item.id).run()}}
  }
 }
}

async function ensureAlertSubscriptionAddressColumn(env){
 try{await env.DB.prepare("ALTER TABLE alert_subscriptions ADD COLUMN token_address TEXT").run()}catch{}
}
async function ensureTokenMonitoringTable(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS token_monitoring_state (address TEXT PRIMARY KEY,symbol TEXT NOT NULL,total_supply TEXT,paused_features TEXT NOT NULL DEFAULT '[]',nav_price TEXT,nav_updated_at TEXT,multiplier TEXT,decimals INTEGER,market_price_usd TEXT,liquidity_usd TEXT,market_observed_at TEXT,last_checked_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'success',error TEXT)").run();
 try{await env.DB.prepare("ALTER TABLE token_monitoring_state ADD COLUMN decimals INTEGER").run()}catch{}
}
async function publishScheduledAlert(env,subscription,symbol,eventKey,eventType,title,sourceUrl,publishedAt,priority,createdAt){
 if(subscription.minPriority==="elevated"&&priority!=="Elevated review focus")return;
 if(priority==="Elevated review focus"&&!subscription.notifyElevated)return;
 if(priority!=="Elevated review focus"&&!subscription.notifyStandard)return;
 const inserted=await env.DB.prepare("INSERT INTO alert_events(id,user_id,symbol,event_key,event_type,title,source_url,published_at,priority,created_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,event_key) DO NOTHING").bind(crypto.randomUUID(),subscription.userId,symbol,eventKey,eventType,title,sourceUrl,publishedAt,priority,createdAt).run();
 if(Number(inserted.meta?.changes||0)>0){
  await queuePushNotifications(env,subscription.userId,eventKey,{title:symbol+" · "+priority,body:String(title).slice(0,180),url:"/intelligence?tab=research&q="+encodeURIComponent(symbol)},createdAt);
  await queueAlertEmail(env,subscription.userId,eventKey,symbol,String(title).slice(0,400),priority,String(sourceUrl||"").slice(0,1000),createdAt);
 }
}
async function eventKeyFor(prefix,value){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(value)));
 return prefix+"-"+Array.from(new Uint8Array(digest).slice(0,16),b=>b.toString(16).padStart(2,"0")).join("");
}
async function monitorTokenRegistry(env,base,symbols,bySymbol,checkedAt){
 await ensureTokenMonitoringTable(env);
 const response=await fetch(base+"/api/assets",{headers:{"accept":"application/json"},cf:{cacheTtl:0}});
 if(!response.ok)throw new Error("Token registry returned HTTP "+response.status);
 const payload=await response.json();
 if(payload.paginationComplete!==true)throw new Error("Token registry pagination is incomplete; transfer monitoring is paused");
 const tokens=Array.isArray(payload.tokens)?payload.tokens:Array.isArray(payload.assets)?payload.assets:[];
 const tokensBySymbol=new Map();
 for(const token of tokens){
  const symbol=String(token.symbol||"").toUpperCase();
  if(!symbol)continue;
  if(!tokensBySymbol.has(symbol))tokensBySymbol.set(symbol,[]);
  tokensBySymbol.get(symbol).push(token);
 }
 const tracked=symbols.map(symbol=>{
  const matches=tokensBySymbol.get(symbol)||[];
  return matches.length===1?matches[0]:null;
 }).filter(token=>token&&/^0x[a-fA-F0-9]{40}$/.test(String(token.address||token.contract_address||"")));
 const ambiguous=symbols.filter(symbol=>(tokensBySymbol.get(symbol)||[]).length>1);
 if(ambiguous.length)console.warn("PPC token monitoring skipped ambiguous registry tickers",ambiguous.join(","));
 const marketByAddress=new Map();
 for(let index=0;index<tracked.length;index+=30){
  const batch=tracked.slice(index,index+30),addresses=batch.map(token=>String(token.address||token.contract_address).toLowerCase());
  try{
   const marketResponse=await fetch(base+"/api/market?addresses="+encodeURIComponent(addresses.join(",")),{headers:{"accept":"application/json"},cf:{cacheTtl:0}});
   if(!marketResponse.ok)throw new Error("Market observations returned HTTP "+marketResponse.status);
   const marketPayload=await marketResponse.json();
   const indexedPairs=indexMarketPairsByAddress(marketPayload.pairs,marketPayload.fetchedAt);
   for(const [address,pair] of indexedPairs){
    const existing=marketByAddress.get(address);
    if(!existing||Number(pair.liquidityUsd||0)>Number(existing.liquidityUsd||0))marketByAddress.set(address,pair);
   }
  }catch(error){console.warn("PPC token market observation failed",String(error?.message||error).slice(0,160))}
 }
 for(const token of tracked){
  const address=String(token.address||token.contract_address).toLowerCase();
  const symbol=String(token.symbol||"").toUpperCase();
  const current=normalizeTokenRegistrySnapshot({...token,address},marketByAddress.get(address),checkedAt);
  const previous=await env.DB.prepare("SELECT * FROM token_monitoring_state WHERE address=?").bind(address).first();
  const previousSnapshot=previous?{
   totalSupply:previous.total_supply,
   pausedFeatures:previous.paused_features,
   navPrice:previous.nav_price,
   multiplier:previous.multiplier,
   marketPriceUsd:previous.market_price_usd,
   liquidityUsd:previous.liquidity_usd,
  }:null;
  const changes=compareTokenRegistrySnapshots(previousSnapshot,current);
  await env.DB.prepare("INSERT INTO token_monitoring_state(address,symbol,total_supply,paused_features,nav_price,nav_updated_at,multiplier,decimals,market_price_usd,liquidity_usd,market_observed_at,last_checked_at,status,error) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'success',NULL) ON CONFLICT(address) DO UPDATE SET symbol=excluded.symbol,total_supply=COALESCE(excluded.total_supply,token_monitoring_state.total_supply),paused_features=CASE WHEN excluded.paused_features='null' THEN token_monitoring_state.paused_features ELSE excluded.paused_features END,nav_price=COALESCE(excluded.nav_price,token_monitoring_state.nav_price),nav_updated_at=COALESCE(excluded.nav_updated_at,token_monitoring_state.nav_updated_at),multiplier=COALESCE(excluded.multiplier,token_monitoring_state.multiplier),decimals=COALESCE(excluded.decimals,token_monitoring_state.decimals),market_price_usd=COALESCE(excluded.market_price_usd,token_monitoring_state.market_price_usd),liquidity_usd=COALESCE(excluded.liquidity_usd,token_monitoring_state.liquidity_usd),market_observed_at=COALESCE(excluded.market_observed_at,token_monitoring_state.market_observed_at),last_checked_at=excluded.last_checked_at,status='success',error=NULL")
   .bind(address,symbol,current.totalSupply,JSON.stringify(current.pausedFeatures),current.navPrice,current.navUpdatedAt,current.multiplier,token.decimals!==null&&token.decimals!==undefined&&token.decimals!==''&&Number.isInteger(Number(token.decimals))&&Number(token.decimals)>=0&&Number(token.decimals)<=36?Number(token.decimals):null,current.marketPriceUsd,current.liquidityUsd,current.marketObservedAt,checkedAt).run();
  for(const change of changes){
   const eventKey=await eventKeyFor("token",address+":"+change.type+":"+change.oldValue+":"+change.newValue+":"+checkedAt);
   const sourceUrl=change.type.startsWith("DEX")?"https://api.dexscreener.com/latest/dex/tokens/"+address:"https://api.coinbase.com/v1/tokenized-stocks";
   for(const subscription of bySymbol.get(symbol)||[]){
    if(subscription.tokenAddress&&subscription.tokenAddress!==address)continue;
    await publishScheduledAlert(env,subscription,symbol,eventKey,change.type,change.title,sourceUrl,current.navUpdatedAt||current.marketObservedAt||checkedAt,change.priority,checkedAt);
   }
  }
 }
}
async function ensureBaseTransferTables(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS token_transfer_monitor_state (address TEXT PRIMARY KEY,symbol TEXT NOT NULL,last_scanned_block INTEGER NOT NULL DEFAULT 0,last_checked_at TEXT,status TEXT NOT NULL DEFAULT 'not_configured',error TEXT)").run();
 const {results:columns=[]}=await env.DB.prepare("PRAGMA table_info(token_transfer_monitor_state)").all();
 const existing=new Set(columns.map(column=>column.name));
 for(const [name,type] of [["pending_from_block","INTEGER"],["pending_to_block","INTEGER"],["page_key","TEXT"],["page_key_updated_at","TEXT"]]){
  if(!existing.has(name))await env.DB.prepare("ALTER TABLE token_transfer_monitor_state ADD COLUMN "+name+" "+type).run();
 }
}
async function baseRpcRequest(endpoint,method,params=[]){
 let url;
 try{url=new URL(endpoint)}catch{throw new Error("BASE_RPC_URL is not a valid URL")}
 if(url.protocol!=="https:"||url.username||url.password)throw new Error("BASE_RPC_URL must be HTTPS and must not embed credentials");
 const response=await fetch(url.toString(),{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.timeout(10000)});
 const responseText=await response.text();
 let payload=null;
 try{payload=JSON.parse(responseText)}catch{}
 if(!response.ok)throw new Error(formatBaseRpcHttpError(method,response.status,responseText));
 if(!payload||typeof payload!=="object")throw new Error("Base RPC "+method+" returned invalid JSON");
 if(payload.error)throw new Error("Base RPC "+method+" failed: "+String(payload.error.message||"unknown RPC error").replace(/https?:\/\/[^\s"'<>]+/gi,"[redacted URL]").replace(/\b[A-Za-z0-9_-]{24,}\b/g,"[redacted token]").slice(0,160));
 return payload.result;
}
async function setTransferMonitorState(env,address,symbol,lastBlock,checkedAt,status,error=null){
 await env.DB.prepare("INSERT INTO token_transfer_monitor_state(address,symbol,last_scanned_block,last_checked_at,status,error) VALUES(?,?,?,?,?,?) ON CONFLICT(address) DO UPDATE SET symbol=excluded.symbol,last_scanned_block=excluded.last_scanned_block,last_checked_at=excluded.last_checked_at,status=excluded.status,error=excluded.error")
  .bind(address,symbol,lastBlock,checkedAt,status,error).run();
}
async function monitorBaseTransfers(env,symbols,bySymbol,checkedAt,maxPages=5){
 await ensureBaseTransferTables(env);
 if(!symbols.length)return;
 const tracked=[];
 const freshnessCutoff=Date.parse(checkedAt)-2*60*60*1000;
 for(const symbol of symbols){
  const {results=[]}=await env.DB.prepare("SELECT address,decimals,last_checked_at FROM token_monitoring_state WHERE symbol=? AND status='success'").bind(symbol).all();
  const fresh=results.filter(row=>Date.parse(row.last_checked_at||"")>=freshnessCutoff);
  const addresses=[...new Set(fresh.map(row=>String(row.address||"").toLowerCase()).filter(address=>/^0x[a-f0-9]{40}$/.test(address)))];
  if(addresses.length!==1){
   if(addresses.length>1)console.warn("PPC Base transfer monitoring skipped ambiguous token identity",symbol);
   continue;
  }
  const address=addresses[0];
  const subscriptions=(bySymbol.get(symbol)||[]).filter(item=>item.tokenAddress===address);
  const walletSubscriptions=new Map(subscriptions.map(item=>[String(item.userId||"").toLowerCase(),item]));
  const wallets=[...walletSubscriptions.keys()].filter(wallet=>/^0x[a-f0-9]{40}$/.test(wallet));
  if(!wallets.length)continue;
  const state=await env.DB.prepare("SELECT last_scanned_block,last_checked_at,status,pending_from_block,pending_to_block,page_key,page_key_updated_at FROM token_transfer_monitor_state WHERE address=?").bind(address).first();
  tracked.push({
   address,symbol,
   decimals:fresh.find(row=>String(row.address||"").toLowerCase()===address)?.decimals??null,
   wallets:new Set(wallets),
   walletSubscriptions,
   state,
  });
 }
 if(!env.BASE_RPC_URL){
  for(const token of tracked){
   await setTransferMonitorState(env,token.address,token.symbol,Number(token.state?.last_scanned_block)||0,checkedAt,"not_configured","BASE_RPC_URL is not configured");
  }
  return;
 }
 if(!tracked.length)return;
 try{
  const chainId=Number(BigInt(await baseRpcRequest(env.BASE_RPC_URL,"eth_chainId",[])));
  if(chainId!==8453)throw new Error("Configured Base RPC endpoint returned chain ID "+chainId+", expected 8453");
  const head=Number(BigInt(await baseRpcRequest(env.BASE_RPC_URL,"eth_blockNumber",[])));
  if(!Number.isSafeInteger(head)||head<0)throw new Error("Base RPC returned an invalid block height");
  const safeHead=Math.max(0,head-1500);
  const pageBudget=Math.max(1,Math.min(5,Number.isSafeInteger(maxPages)?maxPages:5));
  tracked.sort((a,b)=>Date.parse(a.state?.last_checked_at||"1970-01-01T00:00:00.000Z")-Date.parse(b.state?.last_checked_at||"1970-01-01T00:00:00.000Z"));
  let pageCalls=0;
  for(let index=0;index<tracked.length&&pageCalls<pageBudget;index++){
   const token=tracked[index];
   const remainingTokens=tracked.length-index;
   const tokenPageBudget=Math.min(5,Math.max(1,Math.floor((pageBudget-pageCalls)/remainingTokens)));
   const state=token.state;
   if(!state||((state.status==="not_configured"||state.status==="error")&&Number(state.last_scanned_block)===0)){
    await setTransferMonitorState(env,token.address,token.symbol,head,checkedAt,"baseline",null);
    continue;
   }
   const cursor=Number(state.last_scanned_block);
   if(!Number.isSafeInteger(cursor)||cursor<0)throw new Error("Stored Base transfer cursor is invalid for "+token.symbol);
   const pendingUpdatedAt=Date.parse(state.page_key_updated_at||"");
   const pendingExpired=Boolean(state.page_key)&&(
    state.pending_from_block===null||state.pending_from_block===undefined||
    state.pending_to_block===null||state.pending_to_block===undefined||
    !Number.isFinite(pendingUpdatedAt)||Date.now()-pendingUpdatedAt>8*60*1000
   );
   if(pendingExpired){
    await env.DB.prepare("UPDATE token_transfer_monitor_state SET pending_from_block=NULL,pending_to_block=NULL,page_key=NULL,page_key_updated_at=NULL WHERE address=?").bind(token.address).run();
   }
   const scanFrom=state.page_key&&!pendingExpired?Number(state.pending_from_block):cursor+1;
   const scanTo=state.page_key&&!pendingExpired?Number(state.pending_to_block):Math.min(safeHead,cursor+3000);
   let pageKey=state.page_key&&!pendingExpired?String(state.page_key):null;
   if(!Number.isSafeInteger(scanFrom)||!Number.isSafeInteger(scanTo)||scanFrom<0||scanTo<scanFrom){
    await setTransferMonitorState(env,token.address,token.symbol,cursor,checkedAt,"error","Stored Alchemy transfer pagination state is invalid");
    continue;
   }
   if(scanFrom>safeHead||scanFrom>scanTo)continue;
   try{
    let completed=false;
    for(let page=0;page<tokenPageBudget&&pageCalls<pageBudget;page++){
     const params={
      fromBlock:"0x"+scanFrom.toString(16),
      toBlock:"0x"+scanTo.toString(16),
      contractAddresses:[token.address],
      category:["erc20"],
      excludeZeroValue:false,
      maxCount:"0x64",
      ...(pageKey?{pageKey}:{}),
     };
     pageCalls++;
     const result=await baseRpcRequest(env.BASE_RPC_URL,"alchemy_getAssetTransfers",[params]);
     if(!result||!Array.isArray(result.transfers))throw new Error("Alchemy Transfers API returned malformed transfer data");
     for(const transfer of result.transfers){
      const decoded=normalizeAlchemyAssetTransfer(transfer,{tokenAddress:token.address,fromBlock:scanFrom,toBlock:scanTo});
      if(decoded.amountRaw==="0")continue;
      const involved=[decoded.from,decoded.to].filter((wallet,index,list)=>token.wallets.has(wallet)&&list.indexOf(wallet)===index);
      for(const wallet of involved){
       const subscription=token.walletSubscriptions.get(wallet);
       if(!subscription)continue;
       const direction=decoded.from===wallet&&decoded.to===wallet?"moved tokens within":decoded.from===wallet?"sent":"received";
       const amount=formatTokenAmount(decoded.amountRaw,token.decimals!==null&&token.decimals!==undefined&&token.decimals!==""&&Number.isInteger(Number(token.decimals))&&Number(token.decimals)>=0&&Number(token.decimals)<=36?Number(token.decimals):null);
       const title="Base recorded a token transfer involving your monitored wallet: "+direction+" "+amount+" "+token.symbol+". This is a transfer event, not proof of a buy or sell.";
       const eventKey=await eventKeyFor("base-transfer",token.address+":"+decoded.transactionHash+":"+decoded.logIndex+":"+wallet);
       await publishScheduledAlert(env,subscription,token.symbol,eventKey,"Base token transfer",title,"https://basescan.org/tx/"+decoded.transactionHash,null,"Standard review",checkedAt);
      }
     }
     pageKey=String(result.pageKey||"")||null;
     if(pageKey){
      await env.DB.prepare("UPDATE token_transfer_monitor_state SET pending_from_block=?,pending_to_block=?,page_key=?,page_key_updated_at=? WHERE address=?").bind(scanFrom,scanTo,pageKey,checkedAt,token.address).run();
      await setTransferMonitorState(env,token.address,token.symbol,cursor,checkedAt,"catching_up",null);
     }else{
      await setTransferMonitorState(env,token.address,token.symbol,scanTo,checkedAt,scanTo<safeHead?"catching_up":"success",null);
      await env.DB.prepare("UPDATE token_transfer_monitor_state SET pending_from_block=NULL,pending_to_block=NULL,page_key=NULL,page_key_updated_at=NULL WHERE address=?").bind(token.address).run();
      completed=true;
      break;
     }
    }
    if(!completed&&pageKey){
     await setTransferMonitorState(env,token.address,token.symbol,cursor,checkedAt,"catching_up",null);
    }
   }catch(error){
    await setTransferMonitorState(env,token.address,token.symbol,cursor,checkedAt,"error",String(error?.message||error).slice(0,240));
    console.warn("PPC Base transfer scan failed",token.symbol,String(error?.message||error).slice(0,180));
   }
  }
 }catch(error){
  const message=String(error?.message||error).slice(0,240);
  for(const token of tracked){
   await setTransferMonitorState(env,token.address,token.symbol,Number(token.state?.last_scanned_block)||0,checkedAt,"error",message);
  }
  console.warn("PPC Base transfer monitoring unavailable",message);
 }
}



export default {
 async fetch(request, env) {
  const headers={"content-type":"application/json","cache-control":"no-store"};
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(request.headers.get("x-ppc-service")!==env.PPC_SERVICE_SECRET) return json({error:"Unauthorized"},401);
  const url=new URL(request.url), path=url.pathname;
  try {
   if(path==="/agent-analysis"&&request.method==="POST"){
    const length=Number(request.headers.get("content-length")||0);
    if(length>24000)return json({status:"unavailable",mode:"deterministic_fallback",reason:"Evidence payload is too large"},413);
    const raw=await request.text();
    if(new TextEncoder().encode(raw).byteLength>24000)return json({status:"unavailable",mode:"deterministic_fallback",reason:"Evidence payload is too large"},413);
    let d;
    try{d=JSON.parse(raw);}catch{return json({status:"unavailable",mode:"deterministic_fallback",reason:"Evidence payload is invalid"},400);}
    const asset={
     name:String(d.asset?.name||"").slice(0,100),
     symbol:String(d.asset?.symbol||"").slice(0,20),
     contractAddress:String(d.asset?.contractAddress||"").slice(0,42),
     chainId:Number(d.asset?.chainId)
    };
    if(!Number.isInteger(asset.chainId)||asset.chainId!==8453||!/^0x[0-9a-f]{40}$/i.test(asset.contractAddress))return json({status:"unavailable",mode:"deterministic_fallback",reason:"AI interpretation requires an exact Base asset contract"},400);
    const evidence=Array.isArray(d.evidence)?d.evidence.slice(0,12):[];
    const portfolio={positions:(Array.isArray(d.portfolio?.positions)?d.portfolio.positions:[]).slice(0,20).map(item=>({symbol:String(item?.symbol||"").trim().toUpperCase(),name:String(item?.name||"").trim().slice(0,100),contractAddress:/^0x[0-9a-f]{40}$/i.test(String(item?.contractAddress||""))?String(item.contractAddress).toLowerCase():"",chainId:item?.chainId===8453?8453:null})).filter(item=>/^[A-Z0-9.]{1,12}$/.test(item.symbol)&&item.contractAddress&&item.chainId===8453)};
    const allowedEvidence=evidence.map(item=>({
     id:String(item?.id||"").slice(0,40),
     kind:String(item?.kind||"source").slice(0,40),
     title:String(item?.title||"").slice(0,240),
     source:String(item?.source||item?.publisher||"").slice(0,100),
     publishedAt:String(item?.publishedAt||"").slice(0,60),
     url:String(item?.url||"").slice(0,500),
     excerpt:String(item?.excerpt||item?.description||"").slice(0,1400)
    }));
    const freeTierConfirmed=env.PPC_AI_FREE_TIER_CONFIRMED==="true";
    const featureEnabled=env.PPC_AI_ENABLED==="true";
    const bindingAvailable=Boolean(env.AI&&typeof env.AI.run==="function");
    const aiGateBlockers=[...(!featureEnabled?["PPC_AI_ENABLED flag"]:[]),...(!freeTierConfirmed?["PPC_AI_FREE_TIER_CONFIRMED flag"]:[]),...(!bindingAvailable?["Workers AI binding"]:[])];
    const aiGate={
     status:aiGateBlockers.length?"blocked":"ready",
     featureEnabled,
     freeTierConfirmed,
     bindingAvailable,
     blockers:aiGateBlockers,
     message:aiGateBlockers.length?"Workers AI is blocked in this preview. Missing configuration: "+aiGateBlockers.join(", ")+".":"Workers AI is configured behind the free-tier-only request budget."
    };
    const aiEnabled=featureEnabled&&freeTierConfirmed&&bindingAvailable;
    let toolRun=null,monitoringRun=null,transferMonitoringRun=null,b20PolicyRun=null;
    let verifiedPortfolio={positions:[]};
    let enrichedEvidence=allowedEvidence.slice(0,12);
    let readOnlyTools={registry:"not_run",market:"not_run",monitoring:"not_run",transferMonitoring:"not_run",b20Policy:"not_run"};
    if(!aiEnabled||allowedEvidence.length===0){
     toolRun=await collectAgentReadOnlyEvidence({asset,portfolio});
     verifiedPortfolio={positions:toolRun.verifiedPortfolio||[]};
     monitoringRun=await collectAgentMonitoringEvidence({db:env.DB,asset});
     transferMonitoringRun=await collectAgentTransferMonitoringEvidence({db:env.DB,asset});
     b20PolicyRun={evidence:[],status:"skipped_registry_unavailable",retrievedAt:new Date().toISOString()};
     if(toolRun.tools.registry==="success"){
      if(env.BASE_RPC_URL){
       let chainCheck;
       const provider={call:async({to,data})=>{
        if(!chainCheck)chainCheck=baseRpcRequest(env.BASE_RPC_URL,"eth_chainId",[]).then(value=>{
         if(Number(BigInt(value))!==8453)throw new Error("Configured RPC is not Base");
        });
        await chainCheck;
        return baseRpcRequest(env.BASE_RPC_URL,"eth_call",[{to,data},"latest"]);
       }};
       b20PolicyRun=await collectAgentB20PolicyEvidence({asset,provider});
      }else{
       b20PolicyRun=await collectAgentB20PolicyEvidence({asset});
      }
     }
     const toolEvidence=[...toolRun.evidence,...monitoringRun.evidence,...transferMonitoringRun.evidence,...b20PolicyRun.evidence];
     enrichedEvidence=[...allowedEvidence.slice(0,Math.max(0,12-toolEvidence.length)),...toolEvidence].slice(0,12);
     readOnlyTools={...toolRun.tools,monitoring:monitoringRun.status,transferMonitoring:transferMonitoringRun.status,b20Policy:b20PolicyRun.status};
     const analysis=buildDeterministicAgentAnalysis({asset,evidence:enrichedEvidence,portfolio:verifiedPortfolio});
     if(!analysis)return json({status:"insufficient_evidence",mode:"deterministic",analysis:null,evidenceCount:0,readOnlyTools,toolsRetrievedAt:toolRun.retrievedAt});
     return json({
      status:"complete",mode:"deterministic",analysis,
      reason:"AI inference is disabled; deterministic evidence synthesis was used.",
      evidence:enrichedEvidence,evidenceCount:enrichedEvidence.length,
      readOnlyTools,aiGate,toolsRetrievedAt:toolRun.retrievedAt,monitoringRetrievedAt:monitoringRun.retrievedAt,transferMonitoringRetrievedAt:transferMonitoringRun.retrievedAt,b20PolicyRetrievedAt:b20PolicyRun.retrievedAt
     });
    }
    // Workers Free enforces the hard 10,000-Neuron daily ceiling; over-limit inference fails closed at the platform. No D1 usage ledger or paid fallback is used.
    let registryMarketPromise=null,monitoringPromise=null,transferPromise=null,policyPromise=null;
    const getRegistryMarket=()=>registryMarketPromise||(registryMarketPromise=collectAgentReadOnlyEvidence({asset,portfolio}));
    const getMonitoring=()=>monitoringPromise||(monitoringPromise=collectAgentMonitoringEvidence({db:env.DB,asset}));
    const getTransfer=()=>transferPromise||(transferPromise=collectAgentTransferMonitoringEvidence({db:env.DB,asset}));
    const getPolicy=async()=>{
     if(!policyPromise)policyPromise=(async()=>{
      const registry=await getRegistryMarket();
      verifiedPortfolio.positions=registry.verifiedPortfolio||[];
      if(registry.tools.registry!=="success")return {evidence:[],status:"skipped_registry_unavailable",retrievedAt:new Date().toISOString()};
      if(!env.BASE_RPC_URL)return collectAgentB20PolicyEvidence({asset});
      let chainCheck;
      const provider={call:async({to,data})=>{
       if(!chainCheck)chainCheck=baseRpcRequest(env.BASE_RPC_URL,"eth_chainId",[]).then(value=>{
        if(Number(BigInt(value))!==8453)throw new Error("Configured RPC is not Base");
       });
       await chainCheck;
       return baseRpcRequest(env.BASE_RPC_URL,"eth_call",[{to,data},"latest"]);
      }};
      return collectAgentB20PolicyEvidence({asset,provider});
     })();
     return policyPromise;
    };
    const investigation=await runBoundedAgentInvestigation({
     ai:env.AI,
     model:"@cf/zai-org/glm-4.7-flash",
     asset,
     initialEvidence:allowedEvidence,
     portfolio:verifiedPortfolio,
     maxSteps:2,
     maxTokens:650,
     tools:{
      inspect_registry:async()=>{const result=await getRegistryMarket();verifiedPortfolio.positions=result.verifiedPortfolio||[];return {status:result.tools.registry,evidence:result.evidence.filter(item=>item.kind==="issuer_registry")};},
      inspect_market:async()=>{const result=await getRegistryMarket();verifiedPortfolio.positions=result.verifiedPortfolio||[];return {status:result.tools.market,evidence:result.evidence.filter(item=>item.kind==="market_observation")};},
      inspect_issuer_monitor:async()=>{const result=await getMonitoring();return {status:result.status,evidence:result.evidence};},
      inspect_transfer_monitor:async()=>{const result=await getTransfer();return {status:result.status,evidence:result.evidence};},
      inspect_token_policy:async()=>{const result=await getPolicy();return {status:result.status,evidence:result.evidence};}
     }
    });
    if(investigation.status!=="complete"){
     [toolRun,monitoringRun,transferMonitoringRun,b20PolicyRun]=await Promise.all([getRegistryMarket(),getMonitoring(),getTransfer(),getPolicy()]);
     verifiedPortfolio={positions:toolRun.verifiedPortfolio||[]};
     const toolEvidence=[...toolRun.evidence,...monitoringRun.evidence,...transferMonitoringRun.evidence,...b20PolicyRun.evidence];
     enrichedEvidence=[...allowedEvidence.slice(0,Math.max(0,12-toolEvidence.length)),...toolEvidence].slice(0,12);
     readOnlyTools={...toolRun.tools,monitoring:monitoringRun.status,transferMonitoring:transferMonitoringRun.status,b20Policy:b20PolicyRun.status};
     const fallback=buildDeterministicAgentAnalysis({asset,evidence:enrichedEvidence,portfolio:verifiedPortfolio});
     const freeQuotaExhausted=/3036|daily free allocation|neuron.*limit|quota/i.test(String(investigation.reason||""));
     return json({
      status:fallback?"complete":"insufficient_evidence",mode:"deterministic",analysis:fallback,
      aiRuntimeStatus:freeQuotaExhausted?"free_quota_exhausted":"fallback",
      reason:freeQuotaExhausted?"Workers Free AI daily allocation is exhausted. No paid fallback was attempted; deterministic source synthesis is shown.":"The bounded AI investigation did not produce a validated evidence-backed assessment; deterministic source synthesis is shown.",
      evidence:enrichedEvidence,evidenceCount:enrichedEvidence.length,
      investigation:{status:investigation.status,mode:investigation.mode,steps:investigation.steps,reason:investigation.reason},
      readOnlyTools,toolsRetrievedAt:toolRun.retrievedAt,monitoringRetrievedAt:monitoringRun.retrievedAt,transferMonitoringRetrievedAt:transferMonitoringRun.retrievedAt,b20PolicyRetrievedAt:b20PolicyRun.retrievedAt
     },fallback?200:503);
    }
    readOnlyTools={registry:"not_requested",market:"not_requested",monitoring:"not_requested",transferMonitoring:"not_requested",b20Policy:"not_requested"};
    for(const step of investigation.steps){if(step.tool==="inspect_registry")readOnlyTools.registry=step.status;if(step.tool==="inspect_market")readOnlyTools.market=step.status;if(step.tool==="inspect_issuer_monitor")readOnlyTools.monitoring=step.status;if(step.tool==="inspect_transfer_monitor")readOnlyTools.transferMonitoring=step.status;if(step.tool==="inspect_token_policy")readOnlyTools.b20Policy=step.status;}
    const structuredBase=buildDeterministicAgentAnalysis({asset,evidence:investigation.evidence,portfolio:verifiedPortfolio});
    const recommendationLabels={monitor:"Keep monitoring for a material change",investigate:"Investigate the original sources further",human_review:"Request a human review before acting"};
    const nextStep=investigation.analysis.nextStep;
    const uncertainties=investigation.analysis.uncertainties;
    const supportingEvidenceIds=[...new Set(investigation.analysis.findings.flatMap(item=>item.evidenceIds))];
    const analysis={
     ...(structuredBase||{}),
     summary:investigation.analysis.summary,
     whatChanged:investigation.analysis.findings.map(item=>item.claim).join(" "),
     whyItMatters:investigation.analysis.whyItMatters||investigation.analysis.recommendationRationale||"Review the cited evidence and uncertainty before deciding what to do.",
     affectedPositions:investigation.analysis.affectedPositions.length?investigation.analysis.affectedPositions:(structuredBase?.affectedPositions||[]),
     supportingEvidenceIds,
     contraryEvidenceIds:investigation.analysis.contraryEvidenceIds,
     uncertainties,
     invalidationConditions:investigation.analysis.invalidationConditions,
     nextStep,
     recommendation:{
      ...(structuredBase?.recommendation||{}),
      action:nextStep,
      label:recommendationLabels[nextStep],
      rationale:investigation.analysis.recommendationRationale||investigation.analysis.whyItMatters||"Review the cited evidence before deciding.",
      risks:uncertainties,
      requiresUserReview:true,
      executionAllowed:false
     },
     caveat:"AI-generated summary of the supplied sources. It may be wrong; open the original documents to check it. This is not a price prediction or a buy/sell instruction. No trade is authorized or executed."
    };
    return json({
     status:"complete",
     mode:"workers_ai_agent",
     model:"@cf/zai-org/glm-4.7-flash",
     analysis,
     evidence:investigation.evidence,
     evidenceCount:investigation.evidence.length,
     investigation:{status:"complete",mode:investigation.mode,steps:investigation.steps,executionAllowed:false},
     readOnlyTools,toolsRetrievedAt:toolRun?.retrievedAt||null,monitoringRetrievedAt:monitoringRun?.retrievedAt||null,transferMonitoringRetrievedAt:transferMonitoringRun?.retrievedAt||null,b20PolicyRetrievedAt:b20PolicyRun?.retrievedAt||null
    });
   }


   if(path==="/challenge"&&request.method==="POST"){
    const {address,nonce,expiresAt}=await request.json();
    if(!/^0x[0-9a-f]{40}$/i.test(address||"")||!nonce||!Number.isInteger(expiresAt)||expiresAt<=Date.now()) return json({error:"Invalid challenge"},400);
    await env.DB.prepare("DELETE FROM auth_challenges WHERE expires_at < ?").bind(Date.now()).run();
    await env.DB.prepare("INSERT INTO auth_challenges(nonce,address,expires_at) VALUES(?,?,?)").bind(nonce,address.toLowerCase(),expiresAt).run();
    return json({ok:true});
   }
   if(path==="/challenge/consume"&&request.method==="POST"){
    const {address,nonce}=await request.json();
    // Consume the challenge in one atomic SQLite statement. A separate SELECT then
    // DELETE permits two concurrent verification requests to both observe the nonce.
    const consumed=await env.DB.prepare("DELETE FROM auth_challenges WHERE nonce=? AND address=? AND expires_at>? RETURNING nonce").bind(nonce,(address||"").toLowerCase(),Date.now()).first();
    if(!consumed) return json({valid:false},401);
    return json({valid:true});
   }
   if(path==="/watchlist"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)) return json({error:"Invalid account"},400);
    const {results=[]}=await env.DB.prepare("SELECT token_address,symbol,issuer_name,created_at FROM watchlist WHERE user_id=? ORDER BY created_at DESC").bind(address).all();
    return json({watchlist:results.map(r=>({address:r.token_address,symbol:r.symbol,name:r.issuer_name,createdAt:r.created_at}))});
   }
   if(path==="/watchlist"&&request.method==="POST"){
    const d=await request.json(),address=(d.address||"").toLowerCase(),token=(d.tokenAddress||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)||!/^0x[0-9a-f]{40}$/.test(token)||!/^[a-z0-9]{1,16}$/i.test(d.symbol||"")||typeof d.issuerName!=="string"||!d.issuerName.trim()||d.issuerName.length>120) return json({error:"Invalid watchlist item"},400);
    const now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO users(id,auth_provider,provider_subject,last_seen_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen_at=excluded.last_seen_at").bind(address,"reown","eip155:"+address,now).run();
    await env.DB.prepare("INSERT INTO watchlist(id,user_id,token_address,symbol,issuer_name,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,token_address) DO UPDATE SET symbol=excluded.symbol,issuer_name=excluded.issuer_name").bind(crypto.randomUUID(),address,token,d.symbol.toUpperCase(),d.issuerName.trim(),now).run();
    return json({ok:true});
   }
   if(path==="/watchlist"&&request.method==="DELETE"){
    const d=await request.json(),address=(d.address||"").toLowerCase(),token=(d.tokenAddress||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)||!/^0x[0-9a-f]{40}$/.test(token)) return json({error:"Invalid watchlist item"},400);
    await env.DB.prepare("DELETE FROM watchlist WHERE user_id=? AND token_address=?").bind(address,token).run();
    return json({ok:true});
   }
   if(path==="/alerts"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)) return json({error:"Invalid account"},400);
    await ensureAlertSubscriptionAddressColumn(env);
    const {results=[]}=await env.DB.prepare("SELECT symbol,enabled,min_priority,created_at,token_address AS tokenAddress FROM alert_subscriptions WHERE user_id=? ORDER BY symbol").bind(address).all();
    return json({subscriptions:results});
   }
   if(path==="/alerts"&&request.method==="POST"){
    const d=await request.json(),address=(d.address||"").toLowerCase(),symbol=String(d.symbol||"").toUpperCase(),enabled=d.enabled!==false,tokenAddress=String(d.tokenAddress||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)||!/^[A-Z0-9.]{1,12}$/.test(symbol)||(tokenAddress&&!/^0x[0-9a-f]{40}$/.test(tokenAddress)))return json({error:"Invalid alert subscription"},400);
    await ensureAlertSubscriptionAddressColumn(env);
    if(tokenAddress){
     const appBase=String(env.PPC_APP_BASE_URL||"").replace(/\/+$/,"");
     if(!appBase)return json({error:"Verified token registry is not configured",code:"TOKEN_REGISTRY_UNAVAILABLE"},503);
     const registryResponse=await fetch(appBase+"/api/assets",{headers:{"accept":"application/json"},cf:{cacheTtl:0}});
     if(!registryResponse.ok)return json({error:"Verified token registry is unavailable",code:"TOKEN_REGISTRY_UNAVAILABLE"},503);
     const registryPayload=await registryResponse.json();
     const verification=validateAssetSubscription({symbol,tokenAddress,registryPayload});
     if(!verification.ok){
      const status=verification.code==="TOKEN_REGISTRY_INCOMPLETE"?503:403;
      return json({error:"Asset subscription does not match one unique verified Base contract",code:verification.code},status);
     }
    }
    const minPriority=d.minPriority==="elevated"?"elevated":"all";
    const now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO alert_subscriptions(id,user_id,symbol,enabled,created_at,min_priority,token_address) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,symbol) DO UPDATE SET enabled=excluded.enabled,min_priority=excluded.min_priority,token_address=COALESCE(excluded.token_address,alert_subscriptions.token_address)").bind(crypto.randomUUID(),address,symbol,enabled?1:0,now,minPriority,tokenAddress||null).run();
    return json({ok:true,symbol,enabled,minPriority,tokenAddress:tokenAddress||null});
   }
   if(path==="/alerts"&&request.method==="DELETE"){
    const d=await request.json(),address=(d.address||"").toLowerCase(),symbol=String(d.symbol||"").toUpperCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)||!/^[A-Z0-9.]{1,12}$/.test(symbol))return json({error:"Invalid alert subscription"},400);
    await env.DB.prepare("DELETE FROM alert_subscriptions WHERE user_id=? AND symbol=?").bind(address,symbol).run();
    return json({ok:true});
   }
   if(path==="/alert-events"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address))return json({error:"Invalid account"},400);
    const {results=[]}=await env.DB.prepare("SELECT e.event_key,e.symbol,e.event_type,e.title,e.source_url,e.published_at,e.priority,e.created_at,CASE WHEN r.event_key IS NULL THEN 0 ELSE 1 END AS is_read FROM alert_events e LEFT JOIN alert_event_reads r ON r.user_id=e.user_id AND r.event_key=e.event_key WHERE e.user_id=? ORDER BY e.created_at DESC LIMIT 100").bind(address).all();
    return json({events:results});
   }
   if(path==="/alert-events"&&request.method==="POST"){
    const d=await request.json(),address=(d.address||"").toLowerCase(),symbol=String(d.symbol||"").toUpperCase(),eventKey=String(d.eventKey||"");
    if(!/^0x[0-9a-f]{40}$/.test(address)||!/^[A-Z0-9.]{1,12}$/.test(symbol)||!/^[-a-zA-Z0-9_:]{8,180}$/.test(eventKey)||typeof d.title!=="string"||!d.title.trim()||d.title.length>400)return json({error:"Invalid alert event"},400);
    const sub=await env.DB.prepare("SELECT enabled FROM alert_subscriptions WHERE user_id=? AND symbol=?").bind(address,symbol).first();
    if(!sub||!sub.enabled)return json({error:"Alert is not enabled for this company"},403);
    const now=new Date().toISOString(),priority=["Elevated review focus","Standard review"].includes(d.priority)?d.priority:"Standard review";
    await env.DB.prepare("INSERT INTO alert_events(id,user_id,symbol,event_key,event_type,title,source_url,published_at,priority,created_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,event_key) DO NOTHING").bind(crypto.randomUUID(),address,symbol,eventKey,String(d.eventType||"Company development").slice(0,80),d.title.trim(),String(d.sourceUrl||"").slice(0,1000),d.publishedAt||null,priority,now).run();
    return json({ok:true});
   }


   if(path==="/email-preferences"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();if(!/^0x[0-9a-f]{40}$/.test(address))return json({error:"Invalid account"},400);
    const row=await env.DB.prepare("SELECT email,enabled,cadence,updated_at,last_digest_at FROM alert_email_preferences WHERE user_id=?").bind(address).first();
    return json({preferences:row?{email:row.email,enabled:!!row.enabled,cadence:row.cadence,updatedAt:row.updated_at,lastDigestAt:row.last_digest_at}:{email:"",enabled:false,cadence:"immediate",updatedAt:null,lastDigestAt:null},providerConfigured:!!(env.RESEND_API_KEY&&env.PPC_EMAIL_FROM)});
   }
   if(path==="/email-preferences"&&request.method==="POST"){
    const d=await request.json(),address=(d.address||"").toLowerCase(),email=String(d.email||"").trim().toLowerCase(),cadence=d.cadence==="daily"?"daily":"immediate",enabled=d.enabled===true;
    if(!/^0x[0-9a-f]{40}$/.test(address)||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return json({error:"Enter a valid email address"},400);
    const now=new Date().toISOString();await env.DB.prepare("INSERT INTO alert_email_preferences(user_id,email,enabled,cadence,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,enabled=excluded.enabled,cadence=excluded.cadence,updated_at=excluded.updated_at").bind(address,email,enabled?1:0,cadence,now).run();
    return json({ok:true,preferences:{email,enabled,cadence,updatedAt:now},providerConfigured:!!(env.RESEND_API_KEY&&env.PPC_EMAIL_FROM)});
   }
   if(path==="/email-delivery-status"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();if(!/^0x[0-9a-f]{40}$/.test(address))return json({error:"Invalid account"},400);
    const {results=[]}=await env.DB.prepare("SELECT status,COUNT(*) AS count FROM alert_email_queue WHERE user_id=? GROUP BY status").bind(address).all();
    const counts={queued:0,retry:0,sent:0,failed:0};for(const row of results)counts[row.status]=Number(row.count)||0;
    const failures=await env.DB.prepare("SELECT status,last_error,created_at FROM alert_email_queue WHERE user_id=? AND status='failed' ORDER BY created_at DESC LIMIT 3").bind(address).all();
    return json({counts,providerConfigured:!!(env.RESEND_API_KEY&&env.PPC_EMAIL_FROM),recentFailures:(failures.results||[]).map(item=>({status:item.status,error:String(item.last_error||"Delivery failed").slice(0,240),createdAt:item.created_at||null}))});
   }

   if(path==="/notification-preferences"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address))return json({error:"Invalid account"},400);
    const row=await env.DB.prepare("SELECT notify_elevated,notify_standard,updated_at FROM alert_preferences WHERE user_id=?").bind(address).first();
    return json({preferences:{notifyElevated:row?!!row.notify_elevated:true,notifyStandard:row?!!row.notify_standard:true,updatedAt:row?.updated_at||null}});
   }
   if(path==="/notification-preferences"&&request.method==="POST"){
    const d=await request.json(),address=(d.address||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)||typeof d.notifyElevated!=="boolean"||typeof d.notifyStandard!=="boolean")return json({error:"Invalid notification preferences"},400);
    const now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO alert_preferences(user_id,notify_elevated,notify_standard,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET notify_elevated=excluded.notify_elevated,notify_standard=excluded.notify_standard,updated_at=excluded.updated_at").bind(address,d.notifyElevated?1:0,d.notifyStandard?1:0,now).run();
    return json({ok:true,preferences:{notifyElevated:d.notifyElevated,notifyStandard:d.notifyStandard,updatedAt:now}});
   }
   if(path==="/alert-events/read"&&request.method==="POST"){
    const d=await request.json(),address=(d.address||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address))return json({error:"Invalid account"},400);
    const now=new Date().toISOString();
    if(d.all===true){await env.DB.prepare("INSERT INTO alert_event_reads(id,user_id,event_key,read_at) SELECT lower(hex(randomblob(16))),user_id,event_key,? FROM alert_events WHERE user_id=? ON CONFLICT(user_id,event_key) DO NOTHING").bind(now,address).run();}
    else{
     const key=String(d.eventKey||"");if(!/^[-a-zA-Z0-9_:]{8,180}$/.test(key))return json({error:"Invalid event key"},400);
     await env.DB.prepare("INSERT INTO alert_event_reads(id,user_id,event_key,read_at) SELECT ?,user_id,event_key,? FROM alert_events WHERE user_id=? AND event_key=? ON CONFLICT(user_id,event_key) DO NOTHING").bind(crypto.randomUUID(),now,address,key).run();
    }
    return json({ok:true});
   }

   if(path==="/push-public-key"&&request.method==="GET")return json({publicKey:VAPID_PUBLIC_KEY});
   if(path==="/push-delivery-status"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address))return json({error:"Invalid account"},400);
    await ensurePushQueueTable(env);
    const {results=[]}=await env.DB.prepare("SELECT status,COUNT(*) AS count FROM alert_push_queue WHERE user_id=? GROUP BY status").bind(address).all();
    const counts={queued:0,retry:0,sent:0,failed:0,expired:0,cancelled:0};
    for(const row of results)if(Object.prototype.hasOwnProperty.call(counts,row.status))counts[row.status]=Number(row.count)||0;
    const failures=await env.DB.prepare("SELECT status,last_error,created_at FROM alert_push_queue WHERE user_id=? AND status IN ('failed','expired') ORDER BY created_at DESC LIMIT 3").bind(address).all();
    return json({counts,providerConfigured:!!env.PPC_VAPID_PRIVATE_KEY_TEXT,recentFailures:(failures.results||[]).map(item=>({status:item.status,error:String(item.last_error||"Delivery failed").slice(0,240),createdAt:item.created_at||null}))});
   }
   if(path==="/push-subscriptions"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address))return json({error:"Invalid account"},400);
    const {results=[]}=await env.DB.prepare("SELECT endpoint FROM alert_push_subscriptions WHERE user_id=?").bind(address).all();
    return json({enabled:results.length>0});
   }
   if(path==="/push-subscriptions"&&request.method==="POST"){
    const d=await request.json(),address=(d.address||"").toLowerCase(),endpoint=String(d.endpoint||""),p256dh=String(d.keys?.p256dh||""),auth=String(d.keys?.auth||"");
    let parsed;try{parsed=new URL(endpoint)}catch{return json({error:"Invalid push endpoint"},400)}
    if(!/^0x[0-9a-f]{40}$/.test(address)||parsed.protocol!=="https:"||endpoint.length>2048||bytes(p256dh).length!==65||bytes(auth).length!==16)return json({error:"Invalid push subscription"},400);
    const now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO alert_push_subscriptions(id,user_id,endpoint,p256dh,auth,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,endpoint) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth,created_at=excluded.created_at").bind(crypto.randomUUID(),address,endpoint,p256dh,auth,now).run();
    return json({ok:true});
   }
   if(path==="/push-subscriptions"&&request.method==="DELETE"){
    const d=await request.json(),address=(d.address||"").toLowerCase(),endpoint=String(d.endpoint||"");
    if(!/^0x[0-9a-f]{40}$/.test(address)||!endpoint.startsWith("https://"))return json({error:"Invalid push subscription"},400);
    await env.DB.prepare("DELETE FROM alert_push_subscriptions WHERE user_id=? AND endpoint=?").bind(address,endpoint).run();
    return json({ok:true});
   }
   if(path==="/monitoring-status"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address))return json({error:"Invalid account"},400);
    await ensureTokenMonitoringTable(env);
    await ensureBaseTransferTables(env);
    const {results=[]}=await env.DB.prepare("SELECT s.symbol,m.last_checked_at,m.status,m.error,m.items_seen,t.last_checked_at AS token_last_checked_at,t.status AS token_status,t.error AS token_error,t.total_supply,t.paused_features,t.nav_price,t.multiplier,t.market_price_usd,t.liquidity_usd,t.market_observed_at,x.last_scanned_block AS transfer_last_scanned_block,x.last_checked_at AS transfer_last_checked_at,x.status AS transfer_status,x.error AS transfer_error FROM alert_subscriptions s LEFT JOIN alert_monitoring_state m ON m.symbol=s.symbol LEFT JOIN token_monitoring_state t ON t.symbol=s.symbol LEFT JOIN token_transfer_monitor_state x ON x.address=t.address WHERE s.user_id=? AND s.enabled=1 ORDER BY s.symbol").bind(address).all();
    return json({monitoring:results,intervalHours:1,transferIntervalMinutes:5});
   }
   if(path==="/reviews"&&request.method==="GET"){
    const address=(url.searchParams.get("address")||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)) return json({error:"Invalid account"},400);
    const {results=[]}=await env.DB.prepare("SELECT r.review_key,r.source_url,r.source_title,r.claim_text,r.status,r.rationale,r.reviewed_at,i.wallet_address,i.symbol,i.issuer_name,(SELECT json_group_array(json_object('status',h.status,'rationale',h.rationale,'reviewedAt',h.created_at)) FROM evidence_review_history h WHERE h.review_id=r.id AND h.user_id=r.user_id) AS history_json FROM evidence_reviews r JOIN investigations i ON i.id=r.investigation_id WHERE r.user_id=? ORDER BY r.reviewed_at DESC").bind(address).all();
    return json({reviews:results.map(r=>({...r,history:JSON.parse(r.history_json||"[]")}))});
   }
   if(path==="/reviews"&&request.method==="POST"){
    const d=await request.json(),address=(d.address||"").toLowerCase();
    if(!/^0x[0-9a-f]{40}$/.test(address)||!/^0x[0-9a-f]{40}$/i.test(d.walletAddress||"")||!d.symbol||!d.reviewKey||!["confirmed","challenged","unresolved"].includes(d.status)) return json({error:"Invalid review payload"},400);
    const now=new Date().toISOString(), wallet=d.walletAddress.toLowerCase();
    await env.DB.prepare("INSERT INTO users(id,auth_provider,provider_subject,last_seen_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen_at=excluded.last_seen_at").bind(address,"reown","eip155:"+address,now).run();
    await env.DB.prepare("INSERT INTO investigations(id,user_id,wallet_address,symbol,issuer_name,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,wallet_address,symbol) DO UPDATE SET issuer_name=excluded.issuer_name,updated_at=excluded.updated_at").bind(address+":"+wallet+":"+d.symbol,address,wallet,d.symbol,d.issuerName||d.symbol,now).run();
    const inv=await env.DB.prepare("SELECT id FROM investigations WHERE user_id=? AND wallet_address=? AND symbol=?").bind(address,wallet,d.symbol).first();
    await env.DB.prepare("INSERT INTO evidence_reviews(id,user_id,investigation_id,review_key,source_url,source_title,claim_text,status,rationale,reviewed_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,investigation_id,review_key) DO UPDATE SET source_url=excluded.source_url,source_title=excluded.source_title,claim_text=excluded.claim_text,status=excluded.status,rationale=excluded.rationale,reviewed_at=excluded.reviewed_at").bind(crypto.randomUUID(),address,inv.id,d.reviewKey,d.sourceUrl||"",d.sourceTitle||"",d.claimText||"",d.status,d.rationale||"",now).run();
    const review=await env.DB.prepare("SELECT id FROM evidence_reviews WHERE user_id=? AND investigation_id=? AND review_key=?").bind(address,inv.id,d.reviewKey).first();
    await env.DB.prepare("INSERT INTO evidence_review_history(id,review_id,user_id,status,rationale,created_at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),review.id,address,d.status,d.rationale||"",now).run();
    return json({ok:true,reviewedAt:now});
   }
   return json({error:"Not found"},404);
  } catch(e){return json({error:"Storage operation failed",detail:String(e?.message||e)},500)}
 },
 async scheduled(controller,env,ctx){
  const base=String(env.PPC_APP_BASE_URL||"").replace(/\/+$/,"");
  const scheduledAt=Number(controller?.scheduledTime);
  const hourly=Number.isFinite(scheduledAt)&&new Date(scheduledAt).getUTCMinutes()===0;
  const checkedAt=new Date().toISOString();
  await ensureAlertSubscriptionAddressColumn(env);
  await ensurePushQueueTable(env);
  const {results:subs=[]}=await env.DB.prepare("SELECT s.user_id,s.symbol,s.token_address,s.min_priority,COALESCE(p.notify_elevated,1) AS notify_elevated,COALESCE(p.notify_standard,1) AS notify_standard FROM alert_subscriptions s LEFT JOIN alert_preferences p ON p.user_id=s.user_id WHERE s.enabled=1").all();
  if(!subs.length){
   await deliverQueuedPushes(env);
   await deliverQueuedEmails(env);
   return;
  }
  const bySymbol=new Map();
  for(const row of subs){
   const symbol=String(row.symbol||"").toUpperCase();
   if(!/^[A-Z0-9.]{1,12}$/.test(symbol))continue;
   if(!bySymbol.has(symbol))bySymbol.set(symbol,[]);
   bySymbol.get(symbol).push({userId:row.user_id,tokenAddress:String(row.token_address||"").toLowerCase()||null,minPriority:row.min_priority||"all",notifyElevated:!!row.notify_elevated,notifyStandard:!!row.notify_standard});
  }
  const symbols=[...bySymbol.keys()];
  if(hourly&&base){
   for(let i=0;i<symbols.length;i+=8){
    const batch=symbols.slice(i,i+8),batchCheckedAt=new Date().toISOString();
    try{
     const response=await fetch(base+"/api/news?symbols="+encodeURIComponent(batch.join(",")),{headers:{"accept":"application/json"},cf:{cacheTtl:0}});
     if(!response.ok)throw new Error("News source returned HTTP "+response.status);
     const payload=await response.json(),items=payload.items||[];
     for(const symbol of batch){
      const count=items.filter(item=>String(item.symbol||"").replace(/c$/i,"").toUpperCase()===symbol).length;
      await env.DB.prepare("INSERT INTO alert_monitoring_state(symbol,last_checked_at,status,error,items_seen) VALUES(?,?,'success',NULL,?) ON CONFLICT(symbol) DO UPDATE SET last_checked_at=excluded.last_checked_at,status='success',error=NULL,items_seen=excluded.items_seen").bind(symbol,batchCheckedAt,count).run();
     }
     for(const item of items){
      const symbol=String(item.symbol||"").replace(/c$/i,"").toUpperCase();
      if(!bySymbol.has(symbol)||!item.title||!item.url)continue;
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(item.url)));
      const eventKey="cron-"+Array.from(new Uint8Array(digest).slice(0,16),b=>b.toString(16).padStart(2,"0")).join("");
      const priority=item.assessment?.reviewPriority==="Elevated review focus"?"Elevated review focus":"Standard review";
      for(const subscription of bySymbol.get(symbol)){
       if(subscription.minPriority==="elevated"&&priority!=="Elevated review focus")continue;
       if(priority==="Elevated review focus"&&!subscription.notifyElevated)continue;
       if(priority!=="Elevated review focus"&&!subscription.notifyStandard)continue;
       await publishScheduledAlert(env,subscription,symbol,eventKey,String(item.assessment?.eventType||"Company development").slice(0,80),String(item.title).slice(0,400),String(item.url).slice(0,1000),item.publishedAt||null,priority,batchCheckedAt);
      }
     }
    }catch(error){
     const message=String(error?.message||error).slice(0,240);
     for(const symbol of batch)await env.DB.prepare("INSERT INTO alert_monitoring_state(symbol,last_checked_at,status,error,items_seen) VALUES(?,?,'error',?,0) ON CONFLICT(symbol) DO UPDATE SET last_checked_at=excluded.last_checked_at,status='error',error=excluded.error").bind(symbol,batchCheckedAt,message).run();
    }
   }
   try{
    await monitorTokenRegistry(env,base,symbols,bySymbol,new Date().toISOString());
   }catch(error){
    console.warn("PPC token registry monitoring failed",String(error?.message||error).slice(0,200));
    try{
     await ensureTokenMonitoringTable(env);
     for(const symbol of symbols)await env.DB.prepare("UPDATE token_monitoring_state SET status='error',error=?,last_checked_at=? WHERE symbol=?").bind(String(error?.message||error).slice(0,240),new Date().toISOString(),symbol).run();
    }catch{}
   }
  }
  try{
   await monitorBaseTransfers(env,symbols,bySymbol,checkedAt,hourly?4:5);
  }catch(error){
   console.warn("PPC Base transfer monitor failed",String(error?.message||error).slice(0,200));
  }
  await deliverQueuedPushes(env);
   await deliverQueuedEmails(env);
 }
};