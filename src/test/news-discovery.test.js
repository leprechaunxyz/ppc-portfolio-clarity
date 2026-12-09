import test from "node:test";
import assert from "node:assert/strict";
import { loadNewsDiscovery } from "../api/news.js";

test("Research news discovery fetches a bounded 30-day corpus for the 7-day and 30-day sentiment filters",async()=>{
 const queries=[];
 const result=await loadNewsDiscovery([],["EXM"],"Example Corp",{
  now:"2026-12-09T12:00:00.000Z",
  maxConcurrency:1,
  sleep:async()=>{},
  fetchImpl:async url=>{
   queries.push(new URL(url).searchParams.get("q"));
   return {ok:true,status:200,text:async()=>"<rss><channel></channel></rss>"};
  },
 });
 assert.equal(result.lookbackDays,30);
 assert.equal(result.afterDate,"2026-11-09");
 assert.equal(queries.length,2);
 assert.ok(queries.every(query=>query.includes("after:2026-11-09")));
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
