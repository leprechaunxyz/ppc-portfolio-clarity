# PPC differentiation evidence pack

**Last reviewed:** 10 December 2026  
**Product:** Programmable Portfolio Clarity (PPC)  
**Active track:** Programmable Stock Markets  
**Evidence status:** Source-backed comparison; exact-head CI, Foundry, Next.js production build and Cloudflare preview smoke validation passed on `cd6bbd0e89b74239d952503da7cef0f9107e368c`. Live Keldrin provider behavior and user-side Research navigation acceptance remain unverified.

## Executive positioning

PPC is a **user-controlled portfolio construction and rebalance workspace for verified Base tokenized stocks**. Its strongest defensible distinction is the workflow connecting a verified asset registry, user-authored allocation constraints, a complete read-only wallet scan, target-versus-current exposure, transparent rebalance simulation, and a path to explicitly user-signed execution.

PPC should not claim to be the first tokenized portfolio product, the best execution venue, an onchain share-token issuer, or a live autonomous rebalancer. Established products already offer tokenized baskets and/or programmatic portfolio products.

## Competitive landscape (official sources)

This is a capability comparison, not a claim that PPC is superior to every product. Public documentation is used as evidence; an undocumented capability is marked **not evidenced**, not assumed absent.

| Product | Publicly documented capability | Product model | Defensible PPC distinction | Evidence boundary |
|---|---|---|---|---|
| Ondo Intelligent Portfolios | Professionally curated multi-asset portfolios packaged as single onchain tokens; constituents, target weights and rebalances are visible onchain; smart contracts programmatically rebalance to preset targets on a defined schedule; transferable and DeFi-composable subject to restrictions. | Issuer-managed portfolio tokens based on Ondo or partner-defined strategies. Holders mint/redeem the portfolio token rather than manually maintaining each underlying position. | PPC's MVP lets an individual user construct and save a custom basket, set allocation/cash/concentration/drift constraints, import their own Base wallet holdings and inspect a proposed rebalance before taking action. | Ondo already offers sophisticated programmable portfolio products. Do not claim PPC invented onchain portfolios or automatic rebalancing. The distinction is user-authored portfolio construction and wallet-specific analysis versus a managed portfolio token. |
| Dinari Direct Indexing Portfolios (DIPs) | Infrastructure for index publishers, asset managers and model-portfolio providers to define constituents, weights and rebalance methodology, tokenize the portfolio, publish NAV, rebalance and distribute it. Dinari also documents a separate retail-facing tokenized-stock platform. | B2B issuance and operating infrastructure for institutional portfolio products, alongside Dinari's dShares market. | PPC is a user-facing Base workspace for building a personal basket from verified supported contracts and comparing it with that user's read-only wallet holdings. It does not issue a new portfolio token or provide issuer infrastructure. | Dinari's DIPs already support custom portfolio methodologies and rebalancing. Do not claim Dinari lacks programmability or portfolio construction. The distinction is product audience, self-service workflow and wallet-level proposal UX. |
| Backed xStocks | Tokenized stocks/ETFs; xStocks documentation describes 1:1 collateralization, transferability, DeFi composability and multi-chain availability. | Tokenized-asset issuer and distribution ecosystem for individual securities. | PPC is an application layer above supported tokenized assets: custom baskets, constraints, portfolio drift and rebalance simulation across exact contract identities. | Backed's public materials do not establish that no third-party portfolio-management tools exist in its ecosystem. Do not claim xStocks cannot be included in external portfolios. |
| PPC | Verified Base tokenized-stock registry; user-authored basket weights, cash reserve, concentration caps and drift thresholds; browser-local save/load/duplicate/delete; complete read-only Base wallet scan; target/current exposure and proposed BUY/SELL simulation; source-aware CSV backtesting; Base Sepolia index-definition registry foundation; opt-in notification preferences and delivery status. | User-controlled portfolio construction, historical analysis and action-preparation workspace. | Connects verified contract identity, user-defined constraints, wallet state, transparent rebalance proposals and a reproducible historical simulation in one workflow. | Live execution remains readiness-gated; baskets are browser-local; backtests require user-supplied histories; the onchain registry anchors definitions only and is not an ERC-20 share token; no custody, redemption or autonomous rebalancing. |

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
| Onchain index-definition registry | Base Sepolia-only publisher-scoped registry, versioned manifest hash and calldata preparation; no ERC-20 issuance. | Prepare a manifest from a saved basket; inspect chain IDs, exact asset contracts and explicit custody/redemption restrictions. | Registry foundation implemented and locally tested; no testnet publication/deployment, share token, custody, redemption or onchain rebalance. |

## Integrated preview update — 10 December 2026

**Exact integrated commit:** `cd6bbd0e89b74239d952503da7cef0f9107e368c`

- **Automated tests:** 625/625 Node tests passed.
- **Smart-contract tests:** Foundry suite passed, including the Base mainnet constructor rejection and Base Sepolia/local registry cases.
- **Application build:** Next.js production build passed.
- **Cloudflare:** data Worker deployed to the isolated preview; Worker compatibility build passed; isolated Cloudflare preview deployed.
- **Live route smoke:** 15/15 app routes passed, plus Cloud Sync session configuration and Base-only fail-closed Trade configuration.
- **Preview:** https://ppc-portfolio-clarity-preview.leprechaunxyz.workers.dev

