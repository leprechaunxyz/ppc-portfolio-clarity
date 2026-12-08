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
- The Alchemy Free-tier Base `eth_getLogs` range is limited to 10 blocks, so the monitor uses Alchemy's Base-supported `alchemy_getAssetTransfers` endpoint instead. The Transfers API is included in Alchemy Free and is documented at 120 compute units (CUs) per request.
- Each query is scoped to one exact verified token contract using `contractAddresses` and `category: ["erc20"]`; the Worker filters the returned transfer records against the exact subscribed wallet set before creating wallet-scoped alerts. Zero-value ERC-20 transfers are retained.
- The Worker persists the pending block range and Alchemy `pageKey` in D1, then resumes pagination on the next invocation. Alchemy documents a 10-minute page-key TTL; the Worker restarts the uncommitted range from its last committed cursor if a saved key is older than eight minutes.
- The preview data Worker must run on a five-minute Cron (`*/5 * * * *`). News and token-registry refreshes remain hourly at UTC minute 0; intervening invocations run the transfer scanner only.
- The scanner waits 1,500 Base blocks (five minutes at the current five-block-per-second canonical cadence) before querying, to allow the Transfers API indexer time to catch up. Each token scan window is capped at 3,000 blocks per invocation, so it can recover from a short backlog.
- Each Transfers API page is capped at 100 records (`maxCount: 0x64`), and the global budget is at most 5 page requests per five-minute invocation (4 during the hourly refresh). This bounds response parsing to at most 500 transfer records per invocation under Cloudflare Workers Free's 10ms Cron CPU limit. The oldest cursors receive priority. Alchemy documents 120 CUs per page request: the hard ceiling, if continuously saturated, is approximately 5.1M CUs/month, below the Free allocation of 30M CUs/month. A token returning one page per invocation uses approximately 1.04M CUs/month. Actual usage should be lower when there is no backlog.
- The cursor advances only after every page for the requested range has been processed. A pending page key never advances the cursor. If a page fails or expires, the cursor remains at the last completed range and the same range is retried; alert insertion is idempotent.
- Transfer API results are an indexed data product, not raw node logs. The five-minute indexing buffer is a conservative operational safeguard, not a published completeness SLA; live acceptance must confirm that delayed ranges return complete data before this monitor is treated as production-grade.

## Acceptance still required

- [x] Configure `BASE_RPC_URL` as an encrypted secret on the preview data Worker only; production remains untouched.
- [x] Verify the monitor passed its explicit Base chain-ID 8453 guard and completed five consecutive scheduled Alchemy Transfers API scans on preview Worker/D1, advancing both monitored cursors without RPC errors or pending page keys.
- [x] Exercise the retry path in an isolated Worker test harness: simulate an Alchemy HTTP 429, verify the cursor remains unchanged and the same range is retried, then replay a transfer across a page-key retry and verify only one wallet alert is inserted. No failure was injected into the live preview.
- [x] Verify wallet-scoped alert isolation and assert that a generic ERC-20 transfer alert explicitly does not claim a buy or sell.

