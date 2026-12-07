# PPC Product Direction: Read-Only Aggregator

## Product position

PPC is an AI-powered tokenized-equity discovery, market aggregation, and portfolio intelligence platform built around the Base ecosystem.

PPC helps users discover tokenized stocks, compare observed markets and issuer information, research companies, understand portfolio exposures, and monitor onchain holdings. PPC is not a broker, exchange, custodian, wallet, or transaction execution interface.

## In scope

- Verified tokenized-asset discovery and issuer metadata.
- Aggregated public market observations with source, freshness, and liquidity context.
- Cross-venue comparisons where comparable, verifiable data is available.
- Read-only wallet portfolio monitoring on Base.
- Portfolio allocation, concentration, and exposure analytics.
- AI-assisted company research grounded in available sources and clearly labeled uncertainty.
- Watchlists, custom portfolios, and thematic/index-style tracking.
- External provider discovery links, subject to source verification and clear disclosure.

## Explicitly out of scope

- In-app buy/sell flows or trade simulations that resemble executable orders.
- Swap quotes, transaction calldata, transaction signing, approvals, or transaction submission.
- Custody, private-key handling, token allowances, or fund movement.
- Trade routing, settlement, or guarantees about external provider execution.
- Automatic investment execution or portfolio rebalancing.

## Wallet interaction boundary

Wallet connectivity is permitted only for read-only account identification and onchain balance/position reads. The product must not request transaction signatures, message signatures that authorize actions, token approvals, or transaction permissions. Wallet features must not call `eth_sendTransaction`, `personal_sign`, `eth_signTypedData`, or equivalent signing methods.

## Market data language

Market pages must distinguish observed DEX pool prices from issuer NAV/reference values. Display data source and freshness where available. Do not label a pool observation as a firm quote, guaranteed price, executable price, or offer. Liquidity and volume are observations, not execution guarantees.

## External provider links

Links to third-party providers are discovery conveniences only. Do not imply PPC has vetted provider security, guarantees availability, endorses a specific investment, or controls execution. Clearly identify the destination and disclose any commercial relationship if one exists.

## Security posture

Removing transaction execution materially reduces the attack surface but does not eliminate security obligations. Continue to protect wallet-derived data, user preferences, API credentials, AI endpoints, and third-party integrations. Keep wallet reads least-privileged and avoid collecting or retaining unnecessary personal data.

## Hackathon positioning

Primary product narrative: Agentic Stock Finance through AI research and portfolio intelligence for tokenized stocks.

Secondary product narrative: Programmable Stock Markets through aggregated market infrastructure, custom portfolios, and thematic/index-style views.

Any hackathon-track claim should be checked against the current official rules before submission.
