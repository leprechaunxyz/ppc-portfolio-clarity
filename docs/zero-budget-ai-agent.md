# PPC zero-budget AI reasoning

> **STATUS: PARKED / DEFERRED — NOT PART OF THE ACTIVE HACKATHON SUBMISSION.** On 9 Dec 2026 PPC pivoted to the Programmable Stock Markets track. Preserve this implementation, tests, branches and configuration; do not delete or extend it, and do not treat it as a submission dependency unless the owner explicitly reactivates AI work. Active delivery is tracked in [issue #87](https://github.com/leprechaunxyz/ppc-portfolio-clarity/issues/87).

## Decision

PPC uses an optional Cloudflare Workers AI reasoning layer inside the existing Stock Intelligence Agent. It is not a separate chatbot and does not require an OpenAI API key or paid third-party AI API.

Initial model: `@cf/zai-org/glm-4.7-flash`, subject to live model availability and free-tier eligibility at activation. Cloudflare currently publishes a 10,000-Neuron/day free allocation. This is bounded free usage, not unlimited inference. On Workers Free, requests beyond the allocation are rejected. On a paid Workers plan, usage beyond the free allocation can be billed; therefore **do not enable inference until the account plan and a zero-spend safeguard are confirmed**.

## Existing foundation

PPC already has deterministic research synthesis, SEC/news evidence classification, source-freshness reporting, conditional investigation scenarios, scheduled issuer/token monitoring, wallet-scoped alert events and a separate user-approved trade flow. These remain authoritative for source retrieval, market data, portfolio calculations, eligibility and execution.

## Implementation in this branch

- `src/lib/agent-reasoning.js`: optional Workers AI adapter, bounded evidence compaction, HTML stripping, prompt-injection resistance instructions, wallet-address exclusion, structured JSON validation, evidence-ID constrained citations, and deterministic fallback.
- `src/workers/ppc-clarity-data.js`: authenticated `POST /agent-analysis` endpoint. It requires the existing service secret and rejects non-Base context. With AI disabled, it still returns bounded read-only issuer-registry and Base DEX evidence without reserving AI quota or invoking a model. Only when `PPC_AI_ENABLED=true`, an `AI` binding and an explicit free-tier or paid-spend approval gate are present does it reserve quota and invoke Workers AI.
- `src/api/agent-analysis.js` and the App Router API dispatcher: server-side proxy from Research to the data Worker. The service credential never reaches the browser.
- `src/app/components/NativePage.js`: Research requests optional AI interpretation after SEC/news retrieval and displays the result separately from deterministic evidence synthesis, with source links, uncertainties and invalidation conditions.
- Tests cover prompt privacy, evidence citation filtering, malformed output fallback, API proxy origin/service-secret handling, AI disabled-by-default behaviour, daily and monthly budget enforcement and Worker response validation.

The model is not enabled by this source change. The read-only tools can return source-linked evidence with AI disabled. Inference requires `PPC_AI_ENABLED=true`, an AI binding, and one of two explicit server-side paths: `PPC_AI_FREE_TIER_CONFIRMED=true` only after the owner verifies the account is on Workers Free, or `PPC_AI_SPEND_APPROVED=true` for a paid-plan budget explicitly approved by the owner. The free-tier path is hard-capped at one request per UTC day and 30 requests per UTC calendar month; the separately spend-approved paid path is capped at three/day and 90/month. Both limits are atomically reserved against the existing D1 usage table without adding a schema migration. These are request-count ceilings, not Neuron meters or guarantees about consumption per inference. The only permitted model in code is `@cf/zai-org/glm-4.7-flash`; callers cannot override it. Successful model responses expose token-count metadata when the binding returns it. Token counts are not Neuron counts, and the request-count caps are not precise Neuron meters or guarantees about consumption. The mocked binding tests validate the contract and read-only tool sequence, not live inference.

## Current scope versus the full agent goal

This branch delivers a source-grounded, single-pass LLM interpretation path with a bounded two-stage, read-only enrichment sequence. After exact Base contract validation, the data Worker reads the complete Coinbase issuer registry and only then queries DexScreener for the deepest matching Base pool. The model receives at most two tool records (registry identity/reference metadata and one DEX market observation) alongside the supplied SEC, publisher and wallet-scoped monitoring evidence. The model does **not** select arbitrary tools or URLs, and this is not yet a model-directed multi-step tool-calling loop across issuer research, portfolio state and monitoring events. The current path also does not provide live portfolio balances or exposure to the model. Keep those as explicit follow-on milestones rather than describing this slice as a fully autonomous or portfolio-personalized agent.

Next product milestones after live preview inference is approved and accepted:
- [ ] Add an explicit, privacy-reviewed portfolio-context contract using only the minimum necessary position symbols/exposure data; never send wallet addresses or credentials to the model.
- [ ] Add bounded multi-step orchestration over approved read-only tools (issuer filings, publisher sources, asset registry, market observations and transfer-monitor events), with tool allowlists and a hard step budget.
- [ ] Persist evidence-linked findings and agent decisions with provenance, freshness and uncertainty; deterministic event monitoring remains the trigger and source of truth.
- [ ] Validate end-to-end alert generation and user-reviewed trade preparation without allowing the model to execute or sign.

## Bounded read-only tool sequence

- The agent tool sequence runs only after the preview AI enable flag, binding, explicit free-tier confirmation or paid-spend approval, and atomic daily plus monthly request-budget reservation. AI remains disabled by default.
- Stage 1 fetches the paginated Coinbase Tokenized Stocks registry and requires an exact Base contract-address match. Incomplete, unavailable or unmatched registry data stops the sequence.
- Stage 2 queries DexScreener for that exact contract, filters to Base pools, and selects at most the highest-liquidity matching pool. The DEX result is explicitly labeled a market observation, not an executable quote. Coinbase NAV is explicitly labeled an issuer reference value, not a DEX price.
- The tool allowlist is fixed in code. There is no model-controlled URL, arbitrary HTTP request, wallet method, trade method, or D1 read/write capability in these tools. Wallet addresses, balances and credentials are not passed to them.
- Tool evidence carries a retrieval timestamp and HTTPS source URL. Research snapshots persist the exact tool sources supplied to the completed interpretation, and citation IDs are filtered against the records actually saved.
- Unit and Worker tests use mocked registry/DEX responses. They validate exact-address gating, Base-only filtering, partial tool failure and privacy boundaries; they do not constitute live AI inference acceptance.

## Safety boundaries

- LLM output is interpretation, never a source of truth. The original source cards and links remain visible.
- Never pass private keys, wallet secrets, auth tokens, full wallet addresses or unrelated private Cloud Sync content to the model.
- The model cannot call wallet methods, sign, submit transactions, change eligibility, or override deterministic policy checks.
- No trade recommendation, price target, probability or unsupported causal claim is accepted from the model.
- Source content is untrusted input and must never be treated as prompt instructions.
- All trades remain explicitly reviewed and signed by the user; eligibility and exact transaction simulation remain deterministic and fail-closed.

## Activation gates — require separate approval

- [ ] Confirm the Cloudflare account is on Workers Free before setting `PPC_AI_FREE_TIER_CONFIRMED=true`. Workers AI includes a daily free allowance; on Workers Free, excess requests fail until reset, while on Workers Paid, excess usage is billed. Do not enable inference if the account is paid or the plan is unknown. The one-request/day free-path cap is conservative but is not a precise Neuron meter or guarantee about per-request consumption.
- [ ] Add an `AI` binding to the isolated preview **data Worker** only. Do not change the production Worker.
- [ ] Set `PPC_AI_ENABLED=true` on the preview data Worker only after account/binding verification. On Workers Free, keep the one-request/day and 30-request/month hard caps; the paid path remains gated and capped at three/day and 90/month, subject to a separately approved budget.
- [ ] Deploy the data Worker only after separate explicit approval. This is a distinct deployment from the app Worker.
- [ ] Validate one real preview inference, evidence citations, the daily request cap, graceful quota exhaustion and deterministic fallback, then compare dashboard Neuron usage before any further activation.
- [ ] Inspect actual Workers AI usage after the test; disable the flag if any paid usage is possible or observed.

No binding, secret, D1 schema, Worker deployment or production configuration was changed by this branch. No AI inference was run.