- [ ] Verify wallet-scoped alert delivery after a matching event and a configured push/email destination.
- [ ] Verify a representative Alchemy Transfers API record against the raw Base `eth_getTransactionReceipt` response for the same transaction and confirm that no trade classification is inferred from a generic Transfer log.
- Event-level reference found (not counted as raw-receipt acceptance): [Bitquery Base transaction `0xfe38b24cd962454b351c3c86f818bcce91b41c3cf9f910acf9109f7cf06fe4ce`](https://explorer.bitquery.io/base/tx/0xfe38b24cd962454b351c3c86f818bcce91b41c3cf9f910acf9109f7cf06fe4ce/events), block `66,639,075`. Its event view lists an SNDKc `Transfer` emitted by `0xb200000000000000000000397293cb8cda9a10c5`, from pool `0x2836e062a3fe75943a7f4a552e2365b98e414e75` to `0x7c8779bd5535f9c10a1ff3da066d58df8b8e4868`, raw amount `68,385,260` (0.68385260 SNDKc at 8 decimals), alongside the pool's `Swap` event in the same transaction. This illustrates why the scanner labels a transfer as a transfer rather than inferring a buy/sell. The independent explorer event listing is not a substitute for fetching and matching the raw RPC receipt and Alchemy record.

## Exact contract-bound subscriptions

- Portfolio auto-enrollment sends both the registry symbol and exact token contract address.
- The Cloudflare Worker verifies that the address is the unique contract for that symbol in a complete Base (8453) registry response before storing it in the wallet's alert subscription.
- The subscription's `token_address` is retained across later ticker-only preference updates.
- Raw transfer monitoring only scans when the subscription's stored contract address exactly matches the registry contract being monitored.
- Legacy/manual ticker-only subscriptions continue to receive supported company/registry alerts but do not receive raw token-transfer alerts until the Portfolio flow re-enrolls them with an exact contract address.
- If a ticker is ambiguous, the registry is incomplete, or the contract address changes, raw transfer monitoring fails closed rather than silently following a different contract.


## Initial 08:00 UTC preview runtime checkpoint (historical)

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


## Alchemy Free-tier Transfers API migration — preview active, first live validation

- The initial Transfers API deployment used 1,000-record pages; after measuring the Cloudflare Workers Free CPU budget, the active preview source was tightened to 100 records per page and five page requests per five-minute invocation. Exact contract filtering, wallet-local matching, and persisted page-key pagination are unchanged.
- The preview data Worker Cron is now `*/5 * * * *`; news and token-registry refreshes remain hourly at UTC minute 0.
- The scanner uses a 1,500-block indexing buffer, 3,000-block per-token range cap, and the current global page budget of five requests per five-minute run (four during the hourly refresh). Page keys older than eight minutes are discarded and the uncommitted range is safely retried from the committed cursor.
- Source-level tests cover Alchemy transfer normalization, exact contract/range validation, raw integer amounts and pagination-related bounds. The active preview deployment is version `c101addb-d688-4ba5-96af-b9a2c2620ec6` (deployment `62a336bc-2563-43c0-8ab6-79222671df56`, 100% traffic), and its main module matches PR #9 head `14a60bc3fa553d520171208a3b5fb2eed0affdc2` byte-for-byte. The first run after this deployment completed at 11:25:23 UTC: AAPLC advanced to block `67,641,260` (`catching_up`); SNDKC advanced to `67,692,242` (`success`). Both errors are null, no page key is pending, no new Base transfer alerts were created in the checked range, and duplicate `(user_id,event_key)` count is zero. Further scheduled runs are still needed to complete AAPLC catch-up and build confidence in Transfers API indexing completeness.
- Production Worker, production Cron, and production RPC configuration remain untouched.


## Alchemy Free-tier preview runtime — 8 Dec 2026

- Preview data Worker `ppc-clarity-data-preview` runs on Cron `*/5 * * * *`; news and token-registry refresh remain hourly at UTC minute 0.
- Eight consecutive scheduled Transfers API runs completed at 11:15:23, 11:20:23, 11:25:23, 11:30:23, 11:35:23, 11:40:23, 11:45:23, and 11:50:23 UTC. Each run advanced both monitored token cursors; all stored errors were null and no page key remained pending.
- Cursor checkpoints:
  - AAPLC: `67,632,260 → 67,635,260 → 67,638,260 → 67,641,260 → 67,644,260 → 67,647,260 → 67,650,260 → 67,653,260 → 67,656,260`; status `catching_up` while it processes its older backlog.
  - SNDKC: `67,686,277 → 67,689,255 → 67,690,742 → 67,692,242 → 67,693,745 → 67,695,247 → 67,696,742 → 67,698,247 → 67,699,744`; status `success` at each observed checkpoint.
- The 11:25, 11:30, 11:35, 11:40, 11:45, and 11:50 UTC runs used the tightened preview source: 100 records per Alchemy page, maximum five page requests per five-minute invocation (four during hourly refresh), and at most 500 records parsed per invocation. The D1 pagination columns exist and no page key remained pending.
- Read-only D1 checks found no persisted `Base token transfer` alert events in these scanned ranges. This is not a claim that no transfers occurred elsewhere; no wallet identifiers were selected and no manual scan or D1 write was performed.
- Active preview deployment: `62a336bc-2563-43c0-8ab6-79222671df56`, version `c101addb-d688-4ba5-96af-b9a2c2620ec6`, 100% traffic. Existing D1 and secret binding names and the five-minute Cron were preserved.
- Production Worker, Cron, D1 and RPC configuration remain untouched. An isolated Worker test harness now passes controlled HTTP 429 retry, page-key replay idempotency, and wallet scoping: a transfer involving one subscribed wallet creates one alert for that wallet and none for another wallet subscribed to the same token. Remaining live acceptance: configure a push or email destination and verify delivery after a matching event; compare a representative transfer against a Base receipt.
