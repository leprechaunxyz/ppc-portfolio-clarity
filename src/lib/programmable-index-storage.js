import { validateProgrammableIndex } from "./programmable-index.js";

export const PROGRAMMABLE_INDEX_STORAGE_KEY = "ppc:programmable-indexes:v1";

function normalizeSavedIndex(record) {
  if (!record || typeof record !== "object" || Array.isArray(record) || typeof record.id !== "string" || !record.id.trim()) return null;
  try {
    const valid = validateProgrammableIndex(record);
    return {
      ...valid,
      id: record.id.trim(),
      updatedAt: typeof record.updatedAt === "string" && Number.isFinite(Date.parse(record.updatedAt))
        ? new Date(record.updatedAt).toISOString()
        : null,
      version: 1,
    };
  } catch {
    return null;
  }
}

export function readSavedIndexes(storage, key = PROGRAMMABLE_INDEX_STORAGE_KEY) {
  if (!storage || typeof storage.getItem !== "function") return [];
  try {
    const raw = storage.getItem(key);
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
