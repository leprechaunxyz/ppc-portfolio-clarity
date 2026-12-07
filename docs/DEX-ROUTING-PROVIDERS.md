# PPC DEX Routing Provider Evaluation

## Leading candidate: 0x Swap API

Official docs:
- Supported chains: https://docs.0x.org/docs/introduction/supported-chains
- Swap API quickstart: https://docs.0x.org/docs/introduction/quickstart/swap-tokens-with-0x-swap-api

Documented fit:
- Base (chain ID 8453) is supported by the Swap API.
- 0x describes its API as DEX aggregation and smart order routing across 373+ liquidity sources.
- It returns indicative prices and firm quotes, route fills/sources, expected output, minimum output, gas estimates, fees and allowance information.
- API key required; keep ZERO_EX_API_KEY server-side only.

Critical approval warning:
- 0x documentation says to approve only the API-indicated AllowanceHolder or Permit2 target.
- Never approve the Settler contract.
- PPC should use exact-amount approvals where possible, explain approval as a separate user-authorized action, and never silently submit an approval.

Unverified:
- Documentation-level Base support does not establish that Coinbase-listed tokenized-equity contracts have liquidity or can be transferred by a given wallet.
- Every stock token needs live quote testing, issuer restrictions checks and a sell-route check before PPC marks it tradable.

## Potential independent comparison source: Uniswap Trading API

Official docs: https://developers.uniswap.org/docs/trading/overview

Documented fit:
- Base supported.
- API handles quote/routing and transaction construction across Uniswap v2, v3, v4 and UniswapX.
- User app still handles wallet signing and onchain submission.
- It is an independent Uniswap-protocol route source, not a broad multi-DEX aggregator by itself.

## PPC aggregation-engine implementation status

- PPC owns a provider-independent aggregation layer; no provider is the product or the sole architecture boundary.
- Implemented normalized indicative quote comparison across a 0x adapter and an independent Uniswap Trading API adapter.
- 0x remains the broad multi-source DEX aggregation provider and the only currently wired firm-quote / wallet-execution adapter.
- Uniswap is currently an independent Base AMM quote source (V2/V3/V4) for indicative comparison only. Its Permit2, approval, calldata, simulation and execution lifecycle are not yet integrated into PPC.
- The API queries configured providers concurrently, retains successful quotes when another provider fails, and returns explicit source-coverage status.
- The UI allows users to inspect and select a provider quote. A Uniswap quote cannot enter the current 0x-only approval/execution path.
- Comparison currently orders by quoted output in the same output token, before cross-provider gas and fee normalization. It is explicitly not a best-execution ranking.
- No API key or Worker secret was added as part of this source change. UNISWAP_API_KEY must be configured server-side before that adapter can return live quotes.

## Adapter strategy and next gates

- Add future providers behind the same normalized quote contract without coupling the UI to provider response formats.
- Normalize effective output, minimum received, provider fees, gas denomination, price impact, slippage, route path, source coverage, simulation state and expiry before any best-route ranking.
- Do not claim best execution if a provider is missing, quote semantics differ, gas/fees cannot be normalized or source coverage is incomplete.
- Implement and threat-model Uniswap exact Permit2/approval and swap lifecycle before enabling it for execution. Keep its quotes indicative-only until then.
- Add route simulation and transaction-data validation for every execution adapter; each provider must have its own spender/target allowlist and exact-approval policy.
- Test live tokenized-stock buy and sell routes, transfer restrictions, and sellability independently for every provider.

## Next gates

1. Obtain and configure a 0x API key as a Cloudflare Worker secret.
2. Test actual supported tokenized-stock pairs on Base.
3. Verify allowance target and quote schemas against live provider responses.
4. Confirm token transfer restrictions, issuer allowlists/pauses and the ability to sell.
5. Add route simulation and transaction-data validation before wallet signing.


## Signed response verification

The current 0x adapter requests RFC 9421 signed responses and verifies the active Ed25519 key, signature freshness, required request/response component coverage, response Content-Digest and exact request URL before using a price or firm quote. Unknown signing keys or malformed/stale signatures fail closed.

Official 0x documentation: https://docs.0x.org/docs/developer-resources/response-signatures


## Reference-priced route economics — implementation checkpoint

- Added Chainlink Base Mainnet ETH/USD and USDC/USD feed reads using onchain `latestRoundData()` and `decimals()`, positive signed-answer checks, round consistency and freshness limits (ETH 20 minutes; USDC 24 hours).
- Converts native network gas cost into USD using ETH/USD, or preserves Uniswap's API-provided gas USD estimate.
- For stock-token outputs, uses Coinbase issuer NAV multiplied by the registry multiplier and requires NAV to be no older than 24 hours. For USDC outputs, uses the Chainlink USDC/USD reference.
- Estimates net output after network gas only when all required prices are fresh and provider-fee semantics cannot cause double counting. Otherwise, comparison safely falls back to gross output and discloses the reason.
- Tests cover Chainlink decoding/freshness, stale feed fail-closed behaviour, NAV freshness, fee double-count protection and conditional net-output ranking.
- Next.js CI passed on source head 0d57c6c7c60b696afc9681c9362d6ccbdaf9738c: 169/169 tests and production build passed. Cloudflare compatibility/Worker bundle validation remains in progress. No deployment.
