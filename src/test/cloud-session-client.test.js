import test from "node:test";
import assert from "node:assert/strict";
import { createCloudSyncClient } from "../lib/cloud-sync-client.js";

const A = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const B = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const ok = (payload, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => payload });
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes,no) => { resolve=yes; reject=no; });
  return { promise, resolve, reject };
}
function payloadFor(url, method = "GET") {
  if (url === "/api/reviews?action=session") return ok({ authenticated:false, address:null }, 401);
  if (url === "/api/reviews?action=challenge") return ok({ message:"PPC sign-in\nIssued At: 2026-12-06T00:00:00.000Z\nExpiration Time: 2026-12-06T00:10:00.000Z", nonce:"nonce-1", issuedAt:"2026-12-06T00:00:00.000Z", expiresAt:"2026-12-06T00:10:00.000Z" });
  if (url === "/api/reviews?action=verify") return ok({ authenticated:true });
  if (url === "/api/reviews") return ok({ reviews:[{ review_key:"evidence-1", status:"confirmed" }] });
  if (url === "/api/reviews?action=watchlist") return ok({ watchlist:[] });
  if (url === "/api/reviews?action=alerts") return ok({ subscriptions:[{symbol:"RKT",enabled:1,min_priority:"all"}] });
  if (url === "/api/reviews?action=alert-events") return ok({ events:[{event_key:"alert-1"}] });
  if (url === "/api/reviews?action=notification-preferences") return ok({ preferences:{notifyElevated:false,notifyStandard:true} });
  if (url === "/api/reviews?action=monitoring-status") return ok({ monitoring:[{symbol:"RKT"}],intervalHours:6,transferIntervalMinutes:5 });
  if (url === "/api/reviews?action=email-preferences") return ok({ preferences:{email:"test@example.com",enabled:true,cadence:"daily"},providerConfigured:true });
  if (url === "/api/reviews?action=email-delivery-status") return ok({ counts:{queued:1,retry:0,sent:2,failed:0},providerConfigured:true });
  return ok({});
}
function createClient(fetchImpl, provider = { request:async()=> "0xsig" }, onState = () => {}) {
  return createCloudSyncClient({ fetchImpl, getProvider:()=>provider, getLocalWatchlist:()=>[], setLocalWatchlist:()=>{}, onState });
}

test("wallet account changes clear every account-scoped Cloud Sync field", async () => {
  const client=createClient(async (url,options={})=>payloadFor(url,options.method));
  await client.setAccount(A);
  await client.signIn();
  assert.equal(client.getState().authenticated,true);
  assert.equal(client.getState().cloudReviews["evidence-1"].status,"confirmed");
  assert.equal(client.getState().alertSubscriptions.RKT,"all");
  assert.equal(client.getState().alertEvents.length,1);
  assert.equal(client.getState().emailPreferences.email,"test@example.com");
  assert.equal(client.getState().monitoringStatus.length,1);
  assert.equal(client.getState().monitoringIntervalHours,6);
  assert.equal(client.getState().transferMonitoringIntervalMinutes,5);
  await client.setAccount(B);
  const state=client.getState();
  assert.equal(state.account,B);
  assert.equal(state.authenticated,false);
  assert.deepEqual(state.cloudReviews,{});
  assert.deepEqual(state.alertSubscriptions,{});
  assert.deepEqual(state.alertEvents,[]);
  assert.deepEqual(state.emailPreferences,{email:"",enabled:false,cadence:"immediate",providerConfigured:false,counts:{queued:0,retry:0,sent:0,failed:0}});
  assert.deepEqual(state.monitoringStatus,[]);
  assert.equal(state.monitoringIntervalHours,1);
  assert.equal(state.transferMonitoringIntervalMinutes,5);
  assert.equal(state.pushEnabled,false);
});

test("late session restore cannot authenticate a wallet that is no longer connected", async () => {
  const first=deferred();let sessionCalls=0;
  const client=createClient(async url=>{
    if(url==="/api/reviews?action=session"){sessionCalls++;return sessionCalls===1?first.promise:ok({authenticated:false,address:null},401);}
    return payloadFor(url);
  });
  const restoreA=client.setAccount(A);
  const restoreB=client.setAccount(B);
  first.resolve(ok({authenticated:true,address:A}));
  await Promise.all([restoreA,restoreB]);
  assert.equal(client.getState().account,B);
  assert.equal(client.getState().authenticated,false);
});

