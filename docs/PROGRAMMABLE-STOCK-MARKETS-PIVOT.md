# PPC — Programmable Stock Markets submission pivot

**Decision date:** 9 December 2026  
**Active hackathon target:** Programmable Stock Markets  
**Submission buffer:** three days  
**Tracking issue:** https://github.com/leprechaunxyz/ppc-portfolio-clarity/issues/87

## Product thesis

PPC is a programmable portfolio platform for supported tokenized stocks on Base. Users construct custom indexes/baskets, define allocation and concentration rules, inspect target-vs-current exposure, and simulate rebalancing. PPC's intelligence, issuer data and execution safeguards remain supporting infrastructure.

## AI work is parked, not deleted

The former Agentic Stock Finance / AI agent work is retained in source, tests, documentation, branches and Worker configuration for possible future reactivation. It is not part of the active submission scope or critical path. Do not delete it, expand it, wire new user journeys to it, or spend this deadline on AI. Mark AI-only backlog items as PARKED / DEFERRED / NOT IN SUBMISSION SCOPE. AI must not be required for Index Studio or the primary programmable-portfolio journey.

## Active submission MVP

1. Index Studio creates and edits custom baskets from the verified Base token registry.
2. Allocation rules include target weights, cash reserve, max single-asset concentration and per-asset caps.
3. Validation enforces unique verified contract addresses and weights totaling exactly 100%.
4. User can save indexes locally in the current browser and reopen/duplicate/delete them.
5. Rebalance simulation compares target weights with user-entered current weights and displays indicative BUY/SELL/HOLD differences and gross turnover.
6. The UI distinguishes live registry assets from clearly labelled illustrative fallback fixtures.
7. Existing trade handoff remains user-controlled. Only a configured, supported, fresh firm quote that passes issuer policy/eligibility and exact transaction simulation can be described as executable. Wallet signature is required.

## Deferred until after submission

- AI agent / LLM reasoning and autonomous agents.
- Autonomous execution, standing approvals, keepers or background trading.
- Onchain index tokens, smart-contract deployment or index vaults.
- Historical backtesting unless reliable historical datasets are already available.
- Additional execution providers or a new exchange/market-making venue.
- Cloud-synced index persistence if it requires new infrastructure or risky Worker configuration.

## Safety and data integrity

- Base Mainnet chain ID 8453.
- Verify assets by exact contract address; ticker alone is insufficient.
- Do not treat token ownership as direct share ownership, voting rights or issuer endorsement.
- Distinguish market observations, issuer reference values and executable quotes.
- Demo fixtures are not live token contracts and cannot be traded.
- No custody, private-key handling, silent signing or autonomous transaction submission.
- Fail closed on stale quotes, changed chain/wallet, unsupported assets, eligibility failures, policy denials, failed simulation or excessive slippage.
- No production deployment or Worker binding/secret mutation without separate approval.

## Submission acceptance path

Open Index Studio → load verified registry or explicitly labelled demo fixtures → create a basket → configure weights/cash/concentration → validate 100% allocation → save/reopen → enter current weights → simulate rebalance → inspect BUY/SELL deltas and turnover → optionally follow an independently verified, user-approved execution path only if all runtime gates pass.

## Implementation status

- [x] Pivot and scope recorded in GitHub issue #87.
- [x] Dedicated branch created from `preview/cloudflare-workers-ready`.
- [x] Deterministic index validation and rebalance calculation module added.
- [x] Unit tests for validation and rebalancing added.
- [x] Index Studio page and responsive styling added.
- [x] Desktop/mobile navigation entry added.
- [ ] Automated tests and production build on this branch.
- [ ] Preview build and live UI acceptance.
- [ ] Mobile and desktop visual acceptance.
- [ ] Confirm preview data and wallet/execution gates.
- [ ] Update canonical Notion specification and tracker to reflect this pivot.
