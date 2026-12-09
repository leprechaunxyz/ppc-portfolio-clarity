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

const MAX_SCREENING_AGE_MS = 5 * 60 * 1000;

/**
 * Validate a provider response against the PPC screening contract.
 * This is a pure adapter boundary only: no provider is approved or configured,
 * and the trade API must continue to fail closed until an owner-approved
 * provider is integrated and invoked server-side.
 */
export function evaluateRwaCounterpartyScreeningResult({
  result,
  expectedSubject,
  approvedProviderIds = [],
  now = Date.now(),
} = {}) {
  const providerId = String(result?.providerId || "").trim();
  if (!providerId || !approvedProviderIds.includes(providerId)) {
    return { allowed: false, code: "SCREENING_PROVIDER_NOT_APPROVED", reason: "The screening provider is not on the server-side approved provider list." };
  }

  const referenceId = String(result?.referenceId || "").trim();
  if (!referenceId || referenceId.length > 200) {
    return { allowed: false, code: "SCREENING_REFERENCE_MISSING", reason: "The screening provider did not return a valid audit reference." };
  }

  const checkedAt = Date.parse(result?.checkedAt || "");
  if (!Number.isFinite(checkedAt) || checkedAt > now || now - checkedAt > MAX_SCREENING_AGE_MS) {
    return { allowed: false, code: "SCREENING_RESULT_STALE", reason: "The screening result is missing, future-dated or older than the permitted freshness window." };
  }

  const actual = result?.subject || {};
  const expected = expectedSubject || {};
  const subjectFields = ["personRef", "beneficialOwnerRef", "sourceWallet", "destinationWallet"];
  for (const field of subjectFields) {
    const value = String(expected[field] || "").trim();
    const returned = String(actual[field] || "").trim();
    if (!value || !returned || value.toLowerCase() !== returned.toLowerCase()) {
      return { allowed: false, code: "SCREENING_SUBJECT_MISMATCH", reason: "The screening response does not bind to the exact person, beneficial owner, source wallet and destination wallet being checked." };
    }
  }

  const checks = result?.checks || {};
  const failedChecks = REQUIRED_COUNTERPARTY_CHECKS.filter((key) => checks[key]?.status !== "clear");
  if (failedChecks.length) {
    return {
      allowed: false,
      code: "SCREENING_CHECKS_NOT_CLEAR",
      failedChecks,
      reason: "One or more required screening checks are not explicitly clear. Review or unavailable results must not proceed.",
    };
  }

  return {
    allowed: true,
    code: "SCREENING_CLEAR",
    providerId,
    referenceId,
    checkedAt: new Date(checkedAt).toISOString(),
    validUntil: new Date(checkedAt + MAX_SCREENING_AGE_MS).toISOString(),
    completedChecks: [...REQUIRED_COUNTERPARTY_CHECKS],
  };
}

/**
 * Invoke an injected, owner-approved provider adapter and validate its response.
 * No provider is configured by default; callers must pass an explicit approved
 * provider ID and adapter. Provider errors always block.
 */
export async function runRwaCounterpartyScreening({ adapter, providerId, approvedProviderIds = [], subject, now = Date.now() } = {}) {
  const fail = (code, reason) => ({ allowed: false, code, reason });
  const id = String(providerId || "").trim();
  if (!id || !approvedProviderIds.includes(id)) {
    return fail("SCREENING_PROVIDER_NOT_APPROVED", "The screening provider is not on the server-side approved provider list.");
  }
  if (!adapter || typeof adapter.screen !== "function" || String(adapter.providerId || "") !== id) {
    return fail("SCREENING_ADAPTER_UNAVAILABLE", "The approved screening adapter is unavailable or does not match the configured provider.");
  }
  const expected = subject || {};
  const personRef = String(expected.personRef || "").trim();
  const beneficialOwnerRef = String(expected.beneficialOwnerRef || "").trim();
  const sourceWallet = String(expected.sourceWallet || "").trim().toLowerCase();
  const destinationWallet = String(expected.destinationWallet || "").trim().toLowerCase();
  if (!personRef || !beneficialOwnerRef || !/^0x[a-f0-9]{40}$/.test(sourceWallet)
    || !/^0x[a-f0-9]{40}$/.test(destinationWallet) || sourceWallet === destinationWallet) {
    return fail("SCREENING_SUBJECT_INVALID", "Screening requires distinct valid Base source/destination wallets and exact investor/beneficial-owner references.");
  }
  const exactSubject = { personRef, beneficialOwnerRef, sourceWallet, destinationWallet };
  let result;
  try {
    result = await adapter.screen({ subject: exactSubject });
  } catch {
    return fail("SCREENING_PROVIDER_ERROR", "The screening provider did not return a verifiable result. The action remains blocked.");
  }
  return evaluateRwaCounterpartyScreeningResult({
    result,
    expectedSubject: exactSubject,
    approvedProviderIds,
    now,
  });
}

export function getRwaCounterpartyScreeningStatus() {
  return {
    configured: false,
    provider: null,
    code: "COUNTERPARTY_SCREENING_NOT_CONFIGURED",
    requiredChecks: [...REQUIRED_COUNTERPARTY_CHECKS],
    reason: "Firm quotes and execution are disabled until an approved screening provider verifies the investor, beneficial owner, sanctions status, source wallet and destination wallet.",
  };
}
