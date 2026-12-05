import portfolioCore from "../lib/portfolio-core.cjs";
import multicall from "../lib/multicall.cjs";
const { buildHolding } = portfolioCore;
const { MULTICALL3, encodeAggregate3, decodeAggregate3 } = multicall;
const RPCS=["https://mainnet.base.org","https://base-rpc.publicnode.com"];
async function readBalances(calls){
 let lastError;
 const data=encodeAggregate3(calls);
 for(const rpc of RPCS){
  for(let attempt=0;attempt<3;attempt++){
   try{
    const r=await fetch(rpc,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"eth_call",params:[{to:MULTICALL3,data},"latest"]})});
    if(r.status===429){lastError=new Error(rpc+" rate limited (429)");await new Promise(resolve=>setTimeout(resolve,300*Math.pow(2,attempt)));continue;}
    if(!r.ok)throw new Error(rpc+" returned HTTP "+r.status);
    const j=await r.json();if(j.error)throw new Error(j.error.message||"Base Multicall RPC error");
    return decodeAggregate3(j.result);
   }catch(e){lastError=e;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,250*Math.pow(2,attempt)));}
  }
 }
 throw lastError||new Error("Base Multicall request failed");
}
export default async function handler(req,res){
 res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Access-Control-Allow-Methods","GET,OPTIONS");res.setHeader("Cache-Control","no-store");
 if(req.method==="OPTIONS")return res.status(204).end();if(req.method!=="GET")return res.status(405).json({error:"Method no��󞀀