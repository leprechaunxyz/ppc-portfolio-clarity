# PPC differentiation evidence pack

**Last reviewed:** 9 December 2026  
**Product:** Programmable Portfolio Clarity (PPC)  
**Active track:** Programmable Stock Markets  
**Evidence status:** Initial source-backed comparison; PPC implementation claims require a fresh CI run on the submission head before final sign-off.

## Executive positioning

PPC is a **user-controlled portfolio construction and rebalance workspace for verified Base tokenized stocks**. Its strongest defensible distinction is the workflow connecting a verified asset registry, user-authored allocation constraints, a complete read-only wallet scan, target-versus-current exposure, transparent rebalance simulation, and a path to explicitly user-signed execution.

PPC should not claim to be the first tokenized portfolio product, the best execution venue, an onchain index issuer, or a live autonomous rebalancer. Established products already offer tokenized baskets and/or programmatic portfolio products.

## Competitive landscape (official sources)

| Product | Publicly documented capability | Product model | What PPC can defensibly distinguish | Evidence boundary |
|---|---|---|---|---|
| Ondo Intelligent Portfolios | Curated portfolio tokens; weighted underlying assets; smart-contract-level programmatic rebalancing; visible constituents, weights and rebalances; transferability/composability. | Issuer-managed, curated portfolio products represented by a single token. | PPC focuses on user-authored basket rules and wallet-specific target-vs-current analysis before any action, rather than only holding/minting a predefined portfolio token. | Do not claim Ondo lacks user customization unless independently verified. Public product page describes curated portfolio choices, not a consumer arbitrary basket editor. |
| Dinari Direct Indexing Portfolios (DIPs) | Institutional infrastructure to turn indexes, strategies or model portfolios into a single token; supports portfolio construction, rebalancing, NAV tracking and redemptions. | B2B infrastructure for index publishers, asset managers and financial institutions. | PPC is an end-user workspace for constructing and reviewing baskets from a connected Base wallet, not an issuer/institutional product-launch platform. | Dinari's public page describes institutional customers; do not claim it cannot support retail or other interfaces. |
| Backed xStocks | Tokenized stocks/ETFs; multichain, transferable and DeFi-composable; 1:1 backing claims and redemption mechanics are described by Backed. | Tokenized asset issuer/ecosystem. | PPC operates above individual token assets: portfolio rules, exposure analysis, wallet import and rebalance proposal workflow. | Backed's public homepage is not proof that no third-party portfolio tools exist in its ecosystem. |
| PPC | Verified Base tokenized-stock registry; basket construction with weights, cash reserve, concentration caps and drift thresholds; local save/load/duplicate/delete; complete read-only Base wallet scan; target/current analysis and BUY/SELL simulation. | User-controlled portfolio workspace and execution-preparation layer. | One connected workflow from exact contract identity through constraints, wallet state and explainable rebalance proposals. | Live execution remains readiness-gated; saved baskets are browser-local; no onchain index token, autonomous rebalancing or cross-device sync. |

### Primary sources

- Ondo Intelligent Portfolios: https://ondo.finance/intelligent-portfolios
- Ondo portfolio introduction: https://ondo.finance/blog/introducing-ondo-intelligent-portfolios
- Dinari Direct Indexing Portfolios: https://dinari.com/direct-indexing-portfolios
- Dinari integration / product documentation: https://docs.dinari.com/docs/quickstart
- Backed xStocks: https://backed.fi/

Comparison is based on public official product materials available on the review date. It is not a legal, investment or exhaustive feature audit. Where a feature is not documented in a source, its status is **not evidenced**, not assumed absent.

## PPC capability evidence map

