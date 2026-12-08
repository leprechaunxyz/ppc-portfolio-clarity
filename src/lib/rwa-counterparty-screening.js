// No provider is currently approved or implemented for issuer-required
// person, beneficial-owner, sanctions, source-wallet and destination-wallet screening.
// Environment flags alone must never make the execution gate appear ready.
const REQUIRED_COUNTERPARTY_CHECKS = Object.freeze([
  "person",
  "beneficialOwner",
  "sanctions",
  "sourceWallet",
  "destinationWallet",
]);

export function getRwaCounterpartyScreeningStatus() {
  return {
    configured: false,
    provider: null,
    code: "COUNTERPARTY_SCREENING_NOT_CONFIGURED",
    requiredChecks: [...REQUIRED_COUNTERPARTY_CHECKS],
    reason: "Firm quotes and execution are disabled until an approved screening provider verifies the investor, beneficial owner, sanctions status, source wallet and destination wallet.",
  };
}
