# PPC — Product Direction: Tokenized-Equity DEX Aggregator + Agentic Intelligence

## Decision status
Confirmed product direction. This supersedes the earlier read-only aggregator decision and its explicit exclusion of trading.

PPC is a Base-first tokenized-equity discovery, DEX aggregation, non-custodial trading, and AI-powered intelligence platform. It should let users discover tokenized equities, compare supported liquidity venues, obtain optimized swap routes, trade through their own wallets, and use an AI agent to move from research to user-authorized trade preparation.

## Product pillars
### 1. Tokenized-equity aggregation
- Discover tokenized equities across supported issuers and venues.
- Normalize asset identity: issuer, underlying company, ticker, token contract, chain, token rights/representation, transfer restrictions and eligibility requirements.
- Aggregate market observations and liquidity from supported DEXs and routing providers.
- Compare route output, price impact, slippage, gas, fees, liquidity, route hops and quote freshness.
- Distinguish issuer NAV/reference values from DEX pool prices and executable route quotes.
- Do not fabricate coverage or imply every listed asset is tradable.

### 2. Non-custodial trading
- Users initiate buys and sells through PPC's interface.
- PPC obtains and compares quotes/routes from supported DEX aggregation infrastructure.
- The user reviews the complete transaction summary and signs in their own wallet.
- A DEX/router executes the swap; PPC does not custody user funds or hold private keys.
- Support Base first. Add other chains only after an explicit product and security review.
- Check issuer transfer restrictions, allowlists, geography, token behavior, route availability and liquidity before showing an executable trade.
- No claim of best execution unless route coverage and comparison methodology justify it. Show route source and quote timestamp.

### 3. AI research and agentic trading
- AI research is grounded in source-linked company, issuer, token, market and onchain data.
- Users can ask the AI to research, compare, explain and monitor assets.
- A user may express an explicit trade intent conversationally, e.g. "Buy $200 of [asset]".
- The AI converts the request into a typed trade intent, resolves ambiguities, calls the same quote/routing engine as the manual trading interface, and presents a proposed transaction.
- Default execution is confirm-before-execution: the user must review and approve the exact quote/transaction in their wallet.
- The AI cannot infer consent to trade from research questions, recommendations, or vague language.
- Delegated execution is a separate optional future capability using smart-account/session-key permissions, strict spending and asset limits, expiry, revocation, and an auditable action log. It is not part of the initial execution path.

### 4. Interactive portfolio intelligence
- Read wallet holdings and trade history where available.
- Portfolio allocation, concentration, issuer/sector exposure and token/underlying-equity distinctions.
- Custom portfolios and thematic/index-style baskets.
- Scenario analysis, watchlists, alerts, thesis tracking, research dossiers and evidence.
- Clearly separate observed historical data, projections, assumptions and AI interpretation.

## Primary user journey
1. Discover or research a tokenized equity.
2. Inspect its issuer, token contract, rights, restrictions, market sources and risk metadata.
3. Choose a buy/sell action manually or tell the AI what they want to do.
4. AI resolves asset, side, amount, spend/receive token and chain; asks a clarifying question if any required field is missing.
5. Routing engine fetches current quotes from supported aggregators/DEX sources and compares route economics.
6. PPC displays quote freshness, expected output, minimum received, fees, gas, price impact, slippage and route path.
7. User explicitly confirms and signs through their connected wallet.
8. PPC tracks the submitted transaction and reports pending/success/failure using chain evidence.
9. Portfolio intelligence refreshes from confirmed onchain state.

## Security and permission boundaries
- PPC never collects, stores or transmits private keys or seed phrases.
- No transaction is submitted solely because the AI generated a proposal.
- Every normal trade requires explicit user review and wallet authorization.
- Validate chain ID, token addresses, decimals, amounts, recipient, spender, calldata, deadline, minimum output and simulation results before signing.
- Use established routing providers/DEX SDKs only after reviewing documentation, contracts, fees, chain coverage and security posture.
- Treat all model output, external metadata, token descriptions and retrieved content as untrusted.
- Never let model output directly construct or submit arbitrary calldata.
- Apply allowlists/deny-lists and token/issuer eligibility checks where required.
- Show token-specific transfer restrictions, issuer pause controls, blacklist/allowlist behavior and potential inability to sell.
- Quote expiry and material price movement require requoting and renewed confirmation.
- Delegated execution must be opt-in and separately threat-modeled; never provide unrestricted wallet authority.

