import test from "node:test";
import assert from "node:assert/strict";
import { loadNewsDiscovery } from "../api/news.js";

test("Research news discovery uses one combined issuer-name/ticker query for a bounded 30-day corpus",async()=>{
 const queries=[];
 const result=await loadNewsDiscovery([{ticker:"EXM",title:"Example Corp"}],[],"",{
  now:"2026-12-09T12:00:00.000Z",
  sleep:async()=>{},
  fetchImpl:async url=>{
   queries.push(new URL(url).searchParams.get("q"));
   return {ok:true,status:200,text:async()=>"<rss><channel></channel></rss>"};
  },
 });
 assert.equal(result.lookbackDays,30);
 assert.equal(result.afterDate,"2026-11-09");
 assert.equal(result.concurrency,1);
 assert.equal(queries.length,1);
 assert.ok(queries[0].includes('"Example Corp" OR EXM'));
 assert.ok(queries[0].includes("after:2026-11-09"));
});

test("Research news discovery clamps requested lookback to the supported 7-to-30-day range",async()=>{
 const result=await loadNewsDiscovery([],["EXM"],"",{
  now:"2026-12-09T12:00:00.000Z",
  lookbackDays:365,
  maxConcurrency:1,
  sleep:async()=>{},
  fetchImpl:async()=>({ok:true,status:200,text:async()=>"<rss><channel></channel></rss>"}),
 });
 assert.equal(result.lookbackDays,30);
 assert.equal(result.afterDate,"2026-11-09");
});


test("Research news discovery can also request the narrower seven-day corpus",async()=>{
 const result=await loadNewsDiscovery([],["EXM"],"",{
  now:"2026-12-09T12:00:00.000Z",
  lookbackDays:7,
  maxConcurrency:1,
  sleep:async()=>{},
  fetchImpl:async()=>({ok:true,status:200,text:async()=>"<rss><channel></channel></rss>"}),
 });
 assert.equal(result.lookbackDays,7);
 assert.equal(result.afterDate,"2026-12-02");
});


test("Research news discovery queues multiple issuer searches instead of parallelizing upstream requests by default",async()=>{
 let active=0,peak=0;
 const result=await loadNewsDiscovery([
  {ticker:"AAA",title:"Alpha Holdings"},
  {ticker:"BBB",title:"Beta Industries"},
 ],[],"",{
  now:"2026-12-09T12:00:00.000Z",
  sleep:async()=>{},
  fetchImpl:async()=>{
   active++;peak=Math.max(peak,active);
   await Promise.resolve();
   active--;
   return {ok:true,status:200,text:async()=>"<rss><channel></channel></rss>"};
  },
 });
 assert.equal(result.concurrency,1);
 assert.equal(peak,1);
});
