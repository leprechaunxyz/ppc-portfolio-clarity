# PPC AI Trading Agent — Implementation Contract

## First build slice status

Implemented in the preview branch:
- Deterministic classification of research vs explicit buy/sell/swap instructions.
- Clarification state can carry through a short follow-up reply (e.g. user answers "USDC" after the assistant asks which payment token).
- Trade intent objects are explicitly non-executable and cannot create calldata or submit transactions.
- A normalized 0x indicative-price endpoint is available server-side for Base and native USDC pairs.
- The indicative quote model includes route sources, min-output shortfall, gas/network-fee fields, balance sufficiency, approval-required flag, simulation status and token tax metadata.
- The endpoint is gated by a server-side 0x key, Coinbase token registry verification, issuer pause checks, trusted country screening, asset-specific eligibility rules and non-U.S.-person attestation.
- Automated tests cover intent boundaries, follow-up clarification and normalized quote validation.

Implemented in the Trade workspace (but configuration-gated): firm quote retrieval, exact-amount AllowanceHolder approval through an explicit wallet action, wallet-confirmed swap submission, and transaction receipt tracking. These flows require a server-side 0x API key and valid fail-closed jurisdiction/issuer policy bindings. The AI chat can only prepare an indicative proposal; it cannot request a firm quote, approve, sign, or submit. Delegated AI execution is not implemented.

## Agent responsibilities

The agent can:
- Answer source-grounded research questions.
- Compare supported tokenized equities and market/issuer evidence.
- Recognize explicit buy/sell/swap instructions.
- Extract asset, side, amount, spend/receive asset and chain when unambiguous.
- Ask a clarifying question when required information is missing.
- Request indicative quotes through a constrained server-side routing adapter.
- Explain quote economics and present a trade proposal.
- Track a transaction after the user signs and submits it.

The agent cannot:
- Treat research, "what do you think?", "should I buy?", or hypothetical discussion as execution authorization.
- Invent an asset address, chain, spend token, amount, quote or route.
- Sign, approve, submit or alter a transaction on behalf of a user in the initial flow.
- Execute directly from model-generated calldata.
- bypass token eligibility, transfer restrictions, quote expiry or confirmation requirements.

## Typed intent contract

The planner returns one of:
- research: normal research response; no trade side effects.
- clarify: explicit trade intent exists but one or more required fields are missing or ambiguous.
- prepare_trade: explicit trade intent with validated required fields; may request an indicative quote but may not submit a transaction.

A prepare_trade intent must include:
- side: buy, sell or swap
- asset: verified registry identity; never model-invented token address
- amount: positive decimal string, with explicit denomination
- chainId: supported chain ID
- spendToken for buys/swaps or receiveToken for sells, resolved from explicit context or user settings
- userRequest: original user instruction for auditability

The server must resolve model-provided symbol/name against the verified asset registry. The model is not authoritative for addresses, decimals, token identity, eligibility or route availability.

## Trade proposal lifecycle

intent_received → intent_validated → quote_requested → quote_received → proposal_presented → user_confirmed → wallet_signature_requested → submitted → confirmed | reverted | expired | rejected

No transition may skip proposal_presented and user_confirmed in the initial implementation. Quote expiry, changed route, material price movement, amount change, chain change or spender/calldata change invalidates confirmation and requires a fresh preview.

## Quote normalization

A quote adapter returns normalized:
- provider and route source
- chain ID
- input/output token addresses and symbols
- input amount and expected output
- minimum output after slippage
- price impact
- slippage setting
- gas estimate and fee currency
- protocol/provider fees
- route hops
- quote timestamp and expiry
- spender and calldata metadata (kept server-side until independently validated)
- balance sufficiency, approval-required status and simulation status

Compare net output and execution risk, not headline spot price alone. Never label a quote guaranteed.

## Security invariants

1. No private keys or seed phrases reach PPC or the model.
2. Model output is untrusted input.
3. Token addresses and metadata come from verified registries/providers.
4. Transaction data is constructed/validated by deterministic code and an audited SDK/provider, never free-form model text.
5. User sees chain, assets, amounts, route, spender, fees, minimum output and expiry before signing.
6. Wallet confirmation is explicit and bound to the exact preview.
7. Quote changes invalidate the preview.
8. No delegated permissions in the initial release.
9. All trade-intent, quote and transaction state transitions are auditable without logging secrets.
10. Prompt injection in retrieved documents cannot invoke trade tools or override policy.

## Build sequence

1. Typed intent schema, deterministic validation and unit tests.
2. Intent planner endpoint with structured model output and registry resolution.
3. Quote provider evaluation and Base adapter.
4. Manual quote/preview UI.
5. Wallet-confirmed swap submission.
6. AI-to-same-preview integration.
7. Receipt tracking and portfolio refresh.
8. Security review and end-to-end tests.

## Provider selection gate

Do not hard-code a provider before verifying current Base support, tokenized-equity route coverage, API/SDK terms, quote and transaction schemas, fees, rate limits, allowlist/geo behavior, simulation support, security audits and operational status.


## Current implementation status — 7 December 2026

Implemented on `preview/cloudflare-workers-ready`:
- Deterministic trade-intent classification with follow-up clarification, verified Base asset resolution and rejection of unsupported payment tokens/chains.
- AI chat can request an indicative 0x route for a resolved buy funded with native USDC after wallet connection and explicit issuer eligibility attestation.
- A shared Trade workspace supports manual buy/sell route requests, firm quote preparation, exact-amount approval and wallet-confirmed swap submission.
- 0x signed response verification (RFC 9421 / Ed25519), request/query binding, content digest and freshness checks.
- The initial Base flow is capped at 1% slippage, requires sufficient balance and complete simulation, rejects unsupported transfer-tax metadata, pins the official Base AllowanceHolder, and never requests unlimited approval.
- Wallet identity, Base chain, quote expiry and exact preview are checked before signing.
- U.S. users are hard-blocked for the Base Stocks Maxxing competition; jurisdiction and asset policy remain fail-closed.

Not yet enabled in the preview environment:
- Live quote requests and swaps, pending a server-side `ZERO_EX_API_KEY` and validated issuer/jurisdiction policy.
- AI research, pending the server-side `OPENAI_API_KEY`.
- In-chat sell-by-percentage and other payment assets.
- Independent second route-provider comparison and additional issuer adapters.
- Delegated/session-key execution. The initial release remains confirm-first.

The current in-chat route preview is indicative only. The user must review a fresh firm quote and separately authorize any token approval and swap in their wallet. AI output never contains or signs transaction calldata.