| Claim | Current implementation evidence | Repeatable judge proof | Status |
|---|---|---|---|
| Contract-address asset identity | Verified Coinbase Base token registry; trade eligibility uses exact contract identity. | Search by issuer/ticker; inspect resolved asset and contract; confirm same symbol cannot substitute a different contract. | Implemented; re-run current CI and preview check. |
| Programmable basket constraints | `src/lib/programmable-index.js`; tests in `src/test/programmable-index.test.js`. Validates 100% total including cash, unique addresses, asset caps, concentration caps, and drift bounds. | Create a basket; show exact-100% rule; exceed a concentration cap; demonstrate validation rejection. | Implemented and covered by unit tests. |
| Wallet-state integrity | `src/lib/basket-wallet-import.js`; tests in `src/test/basket-wallet-import.test.js`. Complete registry/balance reads and usable value for every holding are required. | Import a wallet; demonstrate successful complete scan; demonstrate incomplete/unvalued scan rejected rather than partially represented. | Implemented; current live-RPC acceptance must be re-run. |
| Rebalance explainability | `src/lib/programmable-index.js`; tests in `src/test/programmable-index.test.js`. Calculates target/current deltas, exits for out-of-scope holdings, cash adjustment, max drift and gross turnover. | Show one overweight holding, one underweight holding and one position omitted from target; inspect BUY/SELL values and turnover. | Implemented and covered by unit tests. |
| Local basket lifecycle | `src/lib/programmable-index-storage.js`; tests in `src/test/programmable-index-storage.test.js`. | Save, reload, duplicate and delete a basket; refresh the page and verify browser-local persistence. | Implemented; browser-local only. |
| User-authorized execution path | Trade page and existing 0x/Uniswap execution adapters implement quote, allowance, exact simulation, wallet signing, receipt and portfolio reconciliation paths. | Use an approved test asset and policy; obtain fresh firm quote; inspect exact simulation; sign explicitly in wallet; verify Base receipt and portfolio reconciliation. | Code path exists; live acceptance is gated by approved screening-provider integration and issuer policy configuration. |
| Onchain index token / automatic rebalancing | Not implemented in PPC MVP. | Not applicable. | Explicitly out of scope. |

## Current readiness boundary

The execution flow is not a permanent product-level prohibition. It is a fail-closed readiness boundary until the system has verifiable inputs and a real approved screening integration.

Required before any live firm quote or transaction:
1. Owner-selected and approved screening provider, server-side integration and credentials.
2. Owner-approved subject mapping and policy covering investor/person, beneficial owner, sanctions, source wallet and destination wallet.
3. Issuer-sourced, exact-contract, Base-chain eligibility policy with provenance, review date, explicit owner approval and expiry.
4. Fresh firm quote, exact transaction simulation, token transfer preflight, slippage/freshness/balance checks.
5. Explicit wallet signature for each transaction, followed by receipt and portfolio reconciliation.

Do not bypass missing prerequisites with environment flags, test fixtures, demo data or client-side attestation. No custody, key handling, standing approvals or autonomous execution.

## Quantitative acceptance checklist

- [x] Exact-head full test suite: **571/571 passed** on `730a0bcf59666a72f594e5f60de2ac85f218db3d`.
- [x] Exact-head Next.js production build and Cloudflare preview build passed; **17/17 app routes** passed live preview smoke checks.
- [x] Allocation: exact 100% succeeds; under/over 100% fails (programmable-index tests).
- [x] Identity: duplicate and malformed contract addresses fail (programmable-index and wallet-import tests).
- [x] Concentration: exact cap succeeds; above-cap allocations fail (programmable-index boundary tests).
- [x] Drift: below threshold does not trigger; exact threshold and above do trigger (programmable-index tests).
- [x] Portfolio import rejects partial scans, invalid balances, duplicate/malformed contracts and unvalued holdings (wallet-import tests).
- [x] Rebalance: out-of-scope holdings become explicit proposed exits; cash-reserve changes, drift and turnover are covered by tests.
- [x] Browser-local persistence: validated save/load/duplicate/delete and reload behavior are covered by storage tests; storage is browser-local, not cross-device.
- [ ] Execution: approved test case proves both successful user-signed execution and fail-closed cases; never test with fabricated provider responses as proof of live integration.
- [ ] Responsive acceptance: narrow mobile and desktop, Light and Dark themes.

## Demo script

1. Open Basket Builder and search for a supported tokenized stock.
2. Add three verified assets and set target weights plus cash reserve to exactly 100%.
3. Set a concentration cap and drift threshold; demonstrate a rejected invalid allocation.
4. Save, duplicate, reopen and delete a basket.
5. Import a Base wallet and show scan completeness plus valuation coverage.
6. Compare actual holdings with target weights; explain BUY/SELL proposals, out-of-scope exits, cash adjustment and gross turnover.
7. Open Trade and distinguish price estimates, firm quotes, gated execution readiness and a transaction that has actually been signed/confirmed.
8. State the boundaries clearly: browser-local baskets, no onchain index token, no autonomous rebalancing, and live execution only after all approved compliance prerequisites are present.

## Claim language for the hackathon

**Use:** "PPC turns verified Base tokenized-stock holdings into user-defined, constraint-aware portfolios with transparent drift analysis and rebalance proposals."

**Use:** "PPC connects portfolio design, read-only wallet state and user-reviewed execution preparation in one workflow."

**Avoid:** "The first programmable tokenized stock index", "the best execution", "fully live trading", "automatically rebalances your portfolio", or "onchain index token" unless new implementation and evidence make those statements literally true.
