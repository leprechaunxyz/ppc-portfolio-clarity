import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../workers/ppc-clarity-data.js", import.meta.url), "utf8");

test("scheduled company monitoring calls the canonical production API", () => {
  assert.match(worker, /const base="https:\/\/ppc-portfolio-clarity\.vercel\.app"/);
  assert.doesNotMatch(worker, /ppc-portfolio-clarity-[a-z0-9]+-leprechaunxyz-3113\.vercel\.app/);
});

test("scheduled push notifications target the native Research route with the asset preselected", () => {
  assert.match(worker, /url:"https:\/\/ppc-portfolio-clarity\.vercel\.app\/intelligence\?tab=research&q="/);
  assert.doesNotMatch(worker, /url:"https:\/\/ppc-portfolio-clarity\.vercel\.app\/#\/intelligence/);
});

test("Cloud Sync email delivery accepts normal addresses and formats message bodies", () => {
  assert.match(worker, /!\/\^\\S\+@\\S\+\\\.\\S\+\$\//);
  assert.doesNotMatch(worker, /!\/\^\\\\S\+@/);
  assert.match(worker, /join\("\\n\\n────────────\\n\\n"\)/);
  assert.doesNotMatch(worker, /join\("\\\\n/);
});


test("transfer monitoring is five-minute scheduled while news and registry work stay hourly", () => {
  assert.match(worker, /getUTCMinutes\\(\\)===0/);
  assert.match(worker, /hourly\\?15:20/);
  assert.match(worker, /monitorBaseTransfers\\(env,base,symbols,bySymbol,new Date\\(\\)\\.toISOString\\(\\),hourly\\?15:20\\)/);
});


test("Base transfer monitoring uses the Free-tier Transfers API with bounded pagination", () => {
  assert.match(worker, /alchemy_getAssetTransfers/);
  assert.match(worker, /maxCount:"0x3e8"/);
  assert.match(worker, /Date\.now\(\)-pendingUpdatedAt>8\*60\*1000/);
  assert.match(worker, /head-1500/);
  assert.doesNotMatch(worker, /baseRpcRequest\(env\.BASE_RPC_URL,"eth_getLogs"/);
});
