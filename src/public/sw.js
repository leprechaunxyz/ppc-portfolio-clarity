self.addEventListener("push",event=>{
 let data={};try{data=event.data?event.data.json():{}}catch{}
 event.waitUntil(self.registration.showNotification(data.title||"PPC company update",{
  body:data.body||"A new monitored company development is available.",
  data:{url:data.url||"/watchlist"},
  tag:data.tag||"ppc-company-update",
  renotify:false
 }));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const requested=new URL(event.notification.data?.url||"/watchlist",self.location.origin);
 const targetUrl=requested.origin===self.location.origin?requested:new URL("/watchlist",self.location.origin);
 if(targetUrl.hash.startsWith("#/")){
  const legacyRoute=new URL(targetUrl.hash.slice(1),self.location.origin);
  targetUrl.pathname=legacyRoute.pathname;
  targetUrl.search=legacyRoute.search;
  targetUrl.hash="";
 }
 const target=targetUrl.href;
 event.waitUntil((async()=>{
  const clientsList=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  for(const client of clientsList){if("focus" in client){await client.focus();if("navigate" in client)await client.navigate(target);return}}
  if(self.clients.openWindow)await self.clients.openWindow(target);
 })());
});
self.addEventListener("pushsubscriptionchange",event=>{
 event.waitUntil((async()=>{
  try{
   const registration=await self.registration;
   const subscription=await registration.pushManager.getSubscription();
   if(!subscription)return;
   await fetch("/api/reviews?action=push-subscription",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(subscription.toJSON()),credentials:"include"});
  }catch(error){console.warn("PPC push subscription refresh unavailable",error)}
 })());
});