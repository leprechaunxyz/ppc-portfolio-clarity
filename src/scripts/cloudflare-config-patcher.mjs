export function patchCloudflareConfig(input) {
  let source = String(input);
  const marker = "ASSETS: bindings.assets(),";

  if (!source.includes(marker)) {
    throw new Error("Could not locate the generated ASSETS binding in cloudflare.config.ts; refusing to patch an unknown config.");
  }

  const declarations = [
    'PPC_DATA_WORKER_URL: bindings.text(process.env.PPC_DATA_WORKER_URL || ""),',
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

  const fetchFlag = "global_fetch_strictly_public";
  if (!source.includes(fetchFlag)) {
    const flagsPattern = /(^[ \t]*compatibilityFlags:\s*\[)([\s\S]*?)(\],?)/m;
    const flagsMatch = source.match(flagsPattern);

    if (flagsMatch) {
      const existing = flagsMatch[2].trim().replace(/,\s*$/, "");
      const values = existing ? existing + ', "' + fetchFlag + '"' : '"' + fetchFlag + '"';
      source = source.replace(flagsMatch[0], flagsMatch[1] + values + flagsMatch[3]);
    } else {
      const datePattern = /^[ \t]*compatibilityDate:\s*[^,\n]+,?$/m;
      const dateMatch = source.match(datePattern);
      if (!dateMatch) {
        throw new Error("Could not locate compatibilityDate in cloudflare.config.ts; refusing to enable same-account Worker fetch without a known config shape.");
      }
      const indent = dateMatch[0].match(/^[ \t]*/)[0];
      source = source.replace(dateMatch[0], dateMatch[0] + "\n" + indent + 'compatibilityFlags: ["' + fetchFlag + '"],');
    }
  }

  return source;
}
