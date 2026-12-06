import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rollupOptions: {
      preserveEntrySignatures: "strict",
      input: {
        index: "index.html",
        appkit: "appkit.js",
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "appkit" ? "assets/appkit-B-f3Virz.js" : "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
      },
    },
  },
  server: { host: "0.0.0.0" },
});
