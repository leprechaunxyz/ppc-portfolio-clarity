import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Cloud Sync exposes scheduled agent findings and monitoring health", () => {
  const component = read("../app/components/CloudSync.js");
  const worker = read("../workers/ppc-clarity-data.js");
  const research = read("../app/components/NativePage.js");
  assert.match(component, /Recent agent findings/);
  assert.match(component, /Disconnect Cloud Sync/);
  assert.match(component, /clientRef\.current\.signOut\(\)/);
  assert.match(component, /Background monitoring health/);
  assert.match(component, /sync\.monitoringStatus/);
  assert.match(component, /Stock Intelligence Agent/);
  assert.match(component, /AssetIdentity/);
  assert.match(component, /Base wallet transfers/);
  assert.match(component, /transferMonitoringIntervalMinutes/);
  assert.match(component, /Base transfers: every/);
  assert.match(component, /const asset=watchlist\.find/);
  assert.match(component, /const tokenAddress=asset\?\.address\|\|asset\?\.token_address\|\|asset\?\.tokenAddress/);
  assert.match(component, /JSON\.stringify\(\{symbol,tokenAddress,enabled,minPriority:"all"\}\)/);
  assert.match(component, /transfer_status/);
  assert.match(research, /complete scan and a unique contract match in the complete Base registry/);
  assert.match(research, /Base wallet transfers:/);
  assert.match(research, /transferMonitoringIntervalMinutes/);
  assert.match(research, /transfer_last_scanned_block/);
  assert.match(worker, /async scheduled\(controller,env,ctx\)/);
  assert.match(worker, /\/api\/news\?symbols=/);
});


test("Watchlist exposes independent wallet-scoped alert controls for each saved verified asset", () => {
  const page = read("../app/watchlist/page.js");
  const styles = read("../app/watchlist/watchlist.module.css");
  assert.match(page, /aria-label=\{"Enable alerts for " \+ company\.name\}/);
  assert.match(page, /checked=\{alertsEnabled\}/);
  assert.match(page, /onChange=\{event => toggleAssetAlert\(company, event\.target\.checked\)\}/);
  assert.match(page, /method: enabled \? "POST" : "DELETE"/);
  assert.match(page, /tokenAddress: company\.address/);
  assert.match(page, /credentials: "include"/);
  assert.match(page, /Enable Cloud Sync to turn on alerts/);
  assert.match(page, /className=\{styles\.remove\}/);
  assert.match(styles, /\.alertToggle/);
  assert.match(styles, /\.alertHint/);
});
