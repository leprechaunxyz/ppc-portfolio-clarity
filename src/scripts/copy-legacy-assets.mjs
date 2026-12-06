import { cp, mkdir, readdir } from "node:fs/promises";
import path from "node:path";

const output = path.resolve(".legacy-build/assets");
const destination = path.resolve("public/assets");

await mkdir(destination, { recursive: true });
const files = await readdir(output);
if (!files.some((file) => file.startsWith("appkit-") && file.endsWith(".js"))) {
  throw new Error("Vite did not emit the required AppKit runtime chunk.");
}
for (const file of files) {
  if (/\.(?:js|css|woff2?|svg)$/.test(file)) {
    await cp(path.join(output, file), path.join(destination, file));
  }
}
console.log(`Prepared ${files.length} legacy runtime assets for the Next.js preview.`);