test("account change cancels a pending challenge before requesting a signature", async () => {
  const challenge=deferred(),started=deferred();let signatureCalls=0,verifyCalls=0;
  const client=createClient(async url=>{
    if(url==="/api/reviews?action=challenge"){started.resolve();return challenge.promise;}
    if(url==="/api/reviews?action=verify"){verifyCalls++;return ok({authenticated:true});}
    return payloadFor(url);
  },{request:async()=>{signatureCalls++;return "0xsig";}});
  await client.setAccount(A);
  const signing=client.signIn();
  await started.promise;
  await client.setAccount(B);
  challenge.resolve(payloadFor("/api/reviews?action=challenge"));
  await assert.rejects(signing,/No signature was requested/);
  assert.equal(signatureCalls,0);
  assert.equal(verifyCalls,0);
});

test("account change after signing prevents challenge verification", async () => {
  const signature=deferred(),started=deferred();let verifyCalls=0;
  const client=createClient(async url=>{
    if(url==="/api/reviews?action=verify"){verifyCalls++;return ok({authenticated:true});}
    return payloadFor(url);
  },{request:async()=>{started.resolve();return signature.promise;}});
  await client.setAccount(A);
  const signing=client.signIn();
  await started.promise;
  await client.setAccount(B);
  signature.resolve("0xsig");
  await assert.rejects(signing,/Verification was cancelled/);
  assert.equal(verifyCalls,0);
});

test("late verification cannot authenticate a different wallet session", async () => {
  const verification=deferred(),started=deferred();let reviewReads=0;
  const client=createClient(async url=>{
    if(url==="/api/reviews?action=verify"){started.resolve();return verification.promise;}
    if(url==="/api/reviews"){reviewReads++;return payloadFor(url);}
    return payloadFor(url);
  });
  await client.setAccount(A);
  const signing=client.signIn();
  await started.promise;
  await client.setAccount(B);
  verification.resolve(ok({authenticated:true}));
  await assert.rejects(signing,/active wallet/);
  assert.equal(reviewReads,0);
  assert.equal(client.getState().authenticated,false);
});

test("late review data cannot populate a different wallet session", async () => {
  const reviews=deferred(),started=deferred();
  const client=createClient(async url=>{
    if(url==="/api/reviews") { started.resolve(); return reviews.promise; }
    return payloadFor(url);
  });
  await client.setAccount(A);
  const signing=client.signIn();
  await started.promise;
  await client.setAccount(B);
  reviews.resolve(ok({reviews:[{review_key:"stale",status:"confirmed"}]}));
  await assert.rejects(signing,/data was loading/);
  assert.equal(client.getState().account,B);
  assert.equal(client.getState().authenticated,false);
  assert.deepEqual(client.getState().cloudReviews,{});
});

test("Cloud Sync merges remote and local watchlists once by normalized contract address", async () => {
  const remoteAddress="0xcccccccccccccccccccccccccccccccccccccccc";
  const localAddress="0xdddddddddddddddddddddddddddddddddddddddd";
  const localDuplicate=remoteAddress.toUpperCase().replace("0X","0x");
  const posted=[];
  let saved=[];
  const client=createCloudSyncClient({
    fetchImpl:async (url,options={})=>{
      if(url==="/api/reviews?action=session")return ok({authenticated:false,address:null},401);
      if(url==="/api/reviews?action=challenge")return payloadFor(url,options.method);
      if(url==="/api/reviews?action=verify")return ok({authenticated:true});
      if(url==="/api/reviews")return ok({reviews:[]});
      if(url==="/api/reviews?action=watchlist"&&options.method==="POST"){posted.push(JSON.parse(options.body));return ok({success:true});}
      if(url==="/api/reviews?action=watchlist")return ok({watchlist:[{address:remoteAddress,name:"Remote Company",symbol:"REM"}]});
      return payloadFor(url,options.method);
    },
    getProvider:()=>({request:async()=>"0xsig"}),
    getLocalWatchlist:()=>[
      {address:localDuplicate,name:"Remote Company duplicate",symbol:"REM"},
      {address:localAddress,name:"Local Company",symbol:"LOC"}
    ],
    setLocalWatchlist:items=>{saved=items;}
  });
  await client.setAccount(A);
  await client.signIn();
  assert.deepEqual(saved,[
    {address:remoteAddress,name:"Remote Company",symbol:"REM"},
    {address:localAddress,name:"Local Company",symbol:"LOC"}
  ]);
  assert.deepEqual(posted,[
    {tokenAddress:localAddress,symbol:"LOC",issuerName:"Local Company"}
  ]);
});

