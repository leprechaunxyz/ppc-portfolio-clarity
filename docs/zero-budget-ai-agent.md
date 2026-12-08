# PPC zero-budget AI reasoning

## Decision

PPC will use Cloudflare Workers AI as its first hosted inference adapter, with a no-paid-API-key requirement. The initial model is `@cf/zai-org/glm-4.7-flash`, which Cloudflare currently lists among models available on Workers Free. Cloudflare's published free allocation is 10,000 Neurons per day; requests beyond the free allocation fail on Workers Free rather than silently upgrading. Recheck the live model catalog and pricing before enabling production use.

This is a bounded inference allowance, not unlimited free compute. Add usage monitoring and request budgets before broad rollout. Do not select models Cloudflare marks as requiring Workers Paid or prepaid credits.

## Existing foundation

PPC already has deterministic research synthesis, SEC/news evidence classification, source-freshness reporting, conditional investigation scenarios, scheduled issuer/token monitoring, wallet-scoped alert events, and a separate user-approved trade flow. These remain authoritative for source retrieval, market data, portfolio calculations, eligibility and execution.

The new `src/lib/agent-reasoning.js` module is an optional reasoning adapter. It accepts a Workers AI binding by dependency injection, compacts source evidence, strips HTML, limits prompt size, excludes wallet identifiers, asks for structured JSON and filters model-provided evidence IDs against the supplied evidence set. If the binding is absent, the model errors or output is invalid, it returns a deterministic-fallback status without breaking Research.

## Safety boundaries

- LLM output is interpretation, not a source of truth. UI must link to the original evidence and label AI-generated analysis.
- Never pass private keys, wallet secrets, full wallet addresses, auth tokens or unrelated private Cloud Sync content to the model.
- The model cannot call wallet methods, sign, submit transactions, change eligibility, or override deterministic policy checks.
- No trade recommendation, price target, probability or unsupported causal claim is accepted from the model.
- Source content is untrusted input and must never be treated as prompt instructions.
- All trades remain explicitly reviewed and signed by the user; eligibility and exact transaction simulation remain deterministic and fail-closed.

## Runtime wiring still required

- [ ] Add a Workers AI binding named `AI` to the isolated preview app Worker configuration only.
- [ ] Expose the binding to the server-side Research API route and call `analyzeEvidenceWithWorkersAI` after source retrieval.
- [ ] Preserve deterministic `buildResearchBrief` output as the fallback and keep original source cards/citations visible.
- [ ] Add per-request evidence/token limits, timeout handling, model usage telemetry and a daily budget guard. Never automatically purchase credits or upgrade plans.
- [ ] Run tests and no-deploy Cloudflare compatibility CI. No Worker binding change or deployment is authorized by this code change.
- [ ] After separate approval, configure the preview binding and verify one real inference call, free allocation visibility and graceful quota exhaustion. Production remains untouched.

## Acceptance

The agent is considered AI-integrated only when a real preview request invokes the configured Workers AI binding using source-grounded evidence, returns validated structured analysis with citations limited to supplied source IDs, and demonstrably falls back when AI is unavailable. A unit test with a mocked binding validates the adapter contract only; it is not live AI acceptance.
