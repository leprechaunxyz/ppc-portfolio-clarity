const POSITIVE = [
  ["beats",1.4],["beat estimates",1.5],["growth",0.7],["grew",0.7],["record revenue",1.5],["record profit",1.5],
  ["profitability",1],["profitable",1],["upgrade",1],["raised guidance",1.4],["raises outlook",1.4],["strong demand",1.2],
  ["approval",0.8],["approved",1],["launch",0.4],["partnership",0.4],["expansion",0.5],["surge",1.2],["rally",0.8],
  ["recovery",0.8],["debt reduction",0.9],["buyback",0.6],["dividend increase",1],[ "positive",0.6],["exceeds",0.8]
];
const NEGATIVE = [
  ["misses",1.2],["missed estimates",1.5],["decline",0.7],["declined",0.7],["loss",0.9],["losses",0.9],
  ["layoff",1],["layoffs",1],["downgrade",1],["cuts guidance",1.5],["lowers outlook",1.5],["weak demand",1.2],
  ["investigation",0.8],["lawsuit",0.9],["fraud",1.5],["bankruptcy",1.8],["default",1.5],["recall",1],
  ["breach",1],[ "fine",0.7],["penalty",0.7],["plunge",1.4],["selloff",1.1],["crisis",1.3],
  ["negative",0.6],["warning",0.7],["shortfall",1],["halt",0.8],["suspension",1],["resignation",0.5]
];
const DAY = 86400000;
function dateOf(value) {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : null;
}
function publishedAtOf(item) {
  return item?.publishedAt || item?.published_at || item?.pubDate || item?.published || item?.filedAt || item?.filed_at || item?.filingDate || item?.filing_date || item?.date || item?.createdAt || item?.created_at || null;
}
function normalizedText(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
function hasSourceLink(item) {
  try {
    const url = new URL(String(item?.url || item?.sourceUrl || item?.source_url || ""));
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}
function classify(item) {
  const text = normalizedText([item.title,item.description,item.excerpt,item.summary].filter(Boolean).join(" "));
  if (!text) return { score:0, strength:0 };
  let positive=0,negative=0;
  for (const [term,weight] of POSITIVE) if ((" "+text+" ").includes(" "+term+" ")) positive+=weight;
  for (const [term,weight] of NEGATIVE) if ((" "+text+" ").includes(" "+term+" ")) negative+=weight;
  const raw=positive-negative;
  const score=Math.max(-1,Math.min(1,raw/2.4));
  return {score,strength:Math.min(1,Math.abs(raw)/2.4)};
}
function sourceWeight(item) {
  const source=String(item.source||item.publisher||"").toLowerCase();
  const kind=String(item.kind||item.type||"").toLowerCase();
  if (kind.includes("filing") || /sec edgar|issuer|company investor relations|official/.test(source)) return 1.5;
  return 1;
}
// Deduplicates syndicated stories by normalized headline before scoring; only source-linked records qualify.
function dedupeKey(item) {
  const url=String(item.url||item.sourceUrl||item.source_url||"").trim().toLowerCase().replace(/[?#].*$/,"").replace(/\/$/,"");
  return normalizedText(item.title) || url;
}
function labelFor(score) {
  if (score<=-60) return "Very bearish";
  if (score<=-20) return "Bearish";
  if (score<20) return "Neutral";
  if (score<60) return "Bullish";
  return "Very bullish";
}
function analyseWindow(records,start,end) {
  const seen=new Set(),used=[];
  for (const item of records) {
    if (!item || !item.title || !hasSourceLink(item)) continue;
    const publishedAt=publishedAtOf(item);
    const timestamp=dateOf(publishedAt);
    if (timestamp===null || timestamp<start || timestamp>end) continue;
    const key=dedupeKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const tone=classify(item);
    const weight=sourceWeight(item);
    used.push({title:String(item.title).slice(0,240),source:String(item.source||item.publisher||"Source").slice(0,100),url:String(item.url||item.sourceUrl||item.source_url||""),publishedAt:new Date(timestamp).toISOString(),score:tone.score,weight,kind:String(item.kind||item.type||"news")});
  }
  const weighted=used.reduce((sum,item)=>sum+item.score*item.weight,0);
  const weightTotal=used.reduce((sum,item)=>sum+item.weight,0);
  const score=weightTotal?Math.round(weighted/weightTotal*100):null;
  const positive=used.filter(item=>item.score>0.18).length;
  const negative=used.filter(item=>item.score< -0.18).length;
  const neutral=used.length-positive-negative;
  const hasMaterialConflict=positive>0&&negative>0&&Math.min(positive,negative)/Math.max(positive,negative)>=0.3;
  return {score,label:score===null?"Insufficient evidence":labelFor(score),count:used.length,positive,negative,neutral,hasMaterialConflict,items:used.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)),primaryCount:used.filter(item=>item.weight>1).length,latestAt:used.length?used.reduce((latest,item)=>Math.max(latest,Date.parse(item.publishedAt)),0):null};
}
export function buildResearchSentiment({items=[],filings=[],agentEvidence=[],windowDays=7,now=Date.now()}={}) {
  const days=[7,30].includes(Number(windowDays))?Number(windowDays):7;
  const current=Number.isFinite(Date.parse(now))?Date.parse(now):Number(now);
  const end=Number.isFinite(current)?current:Date.now();
  const records=[
    ...(Array.isArray(items)?items:[]),
    ...(Array.isArray(filings)?filings.map(item=>({...item,kind:"filing",source:item.source||"SEC EDGAR"})):[]),
    ...(Array.isArray(agentEvidence)?agentEvidence.map(item=>({...item,title:item?.title||item?.headline||item?.claim||item?.label,description:item?.description||item?.summary||item?.excerpt||item?.snippet,source:item?.source||item?.publisher||item?.provider||"Research evidence",url:item?.url||item?.sourceUrl||item?.source_url,kind:item?.kind||item?.type||"research-evidence",publishedAt:item?.publishedAt||item?.published_at||item?.pubDate||item?.published||item?.filedAt||item?.filed_at||item?.filingDate||item?.filing_date||item?.date||item?.createdAt||item?.created_at||null})):[])
  ];
  const currentWindow=analyseWindow(records,end-days*DAY,end);
  const previousWindow=analyseWindow(records,end-2*days*DAY,end-days*DAY-1);
  const signalCount=currentWindow.positive+currentWindow.negative;
  const enough=currentWindow.count>=3&&signalCount>=2;
  const stale=currentWindow.latestAt===null || end-currentWindow.latestAt>days*DAY;
  let trend="Not enough history";
  if (currentWindow.score!==null&&previousWindow.score!==null&&previousWindow.count>=3
    && previousWindow.positive+previousWindow.negative>=2) {
    const delta=currentWindow.score-previousWindow.score;
    trend=delta>=12?"More bullish":delta<=-12?"More bearish":"Little change";
  }
  const score=enough&&!stale?currentWindow.score:null;
  const olderKeys=new Set();
  for (const item of records) {
    if (!item || !item.title || !hasSourceLink(item)) continue;
    const timestamp=dateOf(publishedAtOf(item));
    const key=dedupeKey(item);
    if (timestamp!==null && timestamp<end-days*DAY && key) olderKeys.add(key);
  }
  const olderThanWindowCount=olderKeys.size;
  const insufficientReason=currentWindow.count<3
    ? olderThanWindowCount>0 ? "The available coverage is too old for this sentiment window." : "At least three unique, dated, source-linked items are needed for a sentiment reading."
    : signalCount<2
      ? "At least two sources need a detectable positive or negative tone; neutral headlines alone do not establish sentiment."
      : stale ? "The available coverage is too old for a current reading." : "";
  const evidence=currentWindow.items;
  return {
    windowDays:days,score,label:score===null?"Insufficient evidence":currentWindow.hasMaterialConflict?"Mixed signals":currentWindow.label,
    trend:score===null?"Unavailable":trend,count:currentWindow.count,
    positive:currentWindow.positive,negative:currentWindow.negative,neutral:currentWindow.neutral,signalCount,
    primaryCount:currentWindow.primaryCount,latestAt:currentWindow.latestAt?new Date(currentWindow.latestAt).toISOString():null,
    insufficientReason,conflicting:currentWindow.hasMaterialConflict,
    evidence:evidence.slice(0,12),
    methodology:"Deterministic headline and description tone scan. Unique, dated, source-linked items only; official filings and issuer sources receive 1.5× weight. This measures reported article tone, not price direction, truth, investment merit or advice."
  };
}
