import test from "node:test";
import assert from "node:assert/strict";
import { buildResearchSentiment } from "../lib/research-sentiment.js";

const now="2026-12-09T12:00:00.000Z";
const sample=[
 {title:"Company beats estimates with record revenue growth",source:"Publisher A",publishedAt:"2026-12-08T10:00:00Z",url:"https://a.example/story"},
 {title:"Strong demand drives expansion",source:"Publisher B",publishedAt:"2026-12-07T10:00:00Z",url:"https://b.example/story"},
 {title:"Company raises guidance after profit growth",source:"Publisher C",publishedAt:"2026-12-06T10:00:00Z",url:"https://c.example/story"},
 {title:"Company faces lawsuit and investigation",source:"Publisher D",publishedAt:"2026-12-05T10:00:00Z",url:"https://d.example/story"},
 {title:"Company cuts guidance after weak demand",source:"Publisher E",publishedAt:"2026-11-20T10:00:00Z",url:"https://e.example/story"},
];

test("builds deterministic 7-day sentiment from unique dated sources",()=>{
 const a=buildResearchSentiment({items:sample,windowDays:7,now});
 const b=buildResearchSentiment({items:sample,windowDays:7,now});
 assert.deepEqual(a,b);
 assert.equal(a.count,4);
 assert.equal(a.score!==null,true);
 assert.equal(a.conflicting,true);
 assert.equal(a.label,"Mixed signals");
});

test("7-day and 30-day windows include only their own date boundaries",()=>{
 const seven=buildResearchSentiment({items:sample,windowDays:7,now});
 const thirty=buildResearchSentiment({items:sample,windowDays:30,now});
 assert.equal(seven.count,4);
 assert.equal(thirty.count,5);
});

test("deduplicates syndicated URLs and normalized titles",()=>{
 const result=buildResearchSentiment({items:[
  {title:"Company beats estimates",publishedAt:"2026-12-08T10:00:00Z",url:"https://news.example/a?utm_source=one"},
  {title:"Company beats estimates",publishedAt:"2026-12-08T10:00:00Z",url:"https://news.example/a?utm_source=two"},
  {title:"Company beats estimates",publishedAt:"2026-12-08T10:00:00Z",url:""},
  {title:"Company beats estimates",publishedAt:"2026-12-08T10:00:00Z",url:""},
 ],now});
 assert.equal(result.count,1);
});

test("returns insufficient evidence for sparse, undated, future-dated or stale-only corpora",()=>{
 const sparse=buildResearchSentiment({items:sample.slice(0,2),now});
 assert.equal(sparse.score,null);
 assert.match(sparse.insufficientReason,/three unique/);
 const undated=buildResearchSentiment({items:[{title:"Good growth"}],now});
 assert.equal(undated.count,0);
 const future=buildResearchSentiment({items:[{title:"Good growth",publishedAt:"2027-01-01T00:00:00Z"}],now});
 assert.equal(future.count,0);
 const stale=buildResearchSentiment({items:[
  {title:"Good growth",publishedAt:"2026-11-01T10:00:00Z",url:"https://stale.example/a"},
  {title:"Strong demand",publishedAt:"2026-11-02T10:00:00Z",url:"https://stale.example/b"},
  {title:"Raises guidance",publishedAt:"2026-11-03T10:00:00Z",url:"https://stale.example/c"},
 ],windowDays:30,now});
 assert.equal(stale.score,null);
 assert.match(stale.insufficientReason,/too old/);
});

test("weights official filings above publisher stories and keeps neutral items in the sample",()=>{
 const result=buildResearchSentiment({items:[
  {title:"Business operations continue",source:"Publisher",publishedAt:"2026-12-08T10:00:00Z",url:"https://p.example/a"},
  {title:"Issuer beats estimates and raises guidance",source:"SEC EDGAR",kind:"filing",publishedAt:"2026-12-08T11:00:00Z",url:"https://sec.gov/a"},
  {title:"Strong demand drives growth",source:"Publisher",publishedAt:"2026-12-08T12:00:00Z",url:"https://p.example/b"},
 ],now});
 assert.equal(result.count,3);
 assert.equal(result.primaryCount,1);
 assert.equal(result.neutral,1);
 assert.ok(result.score>0);
});

test("neutral-only or one-directional-source coverage does not create a sentiment score",()=>{
 const neutral=buildResearchSentiment({items:[
  {title:"Company announces quarterly filing",publishedAt:"2026-12-08T10:00:00Z",url:"https://neutral.example/a"},
  {title:"Company provides routine business update",publishedAt:"2026-12-07T10:00:00Z",url:"https://neutral.example/b"},
  {title:"Company publishes investor presentation",publishedAt:"2026-12-06T10:00:00Z",url:"https://neutral.example/c"},
 ],now});
 assert.equal(neutral.count,3);
 assert.equal(neutral.signalCount,0);
 assert.equal(neutral.score,null);
 assert.equal(neutral.label,"Insufficient evidence");
 assert.match(neutral.insufficientReason,/neutral headlines alone/);
 const oneSignal=buildResearchSentiment({items:[
  {title:"Company beats estimates",publishedAt:"2026-12-08T10:00:00Z",url:"https://signal.example/a"},
  {title:"Company announces quarterly filing",publishedAt:"2026-12-07T10:00:00Z",url:"https://signal.example/b"},
  {title:"Company publishes investor presentation",publishedAt:"2026-12-06T10:00:00Z",url:"https://signal.example/c"},
 ],now});
 assert.equal(oneSignal.signalCount,1);
 assert.equal(oneSignal.score,null);
});

