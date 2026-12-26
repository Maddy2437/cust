# Day 7 — Payment foundation, recovery and verification

Date: 26 December 2026. Repository: Maddy2437/cust (canonical backend). Target: clothing-store-prod, chnfvvtfvcccleyqvhap, eu-west-1. DSA SHEET was not accessed or modified. Admin repository requires no changes.

## Recovery and actual state

The interrupted run audited the Day 6 checkout and inventory design, wrote the payment migration and Edge handlers, implemented customer flows and passed 63 PostgreSQL and 32 Edge scenarios. The first hosted migration approval expired. On resumption all 16 changed files were recovered; a recursive Git tree verification against Day 6 (88 tracked blobs, none missing) and independent Supabase history/schema inspection established that no Day 7 remote operation had succeeded. Day 6 parent: `4154fd28b6d9a8b901dd155d5b9b87b13c673ed1`; admin unchanged at `543e83fdd709b3f7dd8e3e6a3cf940d20abcc69f`.

A renewed apply_migration approval initially expired; read-only inspection at that time still showed nine migrations and no payment schema. After the owner reviewed and explicitly authorized the exact 431-line SQL, the integration applied it once on 26 December 2026 at 16:41:53 UTC (22:11:53 IST). The connector assigned the hosted identifier `20261226164153_payment_checkout` rather than the original local identifier `20261226112340_payment_checkout`.

## Hosted acceptance and migration reconciliation

The independent post-deployment audit confirmed 10 hosted migration records, exactly one payment_checkout entry, and a byte-for-byte match between the stored migration statement and the approved local SQL:

- Canonical filename: `supabase/migrations/20261226164153_payment_checkout.sql`.
- Original reviewed filename: `20261226112340_payment_checkout.sql` (renamed, not retained as a second migration).
- Git blob: `498841da5a0995adc511c3ad065a7c0072948fac`.
- SHA-256: `8b81954d0b5102c5fcbafbb22c0e84170b53b2d9574eeae2771d7ad75091b435`.
- 431 lines, 38,822 bytes. Prior nine migrations unchanged.
- All 29 reviewed function definitions and permissions verified; 66 existing RLS policies and prior table permissions unchanged. Private payment_events RLS enabled without public table privileges.
- Hosted payment_configuration, orders, payments, payment_events and inventory_reservations all contained zero rows; Razorpay and COD explicitly reported disabled. No Edge Functions deployed.
- Existing clothing-checkout-expire scheduler active every minute; last three observed runs succeeded (16:46–16:48 UTC).

The owner approved repository-only reconciliation and publication (Option B). Rename the file to the hosted timestamp without changing its SQL, reapply nothing, and publish the previously tested implementation source. No hosted migration repair or history rewrite. This release does not interact with hosted Supabase or activate payment methods. The locally installed linked CLI is still unavailable; a future authorized CLI session must compare the ledger and use a dry run with the verified project reference before any actual deployment.

## Status

| Component | Status |
|---|---|
| Payment-aware browsing, review, order detail, retry, COD selection | Implemented; locally tested |
| Online provider order create/recovery and verify | Implemented; locally tested with synthetic transport |
| Raw webhook verification and idempotent event processing | Implemented; locally tested |
| PostgreSQL atomic allocation, failed-attempt retention, expiry, late capture and COD | Implemented; locally tested on PostgreSQL 17.12 |
| `20261226164153_payment_checkout.sql` | Hosted and verified; local version reconciled by filename only |
| `razorpay-create`, `razorpay-verify`, `razorpay-webhook` | Implemented; not hosted |
| Real Razorpay acceptance | Awaiting credentials and authorized operator |
| Hosted payment endpoint tests, hosted generated types | Pending; Edge endpoints not deployed |
| Payment methods | Both disabled; no hosted configuration or data |
| Refund API/workflow | Not implemented |
| First admin, real customer Auth lifecycle, CLI link, verified Vercel redirects, positive staff storage tests | Still pending from Day 2 |

## Architecture and lifecycle

The browser authenticates using the existing Supabase Auth account or original guest session. New payment_methods, payment_checkout_quote and create_payment_checkout RPCs use validated delivery/cart information, explicit method configuration and an immutable amount digest. If the new RPCs are absent during a code-first deployment, a bounded missing-RPC fallback permits only Day 6 read-only review: both methods disabled, totals and digest cleared, no legacy order creation. Auth/network errors are not disguised as missing functions. No invented product/catalog/business configuration.

Online: pending_payment order + held stock → service-only begin_gateway (durable unique receipt and creation lease) → provider order creation/binding or exact-receipt recovery → verified provider authorization/capture/failed state. Verify and webhook fetch independent provider order and payment entities, validating receipt, ID, mode, integer paise, INR and capture state. Checkout HMAC uses server-known order ID; webhook HMAC verifies raw bytes. The provider SDK is loaded only on deliberate Pay action after validated backend amount; no fresh modal opens after the order's expiry. The backend—not the browser—decides payment success.

Order and payment are separate. Pending/failed/authorized payments may hold inventory until the expiry worker. Authorized displays processing and cannot reopen the normal payment flow. A failed attempt retains its hold and retries on the original provider order. Paid online order: captured + valid hold → confirmed and consumed exactly once in one transaction. Late verified capture: durable captured payment, review_required flag, never confirm or consume stock after expiry (even when new stock is available). The expiry job releases holds and cancellation is safe/idempotent. No automatic refund. Historical Day 6 orders continue to be readable; their legacy order creation workflow is not used for payment. Day 7 gateway rejects orders with no payment method.

COD: only explicitly configured enabled method and integer fee/limits; server checks base order amount, fee and existing shipping tax rules; customer sees separate surcharge. Submission atomically confirms order + allocates stock + pending_collection. Delivery collection is restricted to authorized AAL2 staff and a delivered shipment; no admin UI added. No COD is collected at checkout.

