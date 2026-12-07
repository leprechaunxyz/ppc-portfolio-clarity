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

## Adapter strategy

- Implement provider adapters behind one normalized quote contract.
- Start with 0x as the broad aggregation provider.
- Evaluate Uniswap as a second quote source for independent route comparison.
- Compare net output, fees, gas, price impact, slippage, minimum received, route hops, source coverage and quote expiry.
- Do not claim best execution if only one provider responded or if the provider's source coverage is unknown.
- Reject stale quotes and changed transaction targets/spenders; require a new user confirmation.

## Next gates

1. Obtain and configure a 0x API key as a Cloudflare Worker secret.
2. Test actual supported tokenized-stock pairs on Base.
3. Verify allowance target and quote schemas against live provider responses.
4. Confirm token transfer restrictions, issuer allowlists/pauses and the ability to sell.
5. Add route simulation and transaction-data validation before wallet signing.


## Signed response verification

The current 0x adapter requests RFC 9421 signed responses and verifies the active Ed25519 key, signature freshness, required request/response component coverage, response Content-Digest and exact request URL before using a price or firm quote. Unknown signing keys or malformed/stale signatures fail closed.

Official 0x documentation: https://docs.0x.org/docs/developer-resources/response-signatures
