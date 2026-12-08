const BASE_RPCS = ["https://mainnet.base.org","https://base-rpc.publicnode.com"];
const ETH_USD_DEFAULT = "0x71041dddad3595f9ced3dccfbe3d1f4b0a16bb70";
const USDC_USD_DEFAULT = "0x7e860098f58bbfc8648a4311b374b1d669a2bc6b";
const ADDRESS = /^0x[a-f0-9]{40}$/;

async function rpcCall(fetchImpl,url,to,data) {
  const response=await fetchImpl(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"eth_call",params:[{to,data},"latest"]})});
  if(!response.ok)throw new Error("Base RPC returned HTTP "+response.status);
  const payload=await response.json();
  if(payload.error)throw new Error(String(payload.error.message||"Base RPC eth_call failed").slice(0,160));
  if(typeof payload.result!=="string"||!/^0x[0-9a-f]+$/i.test(payload.result))throw new Error("Chainlink returned malformed feed data.");
  return payload.result;
}

async function readFeed(fetchImpl,feed,maxAgeSeconds,nowSeconds,rpcUrls) {
  if(!ADDRESS.test(feed))throw new Error("Invalid Chainlink feed address.");
  let lastError;
  for(const rpc of rpcUrls) {
    try {
      const [roundData,decimalsData]=await Promise.all([
        rpcCall(fetchImpl,rpc,feed,"0xfeaf968c"),
        rpcCall(fetchImpl,rpc,feed,"0x313ce567")
      ]);
      if(roundData.length<2+64*5)throw new Error("Chainlink latestRoundData response is truncated.");
      const words=Array.from({length:5},(_,i)=>roundData.slice(2+i*64,2+(i+1)*64));
      const roundId=BigInt("0x"+words[0]);
      const unsignedAnswer=BigInt("0x"+words[1]);
      const answer=unsignedAnswer >= (1n<<255n) ? unsignedAnswer-(1n<<256n) : unsignedAnswer;
      const updatedAt=BigInt("0x"+words[3]);
      const answeredInRound=BigInt("0x"+words[4]);
      const decimals=Number(BigInt(decimalsData));
      if(answer<=0n||updatedAt<=0n||answeredInRound<roundId||!Number.isInteger(decimals)||decimals>18)throw new Error("Chainlink feed returned an invalid answer or round.");
      const age=BigInt(nowSeconds)-updatedAt;
      if(age<0n||age>BigInt(maxAgeSeconds))throw new Error("Chainlink feed data is stale.");
      return {feed,answer:answer.toString(),decimals,updatedAt:Number(updatedAt),ageSeconds:Number(age),maxAgeSeconds};
    } catch(error) { lastError=error; }
  }
  throw lastError||new Error("Chainlink price feed is unavailable.");
}

export async function fetchBaseUsdReferences({fetchImpl=fetch,nowSeconds=Math.floor(Date.now()/1000),rpcUrls=BASE_RPCS,env={}}={}) {
  const ethFeed=String(env.CHAINLINK_ETH_USD_FEED||ETH_USD_DEFAULT).toLowerCase();
  const usdcFeed=String(env.CHAINLINK_USDC_USD_FEED||USDC_USD_DEFAULT).toLowerCase();
  const [ethUsd,usdcUsd]=await Promise.all([
    readFeed(fetchImpl,ethFeed,1200,nowSeconds,rpcUrls),
    readFeed(fetchImpl,usdcFeed,86400,nowSeconds,rpcUrls)
  ]);
  return {chainId:8453,source:"Chainlink Data Feeds on Base",fetchedAt:new Date(nowSeconds*1000).toISOString(),ethUsd,usdcUsd};
}
