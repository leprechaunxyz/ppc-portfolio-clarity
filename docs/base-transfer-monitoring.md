# Base token transfer monitoring

PPC's scheduled Stock Intelligence Agent can monitor ERC-20 `Transfer` logs involving authenticated wallets subscribed to a supported tokenized-stock asset.

## Scope and identity

- The token contract is resolved from the current token-registry monitoring snapshot by symbol only when that symbol maps to exactly one verified contract address.
- Ambiguous registry tickers are skipped. Transfer queries always use the resolved token contract address, never a ticker as an onchain identifier.
- Wallet filters are the exact wallet addresses stored as authenticated alert-subscription owners.
- New subscriptions persist the exact verified `token_address` after checking Base chain ID, complete registry pagination, unique ticker identity and exact contract equality. The scheduled scanner requires the stored token address to match the monitored contract.
- Legacy symbol-only subscriptions continue to receive company-news alerts but are excluded from transfer scans until re-enrolled with an exact contract address.
- Only transfers where a subscribed wallet is the sender or receiver are surfaced to that wallet. No other user's wallet activity is disclosed.

## RPC and chain guard

- Configure the Worker variable/secret `BASE_RPC_URL` with an HTTPS JSON-RPC endpoint for Base mainnet.
- The Worker checks `eth_chainId` and refuses to scan unless it returns 8453.
- The endpoint URL must not embed username/password credentials.
- If `BASE_RPC_URL` is absent, Cloud Sync reports transfer monitoring as `not_configured`; the existing registry/news monitoring continues independently. An existing successful transfer cursor is preserved during the outage so monitoring resumes from the last completed block when RPC is restored.
- No RPC endpoint or Worker secret is configured by this source change.

## Cursor and workload controls

- The first configured run records the current Base block as a baseline and does not backfill historical transfers. This avoids sending an unexpected historical alert flood.
- Subsequent runs scan from the last completed block plus one.
- Alchemy Free permits at most 10 blocks per `eth_getLogs` request on Base. The scanner therefore uses inclusive 10-block windows and rejects wider filters before sending them.
- Each window uses one token-contract-wide Transfer filter (contract address plus the ERC-20 Transfer event signature). The Worker filters decoded logs against the exact subscribed wallet set locally, avoiding separate sender/receiver requests and wallet-batch multiplication.
- The preview data Worker must run on a one-minute Cron (`* * * * *`). The scheduled handler performs news and token-registry refreshes only at UTC minute 0; intervening invocations run the transfer scanner only.
- The scanner has a global budget of at most 9 `eth_getLogs` calls per minute (7 during the hourly refresh), distributed fairly across the oldest transfer cursors. It scans only up to the available budget and persists the cursor after each fully processed 10-block range.
- At steady state, one actively monitored token needs roughly 3 log requests per minute on Base (about 30 blocks/minute). Alchemy documents 60 CUs per `eth_getLogs` call; that is approximately 7.8M CUs/month for one token at steady state. The 9-call global ceiling is a hard upper bound of approximately 23.3M CUs/month if continuously saturated, leaving limited room within the 30M Free allocation for other Alchemy calls. The scanner does not intentionally consume that ceiling when there is no backlog.
- With more than three continuously active token contracts, the Free-tier request budget may not keep every cursor at the chain head; the oldest cursors receive priority and any lag remains visible as `catching_up`. Do not silently widen ranges or advance a cursor past an incomplete scan.
- On RPC failure, the cursor remains at the last fully processed range and the same range is retried; alert insertion is idempotent.

## Alert semantics

- Alerts identify an ERC-20 transfer event and link to its Base transaction on Basescan.
- A transfer event is not labelled as a buy or sell. It may represent a transfer, mint, burn, bridge leg or DEX route leg.
- Token amounts are formatted using verified registry decimals when available; otherwise the alert explicitly reports base units.
- Transfer monitoring is separate from issuer NAV, DEX price/liquidity observations and executable quotes.

## Acceptance still required