test("wallet switch during watchlist merge prevents stale account data from being persisted", async () => {
  const posting=deferred(),started=deferred();
  const localAddress="0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  let localWrites=0;
  const client=createCloudSyncClient({
    fetchImpl:async (url,options={})=>{
      if(url==="/api/reviews?action=session")return ok({authenticated:false,address:null},401);
      if(url==="/api/reviews?action=challenge")return payloadFor(url,options.method);
      if(url==="/api/reviews?action=verify")return ok({authenticated:true});
      if(url==="/api/reviews")return ok({reviews:[]});
      if(url==="/api/reviews?action=watchlist"&&options.method==="POST"){started.resolve();return posting.promise;}
      if(url==="/api/reviews?action=watchlist")return ok({watchlist:[]});
      return payloadFor(url,options.method);
    },
    getProvider:()=>({request:async()=>"0xsig"}),
    getLocalWatchlist:()=>[{address:localAddress,name:"Local Company",symbol:"LOC"}],
    setLocalWatchlist:()=>{localWrites++;}
  });
  await client.setAccount(A);
  const signing=client.signIn();
  await started.promise;
  await client.setAccount(B);
  posting.resolve(ok({success:true}));
  await assert.rejects(signing,/account changed while Cloud Sync data was loading/i);
  assert.equal(client.getState().account,B);
  assert.equal(client.getState().authenticated,false);
  assert.equal(localWrites,0);
});


test("removing a locally saved company deletes its authenticated remote watchlist record", async () => {
  const remoteAddress="0xcccccccccccccccccccccccccccccccccccccccc";
  const calls=[];
  let local=[];
  const client=createCloudSyncClient({
    fetchImpl:async (url,options={})=>{
      calls.push({url,method:options.method||"GET",body:options.body?JSON.parse(options.body):null});
      if(url==="/api/reviews?action=session")return ok({authenticated:false,address:null},401);
      if(url==="/api/reviews?action=challenge")return payloadFor(url,options.method);
      if(url==="/api/reviews?action=verify")return ok({authenticated:true});
      if(url==="/api/reviews")return ok({reviews:[]});
      if(url==="/api/reviews?action=watchlist")return ok({watchlist:[{address:remoteAddress,name:"Remote Company",symbol:"REM"}]});
      return payloadFor(url,options.method);
    },
    getProvider:()=>({request:async()=>"0xsig"}),
    getLocalWatchlist:()=>local,
    setLocalWatchlist:items=>{local=items;}
  });
  await client.setAccount(A);
  await client.signIn();
  assert.equal(local.length,1);
  assert.equal(local[0].address,remoteAddress);

  // Simulate the Watchlist page removing the company from local storage.
  local=[];
  await client.syncWatchlistFromLocal();

  const deletions=calls.filter(call=>call.url==="/api/reviews?action=watchlist"&&call.method==="DELETE");
  assert.equal(deletions.length,1);
  assert.deepEqual(deletions[0].body,{tokenAddress:remoteAddress});
  assert.deepEqual(local,[]);
  assert.equal(calls.some(call=>call.url==="/api/reviews?action=watchlist"&&call.method==="POST"),false);
});


test("explicit Cloud Sync sign-out clears authenticated account data and revokes the server cookie", async () => {
  const calls = [];
  const client = createClient(async (url, options = {}) => {
    calls.push({ url, method: options.method || "GET" });
    return payloadFor(url, options.method);
  });
  await client.setAccount(A);
  await client.signIn();
  assert.equal(client.getState().authenticated, true);

  await client.signOut();

  assert.equal(client.getState().authenticated, false);
  assert.equal(client.getState().account, A);
  assert.deepEqual(client.getState().cloudReviews, {});
  assert.ok(calls.some(call => call.url === "/api/reviews?action=logout" && call.method === "POST"));
});

test("disconnecting the connected wallet clears the server-side Cloud Sync session", async () => {
  const calls = [];
  const client = createClient(async (url, options = {}) => {
    calls.push({ url, method: options.method || "GET" });
    return payloadFor(url, options.method);
  });
  await client.setAccount(A);
  await client.signIn();
  assert.equal(client.getState().authenticated, true);

  await client.setAccount(null);

  assert.equal(client.getState().account, null);
  assert.equal(client.getState().authenticated, false);
  assert.ok(calls.some(call => call.url === "/api/reviews?action=logout" && call.method === "POST"));
});
