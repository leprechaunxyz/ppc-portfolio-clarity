export function createAgentAnalysisHandler({fetchImpl=(...args)=>fetch(...args),env=process.env}={}){
 return async function agentAnalysisHandler(req,res){
 res.setHeader("Cache-Control","private, no-store, max-age=0");
 res.setHeader("Vary","Origin");
 if(String(req.method||"GET").toUpperCase()!=="POST"){
  res.setHeader("Allow","POST, OPTIONS");
  return res.status(405).json({error:"Method not allowed"});
 }
 const origin=String(req.headers?.origin||"");
 const host=String(req.headers?.host||"");
 if(!origin||!host)return res.status(403).json({error:"Same-origin agent request required"});
 try{if(new URL(origin).host!==host)return res.status(403).json({error:"Cross-origin agent request rejected"});}
 catch{return res.status(403).json({error:"Invalid request origin"});}
 const base=String(env.PPC_DATA_WORKER_URL||"").replace(/\/$/,"");
 const secret=String(env.PPC_DATA_WORKER_SECRET||"");
 if(!base||!secret)return res.status(503).json({status:"unavailable",mode:"deterministic_fallback",reason:"Agent inference service is not configured"});
 let parsed;
 try{parsed=new URL(base);}catch{return res.status(503).json({status:"unavailable",mode:"deterministic_fallback",reason:"Agent inference service URL is invalid"});}
 if(parsed.protocol!=="https:")return res.status(503).json({status:"unavailable",mode:"deterministic_fallback",reason:"Agent inference service must use HTTPS"});
 const body=req.body&&typeof req.body==="object"?req.body:{};
 if(JSON.stringify(body).length>24000)return res.status(413).json({status:"unavailable",mode:"deterministic_fallback",reason:"Evidence payload is too large"});
 const evidence=Array.isArray(body.evidence)?body.evidence.slice(0,12):[];
 const chainId=Number(body.asset?.chainId);
 const contractAddress=String(body.asset?.contractAddress||"").toLowerCase();
 if(chainId!==8453||!/^0x[0-9a-f]{40}$/.test(contractAddress))return res.status(400).json({status:"unavailable",mode:"deterministic_fallback",reason:"AI interpretation requires an exact Base asset contract"});
 const portfolio={positions:(Array.isArray(body.portfolio?.positions)?body.portfolio.positions:[]).slice(0,20).map(item=>({symbol:String(item?.symbol||"").trim().toUpperCase(),name:String(item?.name||"").trim().slice(0,100),contractAddress:/^0x[0-9a-f]{40}$/i.test(String(item?.contractAddress||""))?String(item.contractAddress).toLowerCase():"",chainId:item?.chainId===8453?8453:null})).filter(item=>/^[A-Z0-9.]{1,12}$/.test(item.symbol)&&item.contractAddress&&item.chainId===8453)};
 const payload={
  asset:{
   name:String(body.asset?.name||"").slice(0,100),
   symbol:String(body.asset?.symbol||"").slice(0,20),
   contractAddress,
   chainId:Number(body.asset?.chainId)
  },
  portfolio,
  evidence:evidence.map((item,index)=>({
   id:String(item?.id||"E"+(index+1)).slice(0,40),
   kind:String(item?.kind||"source").slice(0,40),
   title:String(item?.title||"").slice(0,240),
   source:String(item?.source||"").slice(0,100),
   publishedAt:String(item?.publishedAt||"").slice(0,60),
   url:String(item?.url||"").slice(0,500),
   excerpt:String(item?.excerpt||"").slice(0,1400)
  }))
 };
 try{
  const response=await fetchImpl(base+"/agent-analysis",{
   method:"POST",
   headers:{"accept":"application/json","content-type":"application/json","x-ppc-service":secret},
   body:JSON.stringify(payload),
   signal:AbortSignal.timeout(90000)
  });
  const result=await response.json().catch(()=>null);
  if(!result||typeof result!=="object")return res.status(502).json({status:"unavailable",mode:"deterministic_fallback",reason:"Agent inference service returned an invalid response"});
  return res.status(response.status).json(result);
 }catch(error){
  const detail=String(error?.name||"Error").slice(0,40);
  console.error("[agent-analysis] data Worker request failed",detail);
  return res.status(502).json({status:"unavailable",mode:"deterministic_fallback",reason:"Agent inference service is temporarily unavailable",detail});
 }
 };
}

const agentAnalysisHandler=createAgentAnalysisHandler();
export default agentAnalysisHandler;