### New capabilities and exact limitations

| Capability | Current evidence | Status / boundary |
|---|---|---|
| Historical backtesting | Index Studio accepts long-form CSV close observations with exact Base contract addresses and a required source/provenance label. It reports period coverage, skipped dates, return, annualized return, drawdown, estimated fees/slippage, turnover and optional benchmark. Rebalancing supports buy-and-hold, monthly, quarterly and the saved basket drift threshold. | Implemented and covered by deterministic tests. User supplies the historical observations; there is no automatic history feed, no interpolation, and no fabricated fills. |
| Onchain index definitions | Base Sepolia-only `BaseIndexDefinitionRegistry`, immutable version history, SHA-256 manifest, exact asset-chain identity and client-side calldata preparation. | Contract and Foundry tests implemented; local test suite passed. No testnet deployment or transaction was performed. This is a definition registry, **not an ERC-20 index share token**; no issuance, custody, NAV guarantee, redemption, oracle or onchain rebalancing. |
| Notifications | Cloud Sync loads saved event/email preferences and shows wallet-scoped email/push queue counts, provider readiness and recent failures. Existing opt-in, deduplication and bounded retry behavior is retained. | UI and status endpoints implemented and covered by regression tests. No real push/email was sent; delivery remains opt-in and provider-gated. |
| Keldrin MCP | Server-side MCP Streamable HTTP adapter discovers and calls only read-only `list_assets` and `check_asset` tools. Unknown, malformed or unavailable results remain insufficient information. | Adapter and mocked protocol tests implemented. Live remote Keldrin behavior is **not yet independently verified**; no paid x402 report/snapshot tool is called. |
| Portfolio logo identity | Synthetic demo tickers resolve only through exact matching Coinbase Base registry symbols and registry-provided icons. | Implemented and covered by regression tests. |
| Trade readiness | Trade exposes server-derived firm-quote, issuer-policy and counterparty-screening prerequisites. | Implemented; live execution remains fail-closed until owner-approved provider and policy configuration exist. |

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

- [x] Exact integrated-head full Node test suite: **625/625 passed** on `cd6bbd0e89b74239d952503da7cef0f9107e368c`.
- [x] Exact integrated-head Next.js production build, Cloudflare compatibility build and isolated preview deployment passed.
- [x] Exact-head Cloudflare preview smoke: **15/15 app routes**, Cloud Sync session configuration and fail-closed Trade configuration passed.
- [x] Allocation: exact 100% succeeds; under/over 100% fails (programmable-index tests).
- [x] Identity: duplicate and malformed contract addresses fail (programmable-index and wallet-import tests).
- [x] Concentration: exact cap succeeds; above-cap allocations fail (programmable-index boundary tests).
- [x] Drift: below threshold does not trigger; exact threshold and above do trigger (programmable-index tests).
- [x] Portfolio import rejects partial scans, invalid balances, duplicate/malformed contracts and unvalued holdings (wallet-import tests).
- [x] Rebalance: out-of-scope holdings become explicit proposed exits; cash-reserve changes, drift and turnover are covered by tests.
- [x] Browser-local persistence: validated save/load/duplicate/delete and reload behavior are covered by storage tests; storage is browser-local, not cross-device.
- [ ] Execution: approved test case proves both successful user-signed execution and fail-closed cases; live execution remains gated and was not exercised.
- [ ] Responsive acceptance: narrow mobile and desktop, Light and Dark themes.

## Demo script

1. Open Basket Builder and search for a supported tokenized stock.
2. Add three verified assets and set target weights plus cash reserve to exactly 100%.
3. Set a concentration cap and drift threshold; demonstrate a rejected invalid allocation.
4. Save, duplicate, reopen and delete a basket.
5. Import a Base wallet and show scan completeness plus valuation coverage.
6. Compare actual holdings with target weights; explain BUY/SELL proposals, out-of-scope exits, cash adjustment and gross turnover.
7. Run a historical backtest with a labelled CSV source; show skipped dates, assumptions, fees/slippage and benchmark comparison if supplied.
8. Prepare the Base Sepolia index-definition manifest and explain that the registry is not an issued share token.
9. Open Cloud Sync and show event preferences, opt-in email/push settings, provider readiness and delivery status.
10. Open Trade and distinguish price estimates, firm quotes, gated execution readiness and a transaction that has actually been signed/confirmed.
11. State the boundaries clearly: browser-local baskets, user-supplied backtest histories, no ERC-20 index share issuance, no custody/redemption, no autonomous rebalancing, and live execution only after all approved compliance prerequisites are present.

## Claim language for the hackathon

**Use:** "PPC turns verified Base tokenized-stock holdings into user-defined, constraint-aware portfolios with transparent drift analysis and rebalance proposals."

**Use:** "PPC connects portfolio design, read-only wallet state and user-reviewed execution preparation in one workflow."

**Avoid:** "The first programmable tokenized stock index", "the best execution", "fully live trading", "automatically rebalances your portfolio", or "onchain index token" unless new implementation and evidence make those statements literally true.
