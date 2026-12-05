function normalizeMarketPairs(pairList,requested,observedAt=new Date().toISOString()){
 const wanted=new Set(requested.map(x=>String(x).toLowerCase())),pairs=[];
 const numeric=value=>value==null||value===""?null:Number.isFinite(Number(value))?Number(value):null;
 for(const p of pairList||[]){
  if(String(p.chainId||"").toLowerCase()!=="base")continue;
  const base=p.baseToken||{},quote=p.quoteToken||{},baseAddress=String(base.address||"").toLowerCase(),quoteAddress=String(quote.address||"").toLowerCase();
  const basePrice=numeric(p.priceUsd),native=numeric(p.priceNative),liquidity=numeric(p.liquidity?.usd),volume=numeric(p.volume?.h24),change=numeric(p.priceChange?.h24);
  const common={pairAddress:p.pairAddress||null,dexId:p.dexId||null,url:p.url||null,liquidityUsd:liquidity,volume24h:volume,fdv:numeric(p.fdv),observedAt};
  if(wanted.has(baseAddress))pairs.push({...common,address:baseAddress,symbol:base.symbol||null,priceUsd:basePrice!=null&&basePrice>0?basePrice:null,priceChange24h:change,tokenSide:"base"});
  if(wanted.has(quoteAddress)){const quotePrice=basePrice!=null&&basePrice>0&&native!=null&&native>0?basePrice/native:null;pairs.push({...common,address:quoteAddress,symbol:quote.symbol||null,priceUsd:quotePrice!=null&&Number.isFinite(quotePrice)&&quotePrice>0?quotePrice:null,priceChange24h:null,priceChangeBasis:"unavailable_for_quote_side",tokenSide:"quote"});}
 }
 return pairs;
}
module.exports={normalizeMarketPairs};
