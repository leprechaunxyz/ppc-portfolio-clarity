exit 0
[stdout cut: the last 4000 of 14728 bytes]
aps history at 30", () => {
  assert.ok(frontend.includes('valid.length!==backup.snapshots.length'));
  assert.ok(frontend.includes('byId.set(v.id,{...v,account:n.account.toLowerCase()})'));
  assert.ok(frontend.includes('.slice(0,30)'));
  assert.ok(frontend.includes('file.size>2e6'));
});

test("exposure backup restore rechecks wallet identity after asynchronous file read", () => {
  assert.ok(frontend.includes('const fileText=await file.text();if(exposureHistoryKey()!==key)'));
  assert.ok(frontend.includes('Wallet changed while reading the backup; reconnect and try again'));
});

test("exposure history reads reject corrupted or non-array storage instead of overwriting it", () => {
  assert.ok(frontend.includes('function readExposureHistory(key){const raw=localStorage.getItem(key);if(raw==null||raw==="")return[];const parsed=JSON.parse(raw);if(!Array.isArray(parsed))throw new Error("Saved exposure history is corrupted; export or clear the damaged entry before continuing");return parsed}'));
  assert.ok(frontend.includes('p=readExposureHistory(l)}catch(err){i&&(i.textContent=err.message);w(err.message);return}'));
});

test("exposure history writes verify persisted bytes and surface storage failures", () => {
  assert.ok(frontend.includes('function writeExposureHistory(key,records){const serialized=JSON.stringify(records);localStorage.setItem(key,serialized);if(localStorage.getItem(key)!==serialized)throw new Error("Snapshot storage verification failed; no successful save can be confirmed");return true}'));
  assert.ok(frontend.includes('Could not save snapshot: "+(err?.message||"browser storage unavailable")'));
  assert.ok(frontend.includes('Could not remove snapshot: "+(err?.message||"browser storage unavailable")'));
});

test("snapshot restore uses validated reads and verified writes", () => {
  assert.ok(frontend.includes('const existing=readExposureHistory(key),current=existing.filter'));
  assert.ok(frontend.includes('writeExposureHistory(key,restored)'));
});

test("corrupt exposure history exposes wallet-scoped raw export and explicit clear controls", () => {
  assert.ok(frontend.includes('data-export-exposure-raw'));
  assert.ok(frontend.includes('data-clear-exposure-corrupt'));
  assert.ok(frontend.includes('ppc-exposure-history-raw-recovery'));
  assert.ok(frontend.includes('Download the original wallet-scoped storage value before clearing it.'));
});

test("corrupt history clear refuses readable data and verifies removal", () => {
  assert.ok(frontend.includes('if(valid){w("History is readable; refusing to clear it as corrupted");return}'));
  assert.ok(frontend.includes('localStorage.removeItem(key);if(localStorage.getItem(key)!==null)throw new Error("Storage removal could not be verified")'));
  assert.ok(frontend.includes('Damaged history cleared for this wallet only'));
});

test("damaged exposure history cannot be cleared until its raw recovery export is triggered", () => {
  assert.ok(frontend.includes('exposureRawRecoveryExportedFor=key;w("Downloaded raw wallet history for recovery")'));
  assert.ok(frontend.includes('if(exposureRawRecoveryExportedFor!==key){w("Download the raw recovery file before clearing damaged history");return}'));
});


test("exposure backup restore strictly validates snapshot identity, wallet, value, timestamp and record arrays", () => {
  assert.ok(frontend.includes('v.id.trim().length>0&&v.id.length<=128'));
  assert.ok(frontend.includes('typeof v.account==="string"&&/^0x[a-f0-9]{40}$/i.test(v.account)&&v.account.toLowerCase()===n.account.toLowerCase()'));
  assert.ok(frontend.includes('v.issuers.every(item=>item&&typeof item==="object"&&!Array.isArray(item))'));
  assert.ok(frontend.includes('v.positions.every(item=>item&&typeof item==="object"&&!Array.isArray(item))'));
  assert.ok(frontend.includes('typeof v.total==="number"&&Number.isFinite(v.total)&&v.total>=0'));
  assert.ok(frontend.includes('typeof v.createdAt==="string"&&Number.isFinite(Date.parse(v.createdAt))'));
});