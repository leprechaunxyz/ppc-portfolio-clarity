import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Cloud Sync exposes scheduled agent findings and monitoring health", () => {
  const component = read("../app/components/CloudSync.js");
  const worker = read("../workers/ppc-clarity-data.js");
  assert.match(component, /Recent agent findings/);
  assert.match(component, /Background monitoring health/);
  assert.match(component, /sync\.monitoringStatus/);
  assert.match(component, /Stock Intelligence Agent/);
  assert.match(component, /AssetIdentity/);
  assert.match(component, /Base wallet transfers/);
  assert.match(component, /tokenAddress:sync\?\.watchlist\?\.find/);
  assert.ok(component.includes("?.address||undefined"));
  assert.match(component, /transfer_status/);
  assert.match(worker, /async scheduled\(controller,env,ctx\)/);
  assert.match(worker, /\/api\/news\?symbols=/);
});
