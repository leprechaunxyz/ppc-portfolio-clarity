# Keldrin MCP integration

## Transport

PPC uses Keldrin's hosted Streamable HTTP endpoint:

- Endpoint: `https://usekeldrin.co/mcp`
- Negotiated protocol: `2025-11-25`
- Transport: JSON-RPC over HTTP POST; the client supports JSON and request-scoped SSE responses.
- Session handling: PPC stores the optional `Mcp-Session-Id` only for the short-lived initialization/tool-call sequence.

## Tools used by PPC

Only two read-only tools are called:

- `list_assets` with `with_nav_only: false` to retrieve Keldrin's Base tokenized-stock coverage metadata.
- `check_asset` with the exact lowercase Base contract address to request independent identity, issuance, NAV, market and corporate-action checks.

PPC does not call report/snapshot tools that may return paid x402 links. It does not sign, pay, broadcast transactions, or invoke any write/delete tool.

## Trust boundary

Keldrin output is third-party evidence, not an authorization decision:

- A check result is bound to the exact requested contract address.
- The provider's aggregate status is re-evaluated against its individual checks.
- Missing identity evidence, unknown checks, malformed output, timeouts and provider errors remain unknown/insufficient information.
- A Keldrin registry listing alone does not prove identity, issuance, transferability, issuer approval, legal eligibility or redemption rights.
- Coinbase's Base registry remains PPC's primary supported-token identity source. Keldrin is an independent evidence layer, not a replacement.

## Removed assumption

The previous adapter used guessed REST paths under `/v1/assets`. Those paths were not supported by an independently verified API contract. The implementation now uses the publicly listed hosted MCP endpoint and the documented `list_assets` and `check_asset` tool schemas.

## Validation boundary

Unit tests mock the JSON-RPC handshake, session header, tool-call payload and fail-closed response handling. They do not prove the remote provider is currently reachable or that its live output matches the observed schema. Preview runtime verification is still required before claiming live Keldrin integration acceptance.