- [x] Configure `BASE_RPC_URL` as an encrypted secret on the preview data Worker only; production remains untouched.
- [x] Verify the monitor passed its explicit Base chain-ID 8453 guard and established the first-run baseline on preview Worker/D1.
- [ ] Verify the next scheduled run advances the cursor and completes a forward Transfer-log range; also verify retry behavior and duplicate-log idempotency.
- [ ] Verify wallet-scoped alert delivery after a matching event and a configured push/email destination.
- [ ] Verify representative transfers against Base receipts and confirm that no trade classification is inferred from a generic Transfer log.

## Exact contract-bound subscriptions

- Portfolio auto-enrollment sends both the registry symbol and exact token contract address.
- The Cloudflare Worker verifies that the address is the unique contract for that symbol in a complete Base (8453) registry response before storing it in the wallet's alert subscription.
- The subscription's `token_address` is retained across later ticker-only preference updates.
- Raw transfer monitoring only scans when the subscription's stored contract address exactly matches the registry contract being monitored.
- Legacy/manual ticker-only subscriptions continue to receive supported company/registry alerts but do not receive raw token-transfer alerts until the Portfolio flow re-enrolls them with an exact contract address.
- If a ticker is ambiguous, the registry is incomplete, or the contract address changes, raw transfer monitoring fails closed rather than silently following a different contract.


## Preview runtime checkpoint — 8 Dec 2026

- Preview data Worker: `ppc-clarity-data-preview`; Cron: `0 * * * *`.
- `BASE_RPC_URL` is present as a `secret_text` binding; the secret value is never read or exposed. No production Worker was changed.
- AAPLC registry monitor succeeded at `2026-12-08T08:00:24.115Z`, with exact Base contract identity and 8 decimals. The enabled alert subscription stores the same exact token address.
- The transfer monitor recorded its first successful baseline at block `67,632,260`, `2026-12-08T08:00:27.435Z`, status `baseline`, error `null`. Because the Worker only records this baseline after `eth_chainId === 8453` and a valid `eth_blockNumber`, this confirms the chain guard passed.
- The baseline intentionally does not backfill history. The next hourly run must scan from block `67,632,261` onward and advance the cursor after all requested ranges and alert writes complete.
- As of `08:53 UTC`, no subsequent scheduled scan had occurred. D1 checks were read-only (`changed_db=false`, `rows_written=0`); no manual scan or deployment was performed.
- Push/email delivery is not verified; there are currently no configured push subscriptions or email provider delivery.


## Scheduled scan failure and diagnostic follow-up — 8 Dec 2026

- The 09:00 UTC scheduled AAPLC run recorded `status=error`, `error=Base RPC returned HTTP 400` at `2026-12-08T09:00:27.010Z`.
- The cursor remained at `67,632,260`; the unsuccessful range was not marked complete and no false transfer alert was emitted.
- The deployed Worker currently persists only the HTTP status for this failure, so the exact RPC method and provider error detail are not available from D1 or the current Observability event query.
- The source branch now includes a diagnostic-only change that records the RPC method and sanitized JSON error message. URLs, long credential-like tokens and non-JSON raw response bodies are not persisted. Regression tests cover detail capture and redaction.
- This diagnostic code has passed Next.js CI (282/282 tests, production build, 20 native routes) and Cloudflare compatibility/no-deploy validation. It is not yet active on the preview data Worker; deploying it requires explicit approval.
- No manual scan, secret change, D1 write, Worker deployment or production action was performed.


## Alchemy Free-tier scheduling change — source prepared, preview activation pending

- The data Worker source now supports one-minute scheduled invocations, while retaining hourly-only news and token-registry refreshes at UTC minute 0.
- The current preview data Worker schedule remains `0 * * * *` until the preview-only schedule update and Worker redeployment are approved and applied.
- The scanner source enforces the Alchemy 10-block maximum and a global nine-request-per-minute ceiling. It uses one token-wide Transfer filter per range and checks exact wallet membership before creating alerts.
- Source-level tests cover the 10-block filter boundary. Live acceptance still requires activating the one-minute preview Cron and deploying this source to `ppc-clarity-data-preview`, then observing cursor advancement without duplicate alerts.
- Production Worker, production Cron, and production RPC configuration remain untouched.
