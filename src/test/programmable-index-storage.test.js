import test from "node:test";
import assert from "node:assert/strict";
import {
  PROGRAMMABLE_INDEX_STORAGE_KEY,
  readSavedIndexes,
  upsertSavedIndex,
  removeSavedIndex,
  writeSavedIndexes,
  createVersionedIndex,
  compareIndexVersions,
  LEGACY_PROGRAMMABLE_INDEX_STORAGE_KEY,
} from "../lib/programmable-index-storage.js";

const address = "0x0000000000000000000000000000000000000001";
const otherAddress = "0x0000000000000000000000000000000000000002";
const record = (id, name = "Test basket", updatedAt = "2026-12-09T12:00:00.000Z") => ({
  id,
  name,
  constituents: [{ address, symbol: "AAA", weight: 100, maxWeight: 100 }],
  cashReserve: 0,
  maxConcentration: 100,
  driftThreshold: 5,
  updatedAt,
  version: 1,
});

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test("loads only validated saved baskets and safely handles malformed local storage", () => {
  const storage = memoryStorage({
    [PROGRAMMABLE_INDEX_STORAGE_KEY]: JSON.stringify([
      record("valid"),
      { ...record("bad-name"), name: "" },
      { ...record("bad-address"), constituents: [{ address: "not-an-address", weight: 100 }] },
      null,
    ]),
  });
  const saved = readSavedIndexes(storage);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, "valid");
  assert.equal(saved[0].version, 1);
  assert.deepEqual(readSavedIndexes(memoryStorage({ [PROGRAMMABLE_INDEX_STORAGE_KEY]: "{" })), []);
  assert.deepEqual(readSavedIndexes(memoryStorage({ [PROGRAMMABLE_INDEX_STORAGE_KEY]: JSON.stringify({ not: "an array" }) })), []);
  assert.deepEqual(readSavedIndexes(null), []);
});

test("saving replaces the same basket ID and prepends a new duplicate without overwriting its source", () => {
  const first = record("first");
  const second = record("second", "Another basket");
  const updated = upsertSavedIndex([first, second], { ...first, name: "Renamed basket" });
  assert.equal(updated.length, 2);
  assert.equal(updated[0].name, "Renamed basket");
  assert.equal(updated[1].id, "second");
  const duplicate = upsertSavedIndex(updated, { ...updated[0], id: "copy", name: "Renamed basket copy" });
  assert.equal(duplicate.length, 3);
  assert.equal(duplicate[0].id, "copy");
  assert.equal(duplicate[1].id, "first");
});

test("rejects invalid baskets before they can be written", () => {
  assert.throws(() => upsertSavedIndex([], { ...record("invalid"), constituents: [{ address: otherAddress, weight: 60 }] }), /invalid and cannot be saved/i);
  assert.throws(() => upsertSavedIndex([], { ...record(""), id: "" }), /invalid and cannot be saved/i);
});

test("writes and reloads normalized baskets and removes only the requested ID", () => {
  const storage = memoryStorage();
  const saved = writeSavedIndexes(storage, [record("first"), record("second", "Second basket")]);
  assert.equal(saved.length, 2);
  assert.deepEqual(readSavedIndexes(storage), saved);
  const remaining = removeSavedIndex(saved, "first");
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, "second");
  writeSavedIndexes(storage, remaining);
  assert.deepEqual(readSavedIndexes(storage).map((item) => item.id), ["second"]);
});

test("reports unavailable browser storage instead of claiming a save succeeded", () => {
  assert.throws(() => writeSavedIndexes(null, [record("first")]), /storage is unavailable/i);
  assert.deepEqual(removeSavedIndex(null, "first"), []);
});


test("creates immutable index versions only when the canonical definition changes",()=>{
 const initial=createVersionedIndex([],{name:"Versioned basket",constituents:[{address,symbol:"AAA",weight:100,maxWeight:100}],cashReserve:0,maxConcentration:100,driftThreshold:5},"versioned","2026-12-10T10:00:00.000Z");
 assert.equal(initial.version,1);
 assert.equal(initial.versions.length,1);
 const unchanged=createVersionedIndex([initial],{name:"Versioned basket",constituents:[{address,symbol:"AAA",weight:100,maxWeight:100}],cashReserve:0,maxConcentration:100,driftThreshold:5},"versioned","2026-12-10T10:01:00.000Z");
 assert.equal(unchanged.version,1);
 const changed=createVersionedIndex([initial],{name:"Versioned basket",constituents:[{address,symbol:"AAA",weight:90,maxWeight:100},{address:otherAddress,symbol:"BBB",weight:10,maxWeight:100}],cashReserve:0,maxConcentration:100,driftThreshold:5},"versioned","2026-12-10T10:02:00.000Z");
 assert.equal(changed.version,2);
 assert.equal(changed.versions.length,2);
 const diff=compareIndexVersions(changed,1,2);
 assert.ok(diff.some(item=>item.field==="constituent.weight"&&item.address===address));
 assert.ok(diff.some(item=>item.field==="constituent"&&item.change==="added"&&item.address===otherAddress));
});

test("migrates legacy local index records into a first version snapshot",()=>{
 const storage=memoryStorage({[LEGACY_PROGRAMMABLE_INDEX_STORAGE_KEY]:JSON.stringify([record("legacy")])});
 const loaded=readSavedIndexes(storage);
 assert.equal(loaded.length,1);
 assert.equal(loaded[0].version,1);
 assert.equal(loaded[0].versions.length,1);
 assert.equal(loaded[0].versions[0].version,1);
});
