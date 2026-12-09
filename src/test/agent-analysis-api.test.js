import test from "node:test";
import assert from "node:assert/strict";
import { createAgentAnalysisHandler } from "../api/agent-analysis.js";

function responseRecorder(){
  return {
    statusCode:200,headers:{},body:null,
    setHeader(name,value){this.headers[name]=value;return this;},
    status(code){this.statusCode=code;return this;},
    json(body){this.body=body;return this;},
  };
}
const request=(body,origin="https://ppc.example")=>({method:"POST",url:"/api/agent-analysis",headers:{host:"ppc.example",origin},body});

test("proxies a bounded research payload to the service worker without exposing the secret to the browser",async()=>{
  let forwarded;
  const handler=createAgentAnalysisHandler({
    env:{PPC_DATA_WORKER_URL:"https://data.example",PPC_DATA_WORKER_SECRET:"server-only-secret"},
    fetchImpl:async(url,options)=>{
      forwarded={url,options};
      return new Response(JSON.stringify({status:"complete",mode:"workers_ai",analysis:{summary:"Evidence summary"}}),{status:200});
    },
  });
  const res=responseRecorder();
  await handler(request({asset:{symbol:"EXM",chainId:8453,contractAddress:"0x1111111111111111111111111111111111111111"},portfolio:{walletAddress:"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",positions:[{symbol:"AAPL",name:"Apple",contractAddress:"0x2222222222222222222222222222222222222222",chainId:8453,walletAddress:"0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",balance:"999"},{symbol:"INVALID SYMBOL",name:"Ignored"}]},evidence:[{id:"F1",title:"Filing",url:"https://sec.gov/example"}]}),res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.status,"complete");
  assert.equal(forwarded.url,"https://data.example/agent-analysis");
  assert.equal(forwarded.options.headers["x-ppc-service"],"server-only-secret");
  assert.equal(forwarded.options.body.includes("server-only-secret"),false);
  const forwardedBody=JSON.parse(forwarded.options.body);
  assert.deepEqual(forwardedBody.portfolio,{positions:[{symbol:"AAPL",name:"Apple",contractAddress:"0x2222222222222222222222222222222222222222",chainId:8453}]});
  assert.equal(forwarded.options.body.includes("0xaaaaaaaa"),false);
  assert.equal(forwarded.options.body.includes("0xbbbbbb"),false);
  assert.equal(forwarded.options.body.includes("999"),false);
});

test("rejects cross-origin requests before contacting the data worker",async()=>{
  let called=false;
  const handler=createAgentAnalysisHandler({
    env:{PPC_DATA_WORKER_URL:"https://data.example",PPC_DATA_WORKER_SECRET:"secret"},
    fetchImpl:async()=>{called=true;return new Response("{}",{status:200});},
  });
  const res=responseRecorder();
  await handler(request({evidence:[{title:"Filing"}]},"https://attacker.example"),res);
  assert.equal(res.statusCode,403);
  assert.equal(called,false);
});

test("keeps AI disabled when the server-side worker configuration is absent",async()=>{
  let called=false;
  const handler=createAgentAnalysisHandler({env:{},fetchImpl:async()=>{called=true;}});
  const res=responseRecorder();
  await handler(request({evidence:[{title:"Filing"}]}),res);
  assert.equal(res.statusCode,503);
  assert.equal(res.body.mode,"deterministic_fallback");
  assert.equal(called,false);
});

test("passes through the deterministic fallback when Cloudflare Free AI quota is exhausted",async()=>{
  const handler=createAgentAnalysisHandler({
    env:{PPC_DATA_WORKER_URL:"https://data.example",PPC_DATA_WORKER_SECRET:"secret"},
    fetchImpl:async()=>new Response(JSON.stringify({status:"complete",mode:"deterministic",reason:"Cloudflare Workers Free daily Neuron allocation is exhausted; no paid fallback was attempted."}),{status:200}),
  });
  const res=responseRecorder();
  await handler(request({asset:{symbol:"EXM",chainId:8453,contractAddress:"0x1111111111111111111111111111111111111111"},evidence:[{title:"Filing"}]}),res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.mode,"deterministic");
  assert.match(res.body.reason,/no paid fallback/);
});

