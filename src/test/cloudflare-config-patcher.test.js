import test from "node:test";
import assert from "node:assert/strict";
import { patchCloudflareConfig } from "../scripts/cloudflare-config-patcher.mjs";

const generatedConfig = `import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "ppc-portfolio-clarity-preview",
    compatibilityDate: "2026-12-08",
    assets: {},
    env: {
      ASSETS: bindings.assets(),
    },
  }),
});
`;

test("Cloudflare config enables same-account Worker fetch and retains fail-closed RWA bindings", () => {
  const patched = patchCloudflareConfig(generatedConfig);
  assert.match(patched, /compatibilityFlags: \["global_fetch_strictly_public"\]/);
  assert.ok(patched.includes("PPC_DATA_WORKER_URL: bindings.text"));
  assert.match(patched, /RWA_ALLOWED_COUNTRIES: bindings\.text/);
  assert.match(patched, /RWA_BLOCKED_COUNTRIES: bindings\.text/);
  assert.match(patched, /RWA_ASSET_RULES: bindings\.text/);
  assert.equal(patchCloudflareConfig(patched), patched);
});

test("Cloudflare config appends the Worker fetch flag without dropping existing flags", () => {
  const config = generatedConfig.replace(
    'compatibilityDate: "2026-12-08",',
    'compatibilityDate: "2026-12-08",\n    compatibilityFlags: ["nodejs_compat"],'
  );
  const patched = patchCloudflareConfig(config);
  assert.match(patched, /compatibilityFlags: \["nodejs_compat", "global_fetch_strictly_public"\]/);
});

test("Cloudflare config patch fails closed when the generated shape is unknown", () => {
  assert.throws(() => patchCloudflareConfig("export default {};"), /ASSETS binding/);
  assert.throws(() => patchCloudflareConfig('ASSETS: bindings.assets(),'), /compatibilityDate/);
});
