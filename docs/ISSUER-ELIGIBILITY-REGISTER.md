# Issuer and jurisdiction eligibility register

This register is the source-of-truth checklist for deciding whether an asset may be enabled in PPC. It is intentionally conservative. A blank or pending field means the asset is not eligible for live quotes.

## Current Base registry integration

| Field | Current finding | Decision |
|---|---|---|
| Registry source | Coinbase Tokenized Stocks API, consumed by `src/api/assets.js` | Discovery only; not proof of distribution permission |
| Issuer / product | Coinbase Tokenized Stocks (B20) | Treat each verified contract as a separate policy record |
| Public eligibility statement | Offered under Regulation S; unavailable to US persons and other restricted jurisdictions | US block is mandatory; other exclusions require authoritative issuer confirmation |
| Public country-by-country allowlist | Not identified in the reviewed Coinbase public disclosures | Do not infer an allowlist from Coinbase exchange, token-sale, or unrelated product availability |
| Nigeria | Nigerian SEC materials state that digital assets qualifying as securities and related offering/trading/investment services can be regulated | Legal review required before offering these instruments to Nigerian users; no approval inferred |
| 0x | Integrator must block the US, comprehensive-sanctions jurisdictions, jurisdictions where the asset offer is unlawful, issuer-excluded jurisdictions, and other issuer/legal restrictions | Platform-wide mandatory conditions |

## Enablement requirements per token contract

Before adding an address to `RWA_ASSET_RULES`, record all of the following:

1. Exact Base chain ID and contract address verified against the issuer's official registry.
2. Issuer legal name and product name.
3. Current prospectus, final terms, offering restrictions, and subsequent supplements.
4. Issuer-published excluded jurisdictions and any investor-category / residency / person restrictions.
5. Countries where PPC may lawfully make the secondary-market trading interface available, based on counsel's review of PPC's actual business model and operating entity.
6. 0x agreement requirements and any additional provider restrictions.
7. Date checked, source URLs, reviewer, and next review date.

A token may remain visible for read-only research while its buy/sell actions remain disabled.

## PPC operating-entity status

As of 2026-12-07, PPC has not been incorporated. No registered operating entity or incorporation jurisdiction has been confirmed. This is a material open item for provider onboarding, the platform-level jurisdiction analysis, and legal review. Do not represent the project as an incorporated business or complete entity-level 0x attestations on its behalf.

## Current decision

**No live RWA token is approved by this register yet.** Coinbase's general public disclosures do not supply a definitive country allowlist for the PPC integration, and PPC's own operating-entity / regulatory position has not been confirmed. The platform allowlist and token policies therefore remain empty and fail closed.

This is an operational control register, not legal advice or a legal opinion. Do not populate country arrays from general exchange availability lists, unrelated Coinbase products, aggregator websites, or assumptions based on the user's apparent location.


## Mandatory counterparty screening gate

Country geolocation and a self-attested non-U.S.-person checkbox are not sufficient to enable a firm quote or execution. Before enabling those actions, an approved provider adapter must verify and return fresh, explicit clear results for:

- Investor/person eligibility, including restricted-person and non-U.S.-person requirements.
- Beneficial-owner eligibility, including whether the instrument is being acquired for the benefit of a restricted person.
- Applicable sanctions screening for the person and beneficial owner.
- Source wallet screening.
- Destination wallet screening.

No provider has been approved or implemented. The execution gate therefore remains hard-coded fail-closed; setting environment flags or country allowlists alone cannot enable firm quotes or trades. Indicative price discovery remains a separate, non-executable capability subject to the existing country/asset checks.