test("returns a safe transport diagnostic when the data Worker request aborts",async()=>{
  const handler=createAgentAnalysisHandler({
    env:{PPC_DATA_WORKER_URL:"https://data.example",PPC_DATA_WORKER_SECRET:"secret"},
    fetchImpl:async()=>{const error=new Error("private upstream detail");error.name="TimeoutError";throw error;},
  });
  const res=responseRecorder();
  await handler(request({asset:{symbol:"EXM",chainId:8453,contractAddress:"0x1111111111111111111111111111111111111111"},evidence:[{title:"Filing"}]}),res);
  assert.equal(res.statusCode,502);
  assert.equal(res.body.detail,"TimeoutError");
  assert.equal(res.body.reason,"Agent inference service is temporarily unavailable");
  assert.equal(JSON.stringify(res.body).includes("private upstream detail"),false);
});

test("rejects missing or unverified Base asset identity before contacting the data worker",async()=>{
  let called=false;
  const handler=createAgentAnalysisHandler({
    env:{PPC_DATA_WORKER_URL:"https://data.example",PPC_DATA_WORKER_SECRET:"secret"},
    fetchImpl:async()=>{called=true;return new Response("{}",{status:200});},
  });
  const res=responseRecorder();
  await handler(request({asset:{symbol:"EXM"},evidence:[{title:"Filing"}]}),res);
  assert.equal(res.statusCode,400);
  assert.equal(called,false);
});

test("rejects a missing Base chain ID or contract address before contacting the data worker",async()=>{
  let called=false;
  const handler=createAgentAnalysisHandler({
    env:{PPC_DATA_WORKER_URL:"https://data.example",PPC_DATA_WORKER_SECRET:"secret"},
    fetchImpl:async()=>{called=true;return new Response("{}",{status:200});},
  });
  for(const asset of [
    {symbol:"EXM",contractAddress:"0x1111111111111111111111111111111111111111"},
    {symbol:"EXM",chainId:8453},
    {symbol:"EXM",chainId:1,contractAddress:"0x1111111111111111111111111111111111111111"},
  ]){
    const res=responseRecorder();
    await handler(request({asset,evidence:[{title:"Filing"}]}),res);
    assert.equal(res.statusCode,400);
  }
  assert.equal(called,false);
});

test("requires a same-origin browser request and rejects missing Origin",async()=>{
  let called=false;
  const handler=createAgentAnalysisHandler({
    env:{PPC_DATA_WORKER_URL:"https://data.example",PPC_DATA_WORKER_SECRET:"secret"},
    fetchImpl:async()=>{called=true;return new Response("{}",{status:200});},
  });
  const req={method:"POST",url:"/api/agent-analysis",headers:{host:"ppc.example"},body:{asset:{chainId:8453,contractAddress:"0x1111111111111111111111111111111111111111"},evidence:[{title:"Filing"}]}};
  const res=responseRecorder();
  await handler(req,res);
  assert.equal(res.statusCode,403);
  assert.equal(called,false);
});

test("rejects oversized proxy payloads before contacting the data worker",async()=>{
  let called=false;
  const handler=createAgentAnalysisHandler({
    env:{PPC_DATA_WORKER_URL:"https://data.example",PPC_DATA_WORKER_SECRET:"secret"},
    fetchImpl:async()=>{called=true;return new Response("{}",{status:200});},
  });
  const res=responseRecorder();
  await handler(request({asset:{chainId:8453,contractAddress:"0x1111111111111111111111111111111111111111"},evidence:[{excerpt:"x".repeat(25000)}]}),res);
  assert.equal(res.statusCode,413);
  assert.equal(called,false);
});


test("forwards an empty source list so the Worker can return read-only registry and DEX evidence", async () => {
  let forwardedBody;
  const handler = createAgentAnalysisHandler({
    env: { PPC_DATA_WORKER_URL: "https://data.example", PPC_DATA_WORKER_SECRET: "secret" },
    fetchImpl: async (url, options) => {
      forwardedBody = JSON.parse(options.body);
      return new Response(JSON.stringify({
        status: "unavailable",
        mode: "deterministic_fallback",
        reason: "Preview AI inference is not enabled",
        evidence: [{ id: "TREG1", title: "Verified registry record", url: "https://api.coinbase.com/v1/tokenized-stocks" }],
        readOnlyTools: { registry: "success", market: "no_base_pool" },
        toolsRetrievedAt: "2026-12-08T17:00:00.000Z",
      }), { status: 503 });
    },
  });
  const res = responseRecorder();
  await handler(request({
    asset: { symbol: "EXM", chainId: 8453, contractAddress: "0x1111111111111111111111111111111111111111" },
    evidence: [],
  }), res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(forwardedBody.evidence, []);
  assert.deepEqual(res.body.readOnlyTools, { registry: "success", market: "no_base_pool" });
  assert.equal(res.body.evidence[0].id, "TREG1");
});
