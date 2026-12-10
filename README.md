# Baskfolio — Programmable Portfolios on Base

**Hackathon track: Programmable Stock Markets**

Baskfolio is a programmable portfolio workspace for supported tokenized stocks on Base. Users create custom stock baskets, set target allocations, cash reserves, concentration caps and rebalance drift rules, then simulate portfolio changes before taking any action.

The current submission MVP is **Basket Builder** (also called Index Studio in technical code): build and save a basket from the verified Base token registry, validate its allocation rules, import current holdings from a Base wallet using a read-only, complete balance scan, inspect target-vs-current exposure and simulate proposed BUY/SELL deltas. Wallet imports require a usable value for every holding (recent DEX market observation or fresh issuer reference value); incomplete or partially priced scans are rejected. These values are estimates, not executable quotes. Saved baskets are browser-local in this MVP; they are not onchain index tokens or shared across devices.

AI/LLM/agent work from the earlier Agentic Stock Finance direction is **parked, not deleted**. It remains in source, tests and documentation but is not part of the active submission path.

![Baskfolio logo](src/public/baskfolio-mark.svg)

## Live preview

[Open the isolated Baskfolio preview](https://ppc-portfolio-clarity-preview.leprechaunxyz.workers.dev)

The preview is built from the `preview/cloudflare-workers-ready` branch. The current deployment passed the homepage and route smoke checks, including Portfolio, Basket Builder, Markets, Trade, Research and Cloud Sync.

## Suggested demo journey

1. Open **Basket Builder** and search for a company by name or ticker.
2. Add a few verified Base tokenized-stock assets, choose each target split and set a cash reserve.
3. Set the maximum allocation for one company and the rebalance alert threshold. Show the exact-100% validation and concentration guard.
4. Save the basket, duplicate it, reopen the saved version and remove a saved basket to demonstrate browser-local persistence.
5. Import a Base wallet address. The import is read-only and is accepted only when the registry and all token balance reads complete and every holding has a usable valuation reference.
6. Compare the current allocation with the target basket and run the rebalance simulation. Explain the proposed BUY/SELL deltas, cash adjustment, drift status and gross turnover.
7. Open Trade to show provider quote comparison and the safety status. Be explicit that an indicative quote is not an executable firm quote.

## Differentiation evidence

See [`src/docs/differentiation-evidence.md`](src/docs/differentiation-evidence.md) for the dated, source-backed competitor comparison, claim-to-implementation map, repeatable judge journey and explicit evidence boundaries. Baskfolio's defensible focus is user-authored portfolio constraints plus wallet-specific exposure and rebalance analysis—not an issuer-managed onchain index token.

## Product guardrails

- Base Mainnet only (chain ID 8453); token identity is contract-address based, not ticker based.
- Demo fallback assets are explicitly labelled illustrative and cannot be traded.
- Tokenized-stock ownership is not direct ownership of the underlying shares, shareholder voting rights or issuer endorsement.
- Issuer NAV is a reference value, not an executable bid/ask or a guarantee of the price people are trading at.
- Rebalance outputs are simulations, not executable quotes or submitted orders.
- Any real trade requires a configured supported provider, a fresh firm quote, issuer policy and eligibility checks, exact transaction simulation and an explicit wallet signature.
- **Live execution is readiness-gated, not a permanent product prohibition.** The 0x/Uniswap execution lifecycle is implemented, but firm quotes and execution remain fail-closed until an owner-approved person, beneficial-owner, sanctions, source-wallet and destination-wallet screening provider is integrated server-side and exact-contract issuer eligibility policy is populated and approved. Provider API credentials alone do not enable execution. Do not bypass required checks with environment flags.
- No custody, private-key handling, standing approvals or autonomous execution.

## MVP boundaries

- **Working:** verified asset search, basket construction, allocation and concentration validation, browser-local save/load/duplicate/delete, read-only Base portfolio scan, issuer/market valuation disclosures, target-vs-current rebalance simulation and responsive workspace navigation.
- **Indicative only / gated:** provider route comparison can show estimates when quote providers are configured; trade execution remains disabled until the required compliance screening integration is owner-approved and implemented.
- **Not part of this MVP:** onchain basket/index tokens, autonomous rebalancing, cross-device basket sync, historical backtesting and active AI trading agents.

## Application source

The Vercel application root is `src/`.

## Build

```bash
cd src
npm install
npm run build
```

## Isolated Cloudflare preview

The Cloudflare Workers Builds configuration for `ppc-portfolio-clarity-preview` runs from `/src`. It executes validation, the native Next.js build, route smoke checks, Vinext initialization, fail-closed policy binding checks and the Cloudflare bundle build before deploying only the isolated preview Worker. This does not deploy the production application.
