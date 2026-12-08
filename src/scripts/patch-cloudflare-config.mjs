import { readFileSync, writeFileSync } from "node:fs";
import { patchCloudflareConfig } from "./cloudflare-config-patcher.mjs";

const configPath = new URL("../cloudflare.config.ts", import.meta.url);
const source = patchCloudflareConfig(readFileSync(configPath, "utf8"));

writeFileSync(configPath, source);
console.log("Declared server-side RWA policy bindings and enabled same-account Worker fetch compatibility.");
