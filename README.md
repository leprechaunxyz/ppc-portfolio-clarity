# PPC Portfolio Clarity

Portfolio intelligence for Web3 assets. This repository contains the application source recovered from the verified production deployment.

## Application source

The Vercel application root is `src/`.

## Build

```bash
cd src
npm install
npm run build
```

## Isolated Cloudflare preview

The Cloudflare Workers Builds configuration for `ppc-portfolio-clarity-preview` runs from `/src`. It executes the same validation, native Next.js build, route smoke checks, Vinext initialization, fail-closed policy binding patch, and Cloudflare bundle build used by the compatibility workflow before deploying only the isolated preview Worker. This does not deploy the production application.
