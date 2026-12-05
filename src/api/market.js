import marketCore from "../lib/market-core.cjs";
const { normalizeMarketPairs } = marketCore;
export default async function handler(req,res){
  res.setHeader("Access-Control-Allow-Origin","*");
  res.setHeader("Access-Control-Allow-Methods","GET,OPTIONS");
  res.setHeader("Cache-Control","s-maxage=60, stale-while-revalidate=120");
  if(req.method==="OPTIONS")return res.status(204).end();
  if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
  try{
    const requested=[...new Set(String(req.query.addresses||"").split(",").filter(x=>/^0x[a-fA-F0-9]{40}$/.test(x)).map(x=>x.toLowerCase()))].slice(0,30);
    if(!requested.length)return res.status(200).json({pairs:[],fetchedAt:new Date().toISOString(),source:"DexScreener"});
    const r=await fetch("https://api.dexscreener.com/latest/dex/tokens/"+requested.join(","));
    if(!r.ok)throw new Error("DEX market endpoint "+r.status);
    const j=await r.json();
    const pairs=normalizeMarketPairs(j.pairs||[],requested,new Date().toISOString());
    return res.status(200).json({fetchedAt:new Date().toISOString(),requestedAddresses:requested,pairs,source:"DexScreener",note:"A pool is matched against both its base and quote token. Quote-side USD prices are derived from the pool's base-token USD price and native pair ratio. Quote-side 24-hour percentage change is withheld because the pair-level change cannot safely establish the quote token's USD change. DEX prices and liquidity are market observations, not is��󞀀