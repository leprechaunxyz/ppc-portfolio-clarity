# PPC differentiation evidence pack

**Last reviewed:** 10 December 2026  
**Product:** Programmable Portfolio Clarity (PPC)  
**Active track:** Programmable Stock Markets  
**Evidence status:** Initial source-backed comparison; PPC implementation claims require a fresh CI run on the submission head before final sign-off.

## Executive positioning

PPC is a **user-controlled portfolio construction and rebalance workspace for verified Base tokenized stocks**. Its strongest defensible distinction is the workflow connecting a verified asset registry, user-authored allocation constraints, a complete read-only wallet scan, target-versus-current exposure, transparent rebalance simulation, and a path to explicitly user-signed execution.

PPC should not claim to be the first tokenized portfolio product, the best execution venue, an onchain index issuer, or a live autonomous rebalancer. Established products already offer tokenized baskets and/or programmatic portfolio products.

## Competitive landscape (official sources)

This is a capability comparison, not a claim that PPC is superior to every product. Public documentation is used as evidence; an undocumented capability is marked **not evidenced**, not assumed absent.

| Product | Publicly documented capability | Product model | Defensible PPC distinction | Evidence boundary |
|---|---|---|---|---|
| Ondo Intelligent Portfolios | Professionally curated multi-asset portfolios packaged as single onchain tokens; constituents, target weights and rebalances are visible onchain; smart contracts programmatically rebalance to preset targets on a defined schedule; transferable and DeFi-composable subject to restrictions. | Issuer-managed portfolio tokens based on Ondo or partner-defined strategies. Holders mint/redeem the portfolio token rather than manually maintaining each underlying position. | PPC's MVP lets an individual user construct and save a custom basket, set allocation/cash/concentration/drift constraints, import their own Base wallet holdings and inspect a proposed rebalance before taking action. | Ondo already offers sophisticated programmable portfolio products. Do not claim PPC invented onchain portfolios or automatic rebalancing. The distinction is user-authored portfolio construction and wallet-specific analysis versus a managed portfolio token. |
| Dinari Direct Indexing Portfolios (DIPs) | Infrastructure for index publishers, asset managers and model-portfolio providers to define constituents, weights and rebalance methodology, tokenize the portfolio, publish NAV, rebalance and distribute it. Dinari also documents a separate retail-facing tokenized-stock platform. | B2B issuance and operating infrastructure for institutional portfolio products, alongside Dinari's dShares market. | PPC is a user-facing Base workspace for building a personal basket from verified supported contracts and comparing it with that user's read-only wallet holdings. It does not issue a new portfolio token or provide issuer infrastructure. | Dinari's DIPs already support custom portfolio methodologies and rebalancing. Do not claim Dinari lacks programmability or portfolio construction. The distinction is product audience, self-service workflow and wallet-level proposal UX. |
| Backed xStocks | Tokenized stocks/ETFs; xStocks documentation describes 1:1 collateralization, transferability, DeFi composability and multi-chain availability. | Tokenized-asset issuer and distribution ecosystem for individual securities. | PPC is an application layer above supported tokenized assets: custom baskets, constraints, portfolio drift and rebalance simulation across exact contract identities. | Backed's public materials do not establish that no third-party portfolio-management tools exist in its ecosystem. Do not claim xStocks cannot be included in external portfolios. |
| PPC | Verified Base tokenized-stock registry; user-authored basket weights, cash reserve, concentration caps and drift thresholds; browser-local save/load/duplicate/delete; complete read-only Base wallet scan; target/current exposure and proposed BUY/SELL simulation. | User-controlled portfolio construction and action-preparation workspace. | Connects verified contract identity, user-defined constraints, wallet state and transparent rebalance proposals in one workflow. | Live execution remains readiness-gated; baskets are browser-local; PPC does not issue an onchain index token or autonomously rebalance. |

### Primary sources and review date

Official product materials reviewed on **10 December 2026**:

- Ondo Intelligent Portfolios product page: https://ondo.finance/intelligent-portfolios
- Ondo launch announcement (24 September 2026): https://ondo.finance/blog/introducing-ondo-intelligent-portfolios
- Ondo Solana expansion announcement (29 October 2026): https://ondo.finance/blog/intelligent-portfolios-go-live-on-solana
- Dinari Direct Indexing Portfolios: https://dinari.com/direct-indexing-portfolios
- Dinari product distribution overview: https://dinari.com/work-with-dinari
- Dinari dShares documentation: https://docs.dinari.com/docs
- Backed xStocks product page: https://backed.fi/
- xStocks documentation: https://docs.xstocks.fi/docs

The comparison is based on official public materials available on the review date. It is not a legal, investment or exhaustive feature audit. Product pages can change. Where a capability is not explicitly documented, its status is **not evidenced**, not assumed absent.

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

- [x] Historical exact-head full test suite: **571/571 passed** on `730a0bcf59666a72f594e5f60de2ac85f218db3d` (9 Dec baseline; not a validation of the current 10 Dec head).
- [ ] Re-run the full test suite, production build, route smoke checks and Cloudflare compatibility/no-deploy workflow on the final submission commit before sign-off.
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
