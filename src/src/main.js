let appKitInstance = null;
let appKitProvider = null;
let appKitPromise = null;
async function ensureAppKit(){
 if(!appKitPromise){appKitPromise=import('./appkit.js').then(({appKit})=>{
  appKitInstance=appKit;
  appKit.subscribeProviders(providers=>{appKitProvider=providers?.['eip155']||null});
  appKit.subscribeEvents?.(({data})=>{
   const event=data?.event;
   if(event==='CONNECT_ERROR'){
    const detail=data?.properties?.message||data?.properties?.error||'Wallet connection could not be completed';
    console.error('PPC WalletConnect connection error',data);
    toast('Wallet connection failed: '+(typeof detail==='string'?detail:'See browser console for connection details'));
   }
  });
  appKit.subscribeAccount(account=>{
   const next=account?.isConnected&&account?.address?account.address:null;
   if(next===state.account)return;
   state.account=next;state.balance=null;state.holdings=[];state.portfolioLoaded=false;state.portfolioScan=null;state.markets=[];state.research=null;
   if(next&&appKitProvider)appKitProvider.request({method:'eth_getBalance',params:[next,'latest']}).then(v=>{state.balance=(Number(BigInt(v))/1e18).toFixed(5)+' ETH'}).catch(()=>{});
   render();
   if(next){restoreCloudSession(next);toast('Wallet session restored · Scanning verified Base Mainnet stock tokens')}
   else if(account?.isConnected===false)toast('Wallet disconnected');
  });
  appKit.subscribeNetwork(network=>{if(network?.chainId&&Number(network.chainId)!==8453)toast('PPC requires Ba��󞀀