Payment fee is stored in the delivery charge to retain the order total constraint, with a separate immutable payment_fee_paise field. Private payment event ledger stores event ID + raw/canonical SHA-256 digest, payment/attempt references and status, not raw signed bodies. Durable event dedup, order lock then payment/stock locks, stock checks and transaction rollback protect retries, expiry races and duplicated deliveries. Unknown/unrelated merchant receipts are ignored durably. Captured payments cannot be downgraded by stale callbacks. A different captured provider payment ID for one checkout is an exception requiring operator review, not a second allocation.

## Security and configuration

No service-role key or Razorpay secret in frontend, Git or logs. Only trusted Edge functions use privileged RPCs, pinned search_path and restricted execute grants. Guest identity is validated against actual Auth and ownership; email-verified member required; staff collection checks membership/MFA. RLS enabled on private.payment_events with no anon/authenticated table privilege. Browser RPCs are invoker wrappers. No user-controlled roles, totals or currency. Provider callbacks use native cryptographic HMAC; signed delivery failures return a retryable non-success status. Request size is bounded, safe error codes only, no raw payloads/PII in application logs. CORS exact origins. Provider test/live mode is bound to order and config; live additionally requires explicit approved server flag.

Both methods are disabled by absent payment_configuration. Authorized business operator must approve checkout amounts, fees, limits, reservation duration, mode, capture policy, exact production origins and late-payment handling. Edge-only required names: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, RAZORPAY_MODE, RAZORPAY_LIVE_APPROVED (not true by default), PAYMENT_ALLOWED_ORIGINS. Supabase injects the backend-only service role. No credentials should be shared in chat or source. Webhook endpoint when deployed: https://chnfvvtfvcccleyqvhap.supabase.co/functions/v1/razorpay-webhook; expected events payment.authorized, payment.captured, payment.failed. No real credentials, test transactions, registered dummy accounts or hosted fixture records.

## Reproducible verification

- Recovered 63/63 Day 7 real local PostgreSQL assertions and subsequently expanded to 69 passing assertions. Added explicit COD flag absence, capture before expiry worker with available fresh stock (release, not consume, manual review), unknown receipt and durable ignored event.
- 77 Day 6 checkout PostgreSQL assertions passed; actual independent database lock waits.
- 61 shopping database assertions passed; access, catalog/inventory, storefront regressions passed against disposable PGlite.
- 32 Edge handler scenarios passed with real Web Crypto and intercepted Auth/REST/provider responses; not a real provider sandbox.
- Storefront URL/currency/filter validation passed; browser auth, storefront and shopping regression passed with simulated APIs (14 shopping mutations). Updated checkout browser test includes missing-method flags, missing-RPC rollout fallback, review, payment SDK decline/dismiss/verified callback via intercepted script, COD fee and unpaid confirmation, addresses, stale/lost response, guest ownership and responsive widths.
- TypeScript, ESLint, production build and standalone strict shared Edge handler TypeScript check passed.
- Before migration, hosted preflight confirmed no payment schema, configuration, data or Edge Functions; actual Day 6 hosted regression denied 15 unauthenticated/invalid-token RPC/table attempts (HTTP 401) and one private worker attempt (HTTP 406). No positive hosted or actual Razorpay acceptance was performed.

Use the instructions in supabase/README.md, ENVIRONMENT_SETUP.md and existing Day 6 test docs. All test fixtures are disposable, local-only. tests/hosted_payment.sql and tests/hosted_payment_api.py are prepared for read-only/unauthenticated negative postdeployment verification; the separate catalog/ledger audit above was hosted and verified. No live Edge endpoint or provider transaction verification was performed.

### Reconciled release re-verification

After the filename-only reconciliation, the local production build, TypeScript (customer and shared Edge handler), ESLint, storefront validation, 69 Day 7 PostgreSQL assertions, 77 checkout PostgreSQL assertions, 61 shopping database assertions, 32 mocked Edge-handler scenarios, access/catalog/storefront database regressions, and all four simulated browser suites (auth, storefront, shopping, checkout) passed again. Browser checks used the installed headless Chromium package because the environment's default Chromium executable was missing. No hosted data or payment provider was contacted by these tests. A credential-pattern scan of the candidate tracked source found no matching secrets; local environment files, dependency directories, build outputs and CLI caches are excluded from the release tree.

## Limitations and next gates

Migration is already deployed; do not reapply it. Only with a separate approved deployment task, deploy missing Edge functions (customer JWT enabled, webhook independent HMAC), verify statuses/versions and actual unauthorized boundaries, and confirm payment flags remain disabled; regenerate hosted schema types. CLI linking and a migration-list/dry-run check remain pending. Run authorized operator real payment sandbox tests independently in a suitable environment before any production activation. No real settlement, refunds or credential provisioning; no automatic reallocation after expiry. Uncertain provider POST can require operator reconciliation, because blind reposting could duplicate provider orders. Provider mode changes while old events are pending require reconciliation; an already-open provider modal can outlive the reservation but late captures cannot allocate. Production redirects/origins, Vercel deployment, admin MFA positive access and real customer lifecycle remain acceptance gates. Day 8 must not begin.

Git verification: the original prepared implementation commit `7081461112d8fb42333089208525a0088da3afd2` has Day 6 parent `4154fd28b6d9a8b901dd155d5b9b87b13c673ed1`. The full local source was verified against the prepared 99-file tree; the only pre-existing difference was the follow-up report. The reconciled release contains the same implementation and tests, the exact migration blob at its canonical filename, and updated documentation. Verify publication against the actual main ref; source publication is not Edge Function deployment. The final publication commit is the commit containing this reconciled tree, not a self-referential hash in the file.