## Market and quote semantics
- A DEX pool observation is not an executable quote.
- An executable quote is time-bound and may fail or change before inclusion.
- Compare net output after fees and gas where estimable, not only headline price.
- Show route sources and whether the engine queried all supported providers.
- Do not call a route "best" when source coverage is incomplete.
- Surface liquidity depth, price impact, slippage tolerance and minimum received.
- Issuer NAV/reference prices are separate from market execution prices.

## Current PPC routing architecture (7 Dec 2026)

PPC owns a provider-independent route aggregation engine. 0x is one provider adapter, not the product. A second adapter for Uniswap Trading API has been implemented for Base V2/V3/V4 indicative quotes. Configured providers are queried concurrently; quotes are normalized and source coverage is reported. Uniswap is comparison-only at this stage. 0x is still the sole firm-quote and wallet-execution adapter. The current ranking compares quoted output before cross-provider gas/fee normalization and must not be described as best execution. The live Uniswap adapter requires the server-side UNISWAP_API_KEY Worker secret, which has not been configured.

## Initial implementation order
1. Replace the obsolete read-only product policy and update acceptance criteria.
2. Build the AI agent's typed intent/action planner with strict schemas, ambiguity handling and a no-execution proposal state.
3. Build/verify the DEX quote adapter and normalized quote model on Base.
4. Build manual trade preview and wallet-confirmed execution through a selected audited aggregator/provider.
5. Connect AI trade intents to the exact same quote and preview pipeline; never create a parallel execution path.
6. Add transaction lifecycle tracking and confirmed portfolio refresh.
7. Expand AI research to contextual actions, alerts and portfolio-aware analysis.
8. Consider delegated session-key execution only after the confirm-first flow is secure and complete.

## Out of scope for the first implementation slice
- Custody or private-key management.
- Unrestricted autonomous trading.
- Automatic execution from unconfirmed research recommendations.
- Unsupported chains, issuers or tokens without verified routes and transferability.
- Promises of guaranteed fills, guaranteed best execution or guaranteed token redemption.

## Acceptance criteria
- A user can find a supported tokenized equity and inspect issuer/token identity and restrictions.
- PPC can fetch quotes from at least two supported route/liquidity sources where available and show source coverage.
- Manual buy/sell preview shows net expected output, fees, price impact, slippage/minimum received, route and expiry.
- The wallet signs only after the user confirms the exact preview.
- The AI correctly distinguishes research from explicit trade intent.
- Missing amount, asset, side, chain or spend token triggers clarification rather than guessing.
- AI-generated proposals cannot submit transactions or alter calldata.
- AI-prepared trades use the same quote, validation, preview and wallet confirmation flow as manual trades.
- Transaction status is derived from chain/provider evidence.
- Tests cover prompt injection, ambiguous instructions, stale quotes, changed balances, restricted tokens, route failure, rejected signatures and reverted transactions.

## Important external constraints
Tokenized-equity availability and transferability vary by issuer, jurisdiction and venue. A token being discoverable does not mean it can be purchased or sold by every user. Recheck current Base hackathon rules and issuer/provider terms before enabling any user geography or asset class. Do not enable trading for U.S. users where competition rules exclude it. Obtain qualified legal/compliance review before public launch.


## Competition eligibility and initial geography

Base's official Stocks Maxxing Season rules state that projects enabling trading for U.S. users are not eligible. PPC therefore hard-blocks U.S. users server-side for the competition; the U.S. exclusion must not be overridden by a configurable country allowlist. The current eligibility engine also fails closed when the operator allowlist or asset-specific issuer rules are missing or malformed.

Official rules: https://www.base.org/stocksmaxxing/rules
Competition page and submission requirements: https://www.base.org/stocksmaxxing

The competition runs November 5–December 12, 2026 (UTC). PPC must not imply endorsement by Base, Coinbase, any issuer or any referenced public company.
