import { readFileSync, writeFileSync } from "node:fs";

const configPath = new URL("../cloudflare.config.ts", import.meta.url);
let source = readFileSync(configPath, "utf8");
const marker = "ASSETS: bindings.assets(),";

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

writeFileSync(configPath, source);
console.log("Declared server-side RWA policy bindings (empty values remain fail-closed).");
