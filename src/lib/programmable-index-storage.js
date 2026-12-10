import { validateProgrammableIndex, fingerprintIndexDefinition, canonicalizeIndexDefinition, diffIndexDefinitions } from "./programmable-index.js";

export const PROGRAMMABLE_INDEX_STORAGE_KEY = "ppc:programmable-indexes:v2";
export const LEGACY_PROGRAMMABLE_INDEX_STORAGE_KEY = "ppc:programmable-indexes:v1";

function snapshotDefinition(definition, version, createdAt) {
  const normalized = validateProgrammableIndex(definition);
  const canonicalDefinition = canonicalizeIndexDefinition(normalized);
  return {
    version,
    createdAt,
    definition: canonicalDefinition,
    fingerprint: fingerprintIndexDefinition(canonicalDefinition),
  };
}

function normalizeSavedIndex(record) {
  if (!record || typeof record !== "object" || Array.isArray(record) || typeof record.id !== "string" || !record.id.trim()) return null;
  try {
    const valid = validateProgrammableIndex(record);
    const updatedAt = typeof record.updatedAt === "string" && Number.isFinite(Date.parse(record.updatedAt))
      ? new Date(record.updatedAt).toISOString()
      : new Date(0).toISOString();
    const rawVersions = Array.isArray(record.versions) ? record.versions : [];
    const versions = rawVersions.map((item) => {
      if (!item || !Number.isInteger(item.version) || item.version < 1 || !item.definition) return null;
      try {
        return snapshotDefinition(item.definition, item.version,
          typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt))
            ? new Date(item.createdAt).toISOString() : updatedAt);
      } catch { return null; }
    }).filter(Boolean).sort((a, b) => a.version - b.version);
    const latest = versions[versions.length - 1];
    if (!latest || latest.fingerprint !== fingerprintIndexDefinition(valid)) {
      const nextVersion = (latest?.version || 0) + 1;
      versions.push(snapshotDefinition(valid, nextVersion, updatedAt));
    }
    const compactVersions = versions.filter((item, index) => index === 0 || item.fingerprint !== versions[index - 1].fingerprint);
    compactVersions.forEach((item, index) => { item.version = index + 1; });
    return {
      ...valid,
      id: record.id.trim(),
      updatedAt,
      version: compactVersions.length,
      versions: compactVersions,
      definitionFingerprint: compactVersions[compactVersions.length - 1].fingerprint,
    };
  } catch {
    return null;
  }
}

export function readSavedIndexes(storage, key = PROGRAMMABLE_INDEX_STORAGE_KEY) {
  if (!storage || typeof storage.getItem !== "function") return [];
  try {
    const raw = storage.getItem(key) ?? (key === PROGRAMMABLE_INDEX_STORAGE_KEY
      ? storage.getItem(LEGACY_PROGRAMMABLE_INDEX_STORAGE_KEY) : null);
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed.map(normalizeSavedIndex).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function upsertSavedIndex(indexes, record) {
  const normalized = normalizeSavedIndex(record);
  if (!normalized) throw new Error("This basket is invalid and cannot be saved.");
  const existing = Array.isArray(indexes) ? indexes : [];
  return [normalized, ...existing.filter((item) => item?.id !== normalized.id)];
}

export function createVersionedIndex(indexes, definition, id, now = new Date().toISOString()) {
  const valid = validateProgrammableIndex(definition);
  const fingerprint = fingerprintIndexDefinition(valid);
  const existing = (Array.isArray(indexes) ? indexes : []).find((item) => item?.id === id);
  const priorVersions = Array.isArray(existing?.versions) ? existing.versions : [];
  const latest = priorVersions[priorVersions.length - 1];
  if (latest?.fingerprint === fingerprint) {
    return normalizeSavedIndex({ ...existing, ...valid, id, updatedAt: now });
  }
  const version = (latest?.version || 0) + 1;
  const snapshot = snapshotDefinition(valid, version, now);
  return normalizeSavedIndex({
    ...valid,
    id,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    version,
    versions: [...priorVersions, snapshot],
  });
}

export function compareIndexVersions(index, fromVersion, toVersion) {
  const versions = Array.isArray(index?.versions) ? index.versions : [];
  const from = versions.find((item) => item.version === Number(fromVersion));
  const to = versions.find((item) => item.version === Number(toVersion));
  if (!from || !to) throw new Error("The selected index versions are unavailable.");
  return diffIndexDefinitions(from.definition, to.definition);
}

export function removeSavedIndex(indexes, id) {
  const target = String(id || "");
  return (Array.isArray(indexes) ? indexes : []).filter((item) => item?.id !== target);
}

export function writeSavedIndexes(storage, indexes, key = PROGRAMMABLE_INDEX_STORAGE_KEY) {
  if (!storage || typeof storage.setItem !== "function") throw new Error("Browser storage is unavailable.");
  const safe = (Array.isArray(indexes) ? indexes : []).map(normalizeSavedIndex).filter(Boolean);
  storage.setItem(key, JSON.stringify(safe));
  return safe;
}