# PPC — Programmable Portfolio Clarity

**Hackathon track: Programmable Stock Markets**

PPC is a programmable portfolio workspace for supported tokenized stocks on Base. Users create custom stock indexes, set target allocations, cash reserves, concentration caps and rebalance drift rules, then simulate portfolio changes before taking any action.

The current submission MVP is **Index Studio**: build and save a basket from the verified Base token registry, validate its allocation rules, inspect target-vs-current exposure and simulate the proposed BUY/SELL deltas. Saved indexes are browser-local in this MVP; they are not onchain index tokens or shared across devices.

AI/LLM/agent work from the earlier Agentic Stock Finance direction is **parked, not deleted**. It remains in source, tests and documentation but is not part of the active submission path.

## Product guardrails

- Base Mainnet only (chain ID 8453); token identity is contract-address based.
- Demo fallback assets are explicitly labelled illustrative and cannot be traded.
- Rebalance simulations are not executable quotes or submitted orders.
- Any real trade remains conditional on a configured, supported provider, fresh firm quote, issuer policy and eligibility checks, exact transaction simulation and an explicit wallet signature.
- No custody, standing approvals or autonomous execution.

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
