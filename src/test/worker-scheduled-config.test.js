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
  assert.match(worker, /getUTCMinutes\(\)===0/);
  assert.match(worker, /hourly\?7:9/);
  assert.match(worker, /monitorBaseTransfers\(env,base,symbols,bySymbol,new Date\(\)\.toISOString\(\),hourly\?7:9\)/);
});
