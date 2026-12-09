# PPC judge demo walkthrough

## What the prototype demonstrates

PPC is a portfolio-aware Stock Intelligence Agent for tokenized stocks on Base. The current safe demonstration shows a source-backed research run, a constrained next-step recommendation, a contextual action handoff and the live state of monitoring and compliance gates.

The workflow is deliberately honest about which stages are operational and which still require owner-controlled configuration. Do not describe deterministic synthesis as an LLM response, an indicative quote as an executable offer, a monitoring cursor as a wallet transfer, or a queued alert as a delivered notification.

## Suggested live walkthrough

1. **Open Portfolio and Markets.** Show the supported-asset experience and the Base network context. If connecting a wallet, use a read-only demonstration; no transaction is needed for this walkthrough.
2. **Open Research for a supported tokenized stock.** Search by company name or ticker. Research is independent of Watchlist membership. Confirm that PPC resolves one exact, verified Base contract rather than relying on ticker text alone.
3. **Walk through the agent workflow card.** It reports the evidence count and source coverage, the explanation mode, the recommended next research step, the action handoff requirement and the latest monitoring status. Open primary sources rather than presenting publisher headlines as established facts.
4. **Review the analysis.** Explain what changed, why it may matter, which verified positions match the exact contract (only when the user opts in to fresh portfolio context), what remains uncertain and what would invalidate the interpretation. Current default mode is deterministic/source-based; Workers AI inference is not active.
5. **Choose “Prepare to buy” or “Prepare to sell” only to inspect the contextual action workspace.** The workspace rechecks token identity, jurisdiction/issuer eligibility, counterparty screening, route availability, quote freshness and simulation. It must remain blocked when required policies or screening are not configured. Do not imply that a displayed indicative quote is executable.
6. **Show Monitoring and Cloud Sync readiness.** Distinguish issuer-monitor health, Base transfer scan progress, alert preferences, push permission and email-provider readiness. A scan is not proof of an individual transfer, and saving a preference is not proof of delivery.

## Current limitations to disclose

- AI inference remains disabled pending verification of the Cloudflare account's free-tier status and separate owner approval. No paid AI provider or fallback is used.
- RWA eligibility policy and an approved counterparty-screening provider are not configured. Firm quotes and execution therefore remain fail-closed.
- A real wallet signature or transaction is not part of this demo. PPC requires explicit user review and wallet signature for every transaction.
- Real push/email delivery requires the user's opt-in, a valid destination and a configured delivery provider. Do not claim delivery without a successful delivery record.
- Use live, correctly labelled sources at demo time. If a source is stale, missing or rate-limited, show that state instead of substituting invented data.

## Submission framing

**One-line pitch:** PPC turns developments around Base tokenized stocks into evidence-backed, portfolio-aware decisions and a compliance-gated path to user-approved action.

**What is original in the prototype:** the agent loop joins verified token identity, issuer and market evidence, wallet-scoped monitoring, source-aware synthesis, recommendation constraints and contextual route preparation in one research workflow.

**Do not claim:** autonomous trading, guaranteed best execution, shareholder rights, issuer endorsement, live AI inference, completed counterparty screening, a successful wallet trade or a delivered notification unless each is independently verified.
