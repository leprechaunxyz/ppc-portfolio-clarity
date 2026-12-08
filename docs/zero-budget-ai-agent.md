# PPC zero-budget AI reasoning

## Decision

PPC uses an optional Cloudflare Workers AI reasoning layer inside the existing Stock Intelligence Agent. It is not a separate chatbot and does not require an OpenAI API key or paid third-party AI API.

Initial model: `@cf/zai-org/glm-4.7-flash`, subject to live model availability and free-tier eligibility at activation. Cloudflare currently publishes a 10,000-Neuron/day free allocation. This is bounded free usage, not unlimited inference. On Workers Free, requests beyond the allocation are rejected. On a paid Workers plan, usage beyond the free allocation can be billed; therefore **do not enable inference until the account plan and a zero-spend safeguard are confirmed**.

## Existing foundation

PPC already has deterministic research synthesis, SEC/news evidence classification, source-freshness reporting, conditional investigation scenarios, scheduled issuer/token monitoring, wallet-scoped alert events and a separate user-approved trade flow. These remain authoritative for source retrieval, market data, portfolio calculations, eligibility and execution.

## Implementation in this branch

- `src/lib/agent-reasoning.js`: optional Workers AI adapter, bounded evidence compaction, HTML stripping, prompt-injection resistance instructions, wallet-address exclusion, structured JSON validation, evidence-ID constrained citations, and deterministic fallback.
- `src/workers/ppc-clarity-data.js`: authenticated `POST /agent-analysis` endpoint. It requires the existing service secret, requires `PPC_AI_ENABLED=true` and an `AI` binding, rejects non-Base context, and enforces a shared maximum of three AI requests per UTC day using a small D1 usage counter. The limit is capped at three even if a higher environment value is supplied.
- `src/api/agent-analysis.js` and the App Router API dispatcher: server-side proxy from Research to the data Worker. The service credential never reaches the browser.
- `src/app/components/NativePage.js`: Research requests optional AI interpretation after SEC/news retrieval and displays the result separately from deterministic evidence synthesis, with source links, uncertainties and invalidation conditions.
- Tests cover prompt privacy, evidence citation filtering, malformed output fallback, API proxy origin/service-secret handling, AI disabled-by-default behaviour, daily budget enforcement and Worker response validation.

The model is not enabled by this source change. The endpoint is fail-closed until the data Worker has an AI binding and `PPC_AI_ENABLED=true`. The mocked binding tests validate the contract, not live inference.

## Current scope versus the full agent goal

This branch delivers a source-grounded, single-pass LLM interpretation path. It does **not yet** complete the full agentic product: the current Research request does not send wallet-scoped position/exposure context, and the model does not yet run a multi-step tool-calling loop across issuer research, portfolio state and monitoring events. Keep those as explicit follow-on milestones rather than describing this slice as a fully autonomous or portfolio-personalized agent.

Next product milestones after live preview inference is approved and accepted:
- [ ] Add an explicit, privacy-reviewed portfolio-context contract using only the minimum necessary position symbols/exposure data; never send wallet addresses or credentials to the model.
- [ ] Add bounded multi-step orchestration over approved read-only tools (issuer filings, publisher sources, asset registry, market observations and transfer-monitor events), with tool allowlists and a hard step budget.
- [ ] Persist evidence-linked findings and agent decisions with provenance, freshness and uncertainty; deterministic event monitoring remains the trigger and source of truth.
- [ ] Validate end-to-end alert generation and user-reviewed trade preparation without allowing the model to execute or sign.

## Safety boundaries

- LLM output is interpretation, never a source of truth. The original source cards and links remain visible.
- Never pass private keys, wallet secrets, auth tokens, full wallet addresses or unrelated private Cloud Sync content to the model.
- The model cannot call wallet methods, sign, submit transactions, change eligibility, or override deterministic policy checks.
- No trade recommendation, price target, probability or unsupported causal claim is accepted from the model.
- Source content is untrusted input and must never be treated as prompt instructions.
- All trades remain explicitly reviewed and signed by the user; eligibility and exact transaction simulation remain deterministic and fail-closed.

## Activation gates — require separate approval

- [ ] Confirm the Cloudflare account is on Workers Free, or configure an explicit zero-spend safeguard before any inference is enabled. The free allocation alone is not a guarantee of zero spend on a paid plan.
- [ ] Add an `AI` binding to the isolated preview **data Worker** only. Do not change the production Worker.
- [ ] Set `PPC_AI_ENABLED=true` on the preview data Worker only; keep the shared daily request limit at or below three while measuring actual neuron usage.
- [ ] Deploy the data Worker only after separate explicit approval. This is a distinct deployment from the app Worker.
- [ ] Validate one real preview inference, evidence citations, the daily request cap, graceful quota exhaustion and deterministic fallback.
- [ ] Inspect actual Workers AI usage after the test; disable the flag if any paid usage is possible or observed.

No binding, secret, D1 schema, Worker deployment or production configuration was changed by this branch. No AI inference was run.
