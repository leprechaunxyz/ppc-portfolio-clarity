# User-reported UI regressions — 9 December 2026

This checkpoint records two issues reproduced in the current integration source and their targeted fixes.

## Prices page heading

- The Prices navigation destination remains the existing `/markets` route.
- The page-level heading is now `Prices`; the separate navigation label and route identity are unchanged.
- The route smoke test now expects `Prices` on `/markets`.
- Regression coverage asserts the page heading and route mapping.

GitHub: https://github.com/leprechaunxyz/ppc-portfolio-clarity/issues/52

## Cross-page scroll inheritance

- A destination with no saved per-route position now starts at scroll offset zero; it no longer inherits the previous route's scroll offset.
- A previously visited destination still restores its own saved position.
- Pending restoration is considered complete only when the viewport is actually within two pixels of the requested target. A higher old-page offset cannot prematurely satisfy a new top-of-page target.
- Markets Watchlist/Registry scope-specific scroll retention is unchanged.
- Regression coverage checks the new-route default and both pending-restore completion guards.

GitHub: https://github.com/leprechaunxyz/ppc-portfolio-clarity/issues/53

## Validation boundary

The first CI checkpoint on the intermediate commit passed 462/462 tests and compiled the optimized Next.js production build. Its route smoke test correctly caught the stale `Markets` expectation; that expectation has since been updated to `Prices`. The final source head still requires a fresh exact-head CI and Cloudflare preview build before these changes are accepted.

No production release, data Worker redeployment, Worker binding/secret changes, AI activation, or wallet transaction is part of this work.
