# Cloud Sync API contract

This inventory is derived from the deployed frontend bundle on branch `recovery/restore-live-app`. It records the request shapes currently used by the client; response fields are documented only where the client consumes them. The authenticated legacy service remains the system of record.

## Authentication and saved reviews

| Route | Method | Client request | Client use / observed response |
|---|---|---|---|
| `/api/reviews` | GET | Session cookie; no body | Loads `reviews`; client indexes by `review_key`. Requires authenticated session. |
| `/api/reviews?action=session` | GET | Session cookie; no body | Session restore; expects `authenticated` and `address`. |
| `/api/reviews?action=challenge` | POST | `{ address }` | Wallet-signature challenge; expects `message`, `nonce`, and optionally `issuedAt`, `expiresAt`. |
| `/api/reviews?action=verify` | POST | `{ address, nonce, signature, issuedAt, expiresAt }` | Verifies wallet signature; expects `authenticated`. |

## Watchlist

| Route | Method | Client request | Client use / observed response |
|---|---|---|---|
| `/api/reviews?action=watchlist` | GET | Session cookie; no body | Expects `watchlist` entries with address/token_address, symbol, and name/issuer_name. |
| Same | POST | `{ tokenAddress, symbol, issuerName }` | Adds or syncs one company. |
| Same | DELETE | No body | \`{ tokenAddress, symbol, issuerName }\` for the company being removed. The client passes the selected saved company as the DELETE body. |

## Alerts and notification history

| Route | Method | Client request | Client use / observed response |
|---|---|---|---|
| `/api/reviews?action=alerts` | GET | Session cookie; no body | Expects `events` and `subscriptions`. |
| Same | POST | `{ symbol, enabled: true, minPriority }` | Enables/updates a company alert. |
| Same | DELETE | `{ symbol, enabled: false, minPriority }` | Removes a company alert. |
| `/api/reviews?action=alert-event` | POST | `{ symbol, eventKey, title, sourceUrl, publishedAt, eventType, priority }` | Records an observed alert event. |
| `/api/reviews?action=alert-events-read` | POST | `{ eventKey }` or `{ all: true }` | Marks one or all events read. |

## Notification and email preferences

| Route | Method | Client request | Client use / observed response |
|---|---|---|---|
| `/api/reviews?action=notification-preferences` | GET | Session cookie; no body | Expects `preferences` (client uses `notifyElevated`, `notifyStandard`). |
| Same | POST | `{ notifyElevated, notifyStandard }` | Saves notification preferences. |
| `/api/reviews?action=email-preferences` | GET | Session cookie; no body | Expects `preferences`, `providerConfigured`. |
| Same | POST | `{ email, enabled, cadence }` | Saves email delivery settings. |
| `/api/reviews?action=email-delivery-status` | GET | Session cookie; no body | Expects `counts` and `providerConfigured`. |
| `/api/reviews?action=monitoring-status` | GET | Session cookie; no body | Expects `monitoring` and `intervalHours`. |

## Web Push

| Route | Method | Client request | Client use / observed response |
|---|---|---|---|
| `/api/reviews?action=push-public-key` | GET | Session cookie; no body | Expects `publicKey`. |
| `/api/reviews?action=push-subscription` | POST | PushSubscription JSON from `subscription.toJSON()` | Saves a browser push subscription. |
| Same | DELETE | `{ endpoint }` | Removes a browser push subscription. |

## Proxy and security invariants

- The frontend uses the same-origin `/api/reviews` route; the API handler delegates to the legacy service.
- The proxy forwards only the explicit request-header allowlist: `accept`, `authorization`, `content-type`, `cookie`, `if-modified-since`, and `if-none-match`.
- The server-side Vercel protection-bypass secret is set by the proxy and cannot be overridden by a client header.
- Supported methods are GET, HEAD, POST, DELETE, and OPTIONS. Unsupported methods return 405.
- GET, HEAD, and OPTIONS do not forward a request body.
- Authentication must remain enforced by the legacy service. Do not replace its session, nonce, signature verification, or per-user authorization without a verified backend schema and migration plan.
- The client only explicitly sends `credentials: "include"` on some push/email calls; ordinary same-origin fetches use the browser's same-origin credential behavior.

## Verification boundary

This contract is a frontend-derived inventory, not a complete backend specification. In particular, DELETE semantics for watchlist/alerts, persistence guarantees, rate limits, nonce lifecycle, and account-isolation behavior require authenticated integration tests against the legacy service. Do not infer those semantics from this document.


## Authentication lifecycle audit (frontend-observed)

The current frontend implements challenge issuance (POST /api/reviews?action=challenge), wallet signing (personal_sign), verification (POST /api/reviews?action=verify), and session restoration (GET /api/reviews?action=session). The client bundle does not reference a logout action or a session-renewal action.

This is an integration gap, not proof that the legacy service lacks those capabilities. The legacy service remains the authority for nonce consumption, expiry enforcement, signature recovery, session rotation, revocation, and per-user authorization. Do not invent logout or renew action names or treat clearing browser state as server-side logout.

Before claiming the authentication lifecycle is complete, verify these cases against the legacy service using two controlled test wallets and independent cookie jars:

1. A challenge is bound to the requested wallet, expires, and can be consumed only once.
2. A signature from wallet A cannot authenticate wallet B; malformed, expired, reused, and wrong-address signatures are rejected.
3. A session cookie is HttpOnly, Secure, and has an intentional SameSite policy; session responses are private/no-store.
4. Session expiry and revocation are enforced server-side; an expired/revoked cookie cannot access reviews, watchlist, alerts, preferences, or push subscription data.
5. Logging out invalidates the server-side session, not only local UI state; replaying the old cookie fails.
6. Switching wallets and signing in as B cannot expose A's saved reviews, watchlist, alerts, preferences, or push subscriptions.
7. Challenge and verification endpoints have abuse controls (rate limits, bounded payloads, and safe error responses).

Until the backend contract or authenticated integration evidence is available, logout, renewal, nonce replay resistance, and session revocation remain **unverified**. The unauthenticated session check returning { authenticated: false, address: null } confirms only the anonymous response path.


## Preview end-to-end smoke test (2026-12-05)

Tested against preview deployment commit `c055534bfb76f7c6fd2dbbff23c918b1c09115c7`; production was not modified.

- Desktop landing page loaded and rendered the primary product CTA; no uncaught page errors.
- Workspace navigation opened `#/overview` and exposed the expected dashboard navigation.
- Watchlist search for Apple returned Apple Inc. / AAPLc with its verified Base Mainnet contract.
- One Add action displayed the saved confirmation and populated both Saved Companies and Money Train.
- The saved entry survived a full page reload and remained present in both sections.
- Mobile viewport (390px wide) passed landing, dashboard, and Watchlist checks with no horizontal document overflow.
- Live token registry returned 236 entries.
- Base portfolio scan for the zero address completed 236/236 balance reads with no failed reads and zero holdings.
- DexScreener returned Base market pairs for the Apple contract when queried through the `addresses` parameter. Symbol-only requests return no pairs; the market route expects contract addresses.
- Anonymous Cloud Sync session request returned `authenticated: false` and `address: null` with `Cache-Control: private, no-store, max-age=0`.

This smoke test does **not** verify wallet signature authentication, authenticated Cloud Sync persistence, logout/revocation, or two-wallet data isolation. Those remain subject to the authenticated integration checklist above.
