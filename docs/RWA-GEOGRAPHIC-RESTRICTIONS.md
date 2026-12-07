# RWA geographic eligibility controls

PPC's 0x quote endpoint uses a fail-closed eligibility check before it calls the 0x API. This is an implementation control, not a legal determination or a guarantee that an offering is permitted.

## PPC operating status

PPC has not been incorporated as of 2026-12-07. There is currently no registered PPC operating entity or confirmed entity-level jurisdiction to use for 0x onboarding or a platform country allowlist. Do not submit an entity name, incorporation jurisdiction, or affirmative geographic-compliance representation on PPC's behalf. Keep `RWA_ALLOWED_COUNTRIES` and `RWA_ASSET_RULES` empty until the operating structure, applicable legal review, issuer terms, and 0x requirements are resolved.

## Required Cloudflare Worker variables

Configure the three non-secret policy values as GitHub Actions repository variables for the preview workflow. The workflow injects them into the generated `cloudflare.config.ts` as server-side Worker text bindings. Empty values deliberately keep RWA routing disabled. Do not put policy data in client-side code.

- GitHub Actions variable `RWA_ALLOWED_COUNTRIES`: comma-separated ISO 3166-1 alpha-2 country codes approved for PPC's platform-level operating footprint. Leave empty until reviewed; an empty value disables RWA quotes.
- GitHub Actions variable `RWA_ASSET_RULES`: JSON object keyed by lowercase token contract address. Every token must have an explicit issuer-reviewed `allowedCountries` list and an `excludedCountries` list.
- GitHub Actions variable `RWA_BLOCKED_COUNTRIES`: optional comma-separated additional country blocks maintained by the operator as sanctions and provider requirements change.
- `ZEROX_API_KEY`: Cloudflare Worker secret only (set it in the Worker settings; never in GitHub variables, frontend code, or chat). RWA routing also requires the separate 0x approval process.

Example policy shape (illustrative only; do not copy these countries as an approval decision):

```json
{
  "0x0000000000000000000000000000000000000000": {
    "allowedCountries": ["GB"],
    "excludedCountries": ["US"]
  }
}
```

The zero address above is a placeholder, not a real supported asset. Replace it only with a verified token contract and issuer-approved jurisdiction lists. A missing, malformed, or incomplete asset policy blocks quotes.

## Enforcement behavior

- The vinext `proxy.js` reads Cloudflare Workers `request.cf.country` before API route dispatch, deletes any client-supplied `x-ppc-edge-country`, and forwards a sanitized internal header. The legacy API adapter consumes only that internal header; it does not trust `CF-IPCountry`, query parameters, or browser assertions. This middleware handoff is required because vinext may reconstruct App Router route requests without preserving `request.cf`.
- Missing or invalid edge geolocation is blocked.
- Automated tests verify that a forged internal header is overwritten/removed and that the API adapter consumes only the sanitized value.
- The United States is always blocked.
- Cuba, Iran, and North Korea are blocked by the built-in broad-jurisdiction block. OFAC describes broad jurisdiction-based restrictions as applying to Cuba, Iran, North Korea and specified Ukrainian regions; it does not classify all of Ukraine as comprehensively sanctioned.
- Ukraine is separately blocked at country level because country-only IP geolocation cannot distinguish restricted regions from other Ukrainian regions. This is a conservative technical over-block, not a claim that all of Ukraine is comprehensively sanctioned.
- Review current official sanctions information before maintaining the operator blocklist: https://ofac.treasury.gov/faqs/10 and https://ofac.treasury.gov/sanctions-programs-and-country-information.
- The operator may add further country blocks using `RWA_BLOCKED_COUNTRIES`.
- A country must pass the platform allowlist and the token-specific issuer allowlist, and must not appear in the issuer exclusion list.
- Policy configuration failures block the quote before any 0x request is made.
- The live TradePanel first checks the same server policy through `/api/rwa-eligibility`; the 0x quote endpoint independently repeats the check before contacting 0x.
- The quote handler emits a structured eligibility decision log containing country, asset contract, allow/deny result, reason code, and timestamp; it does not log wallet addresses or raw IP addresses. Configure Cloudflare log retention/Logpush if a durable audit record is required.

## Important limitations and launch gate

IP geolocation is only one signal. It can be affected by VPNs, proxies, mobile carrier routing, and inaccurate IP databases. It does not establish a user's residence, beneficial ownership, sanctions-list status, or legal eligibility. Asset/issuer lists must be sourced from current issuer terms and reviewed for each security. Sanctions and securities rules change; the operator must maintain and periodically review the policy.

The current app prepares an unsigned quote and the wallet submits the transaction directly. This quote-endpoint gate does not control independent transactions submitted outside PPC, nor can it revoke a quote already copied by a user. Before enabling live RWA routing, add any identity/residency, wallet screening, transaction monitoring, and transaction-level expiry/revocation controls required by 0x, issuers, counsel, and the applicable regulatory regime. The current 30-second PPC quote-session timer is a user-interface freshness check only; it does not cryptographically invalidate 0x transaction calldata or revoke a quote already returned. Do not describe it as an on-chain or provider-enforced expiry. Protect the Worker origin so requests cannot bypass Cloudflare's geolocation layer.

See `ISSUER-ELIGIBILITY-REGISTER.md` for the current asset-by-asset evidence status. Do not represent PPC as fully compliant or tell 0x that all geographic restrictions are implemented until the operator has populated and verified the policies, tested blocked and allowed cases in the deployed environment, and completed the remaining legal/compliance review.