test("reports trend only when a previous comparable window has enough dated sources",()=>{
 const result=buildResearchSentiment({items:[
  ...sample,
  {title:"Company beats estimates",publishedAt:"2026-12-01T10:00:00Z",url:"https://old.example/a"},
  {title:"Strong demand supports growth",publishedAt:"2026-11-30T10:00:00Z",url:"https://old.example/b"},
  {title:"Raises guidance and records profits",publishedAt:"2026-11-29T10:00:00Z",url:"https://old.example/c"},
 ],now});
 assert.equal(result.trend,"More bearish");
 const noHistory=buildResearchSentiment({items:sample,now});
 assert.equal(noHistory.trend,"Not enough history");
});

test("historical neutral-only coverage cannot establish a sentiment trend",()=>{
 const result=buildResearchSentiment({items:[
  ...sample,
  {title:"Company announces routine quarterly filing",publishedAt:"2026-12-01T10:00:00Z",url:"https://history.example/a"},
  {title:"Company publishes investor presentation",publishedAt:"2026-11-30T10:00:00Z",url:"https://history.example/b"},
  {title:"Company provides routine business update",publishedAt:"2026-11-29T10:00:00Z",url:"https://history.example/c"},
 ],now});
 assert.equal(result.trend,"Not enough history");
});

test("keeps article tone distinct from trading or investment advice",()=>{
 const result=buildResearchSentiment({items:sample,now});
 assert.match(result.methodology,/not price direction.*advice/);
 assert.equal(result.evidence.every(item=>item.url!==""),true);
});


test("includes the exact window start and current instant while excluding records outside the window",()=>{
 const end=Date.parse(now);
 const start=end-7*86400000;
 const result=buildResearchSentiment({items:[
  {title:"Positive growth at exact window start",publishedAt:new Date(start).toISOString(),url:"https://boundary.example/start"},
  {title:"Positive growth at current instant",publishedAt:new Date(end).toISOString(),url:"https://boundary.example/end"},
  {title:"Positive growth just before window start",publishedAt:new Date(start-1).toISOString(),url:"https://boundary.example/before"},
  {title:"Positive growth in the future",publishedAt:new Date(end+1).toISOString(),url:"https://boundary.example/future"},
 ],windowDays:7,now});
 assert.equal(result.count,2);
 assert.deepEqual(result.evidence.map(item=>item.url).sort(),["https://boundary.example/end","https://boundary.example/start"]);
 assert.equal(result.score,null);
});


test("includes dated agent research evidence and accepts common publisher timestamp fields",()=>{
 const result=buildResearchSentiment({agentEvidence:[
  {title:"Company beats estimates and records revenue growth",source:"Publisher A",published_at:"2026-12-08T10:00:00Z",url:"https://agent.example/a"},
  {title:"Strong demand supports expansion",source:"Publisher B",pubDate:"2026-12-07T10:00:00Z",url:"https://agent.example/b"},
  {title:"Company cuts guidance after weak demand",source:"Issuer",filed_at:"2026-12-06T10:00:00Z",url:"https://agent.example/c"},
 ],windowDays:7,now});
 assert.equal(result.count,3);
 assert.notEqual(result.score,null);
 assert.equal(result.evidence.length,3);
});


test("30-day sentiment accepts current evidence older than seven days and rejects evidence older than 30 days",()=>{
 const recent=buildResearchSentiment({items:[
  {title:"Company beats estimates and grows revenue",publishedAt:"2026-11-25T10:00:00Z",url:"https://30d.example/a"},
  {title:"Strong demand supports expansion",publishedAt:"2026-11-24T10:00:00Z",url:"https://30d.example/b"},
  {title:"Company cuts guidance after weak demand",publishedAt:"2026-11-23T10:00:00Z",url:"https://30d.example/c"},
 ],windowDays:30,now});
 assert.notEqual(recent.score,null);
 assert.equal(recent.count,3);
 const stale=buildResearchSentiment({items:[
  {title:"Company beats estimates and grows revenue",publishedAt:"2026-11-01T10:00:00Z",url:"https://30d.example/old-a"},
  {title:"Strong demand supports expansion",publishedAt:"2026-10-31T10:00:00Z",url:"https://30d.example/old-b"},
  {title:"Company cuts guidance after weak demand",publishedAt:"2026-10-30T10:00:00Z",url:"https://30d.example/old-c"},
 ],windowDays:30,now});
 assert.equal(stale.score,null);
 assert.match(stale.insufficientReason,/too old/);
});
