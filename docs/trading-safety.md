# Trading safety and issuer eligibility

PPC is a non-custodial interface. It does not hold assets, control wallets, or submit a transaction without an explicit user signature. This document records the runtime controls that must remain in place before enabling tokenized-stock trading.

## Jurisdiction and issuer policy

Trading eligibility is evaluated server-side for every quote request. It is not inferred from a ticker, client-side setting, wallet address, or browser-provided country header.

The runtime policy requires:

- `RWA_ALLOWED_COUNTRIES`: the platform-level ISO 3166-1 alpha-2 country allowlist.
- `RWA_BLOCKED_COUNTRIES`: the operator-maintained country blocklist.
- `RWA_ASSET_RULES`: JSON keyed by the exact lowercased token contract address. Each asset rule must include non-empty `allowedCountries` and `excludedCountries` arrays.

The platform allowlist and exact-asset rule must both allow the request country. Missing, malformed, incomplete, or unknown policy fails closed. A ticker or issuer name is never used as the policy key.

The United States is hard-blocked in code even if an operator configuration attempts to allow it. Other restricted jurisdictions are blocked. Where country-level geolocation is insufficient for a regional restriction, the system also fails closed rather than assuming eligibility.

Country context is taken from Cloudflare's trusted `request.cf.country` at the API proxy boundary. The proxy removes any caller-supplied internal country header; the legacy adapter copies only that sanitized value to the handler. Browser headers, query parameters, and client-side assertions are not trusted as geolocation.

The user must also provide the explicit non-U.S.-person and permitted-jurisdiction attestation in the Trade workspace. This is a user declaration, not identity verification. Geolocation is an additional control, not proof of a person's legal status.

**Do not invent issuer country rules.** Populate `RWA_ASSET_RULES` only from current, authoritative issuer/distributor terms for the exact token contract. If those terms are unavailable or ambiguous, leave the rule absent so trading remains disabled. Do not copy a generic issuer rule across contracts without verifying that it applies to each asset.

## Token registry eligibility

Before a firm quote can be prepared, the exact Base token contract must be present in a complete registry result and have valid decimals, a valid multiplier, known unpaused issuer features, and a positive fresh issuer NAV. Missing pause metadata, incomplete registry pagination, malformed metadata, future-dated NAV, or NAV older than the accepted freshness window fails closed.

Issuer NAV and multiplier are reference valuation inputs. They are not DEX market prices or executable quote prices.

## Base B20 transfer controls

For Base B20 assets, the client preflight reads the token's transfer pause state and the Policy Registry authorization for:

- the connected wallet's role in the transfer (sender for sells, receiver for buys); and
- the verified 0x AllowanceHolder execution adapter.

The preflight fails closed if the token or Policy Registry state cannot be read, if a configured policy ID does not exist, or if the address is not authorized. Policy scopes are the canonical B20 scope hashes.

The other transfer counterparty is route-dependent. Immediately before signing, PPC runs `eth_call` on the exact firm transaction from the connected wallet against current Base state. That simulation checks the actual transfer path, including the route-dependent sender/receiver and executor policy enforcement. A revert prevents submission. The wallet and chain are rechecked after simulation.

A successful preflight is not a guarantee that a later transaction will succeed: issuer policies, balances, liquidity, and chain state can change between simulation and inclusion.

## Execution restrictions

- Base mainnet only (chain ID 8453).
- Only the verified 0x AllowanceHolder adapter is currently executable. Uniswap is an independent indicative quote source, not an executable adapter.
- Approval is exact-amount and bound to the verified spender. The exact approval call is simulated with the connected wallet, and wallet/chain state is rechecked before the signature request.
- No standing approvals, custody, private-key handling, or autonomous execution.
- Quote expiry, wallet/chain changes, token/pair/amount mismatch, unsupported provider, unsafe transaction value/gas, and failed simulation prevent signing.
- Estimated route economics must not be described as guaranteed best execution.

## Operator release checklist

Before enabling any asset:

1. Verify the exact token contract against the authoritative issuer registry.
2. Confirm current issuer terms and populate the exact-address country rule.
3. Confirm the platform allowlist and blocklist are current.
4. Confirm the edge geolocation proxy is active in the deployed runtime.
5. Confirm the Base B20 transfer preflight and exact transaction simulation are enabled.
6. Test the route with an eligible wallet in a permitted jurisdiction using the real wallet provider.
7. Record the result without claiming shareholder rights, issuer endorsement, or execution guarantees that have not been independently verified.

Cloud Sync Worker bindings and secrets are separate from the jurisdiction controls. They must not be changed as part of this policy work without explicit approval.
