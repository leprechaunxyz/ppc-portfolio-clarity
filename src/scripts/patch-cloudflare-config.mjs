import { readFileSync, writeFileSync } from "node:fs";

const configPath = new URL("../cloudflare.config.ts", import.meta.url);
let source = readFileSync(configPath, "utf8");
const marker = "ASSETS: bindings.assets(),";
const workerFetchFlag = "global_fetch_strictly_public";

if (!source.includes(marker)) {
  throw new Error("Could not locate the generated ASSETS binding in cloudflare.config.ts; refusing to patch an unknown config.");
}

const declarations = [
  'PPC_DATA_WORKER_URL: bindings.text("https://ppc-clarity-data-preview.leprechaunxyz.workers.dev"),',
  'RWA_ALLOWED_COUNTRIES: bindings.text(process.env.RWA_ALLOWED_COUNTRIES || ""),',
  'RWA_BLOCKED_COUNTRIES: bindings.text(process.env.RWA_BLOCKED_COUNTRIES || ""),',
  'RWA_ASSET_RULES: bindings.text(process.env.RWA_ASSET_RULES || ""),',
];

for (const declaration of declarations) {
  const name = declaration.slice(0, declaration.indexOf(":"));
  if (!source.includes(name + ":")) {
    source = source.replace(marker, marker + "\n          " + declaration);
  }
}

if (!source.includes(workerFetchFlag)) {
  const existingFlags = source.match(/compatibilityFlags:\\s*\\[([^\\]]*)\\]/);
  if (existingFlags) {
    const entries = existingFlags[1].trim();
    const nextEntries = entries ? entries + ', "' + workerFetchFlag + '"' : '"' + workerFetchFlag + '"';
    source = source.replace(existingFlags[0], 'compatibilityFlags: [' + nextEntries + ']');
  } else {
    const dateProperty = source.match(/compatibilityDate:\\s*["'][^"']+["'],?/);
    if (!dateProperty) {
      throw new Error("Could not locate compatibilityDate in generated cloudflare.config.ts; refusing to patch an unknown config.");
    }
    source = source.replace(dateProperty[0], dateProperty[0] + '\\n          compatibilityFlags: ["' + workerFetchFlag + '"],');
  }
}

writeFileSync(configPath, source);
console.log("Declared fail-closed RWA bindings and same-account Workers fetch compatibility.");
