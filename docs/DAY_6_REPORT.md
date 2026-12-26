# Day 6 — Address management, secure checkout and order creation
**Date:** 26 Dec 2026 (IST). **Scope:** cust only; shared backend remains clothing-store-prod (chnfvvtfvcccleyqvhap, eu-west-1). Day 5 baseline verified on main: 307a5bfc5b893b97dc1844fc1c1927baecfb4963. The Day 6 release commit is the Git commit containing this report; its exact SHA is available in the release response and Git history (a commit cannot embed its own hash without changing it). Admin baseline 543e83fdd709b3f7dd8e3e6a3cf940d20abcc69f remains unchanged.

## Implemented
- Saved delivery addresses (member confirmed-email only), validated recipient/phone/lines/optional landmark/city/state/PIN/India; CRUD plus transactional default changes. One default max, first becomes default and a deleted default is replaced if others exist.
- Guest inline delivery form; only persisted as owned order/contact snapshot, no guest saved address.
- Review, shipping/tax availability, variant identity/size/colour/SKU, quantity, unit price, subtotal and total; exact integer paise server-side and BigInt formatting. Changed cart or digest rejected; explicit new review required. No guessed shipping, tax, duration or discounts.
- Atomic order creation, no payment attempts. Database derives UID/price, lock ordering and stock bounds; immutable snapshots, random 128-bit order reference, order history, held reservation, inventory movement and cart clear in one transaction. Unique owner+key and atomic lock ensure one result; recovery lookup after uncertain submission. 
- My orders and order detail, authorized guest same-session access, payment/status split, customer cancellation of unpaid orders, scheduled expiry and idempotent stock release. Responsive pages, accessible form controls, empty/error/loading/recovery states.

## Migrations and verification
| Hosted migration ID | Scope |
|---|---|
| 20261226110707_checkout_orders | Address/default, order/item snapshots and guards, 8 public invoker RPCs, private checkout/expiry/auth/validation routines |
| 20261226110823_checkout_expiry_schedule | pg_cron extension and one minute worker job |
Both migration applications returned success; verified nine migration history records and canonical local filenames match remote. Hosted SQL confirmed 24 RLS-enabled public tables, new FK/index, 3 triggers, 8 invoker RPCs. Project preflight and postflight counts: 0 orders, addresses, reservations, payments and checkout_configuration. No business or auth fixtures created. Generated public TypeScript contracts directly from hosted schema. Cron job ID 1 clothing-checkout-expire active, schedule * * * * *, first run succeeded at 2026-12-26 11:09:00 UTC (16:39 IST). Its successful execution on the empty database does not verify a real hosted order expiry.

## Security / lifecycle
See ARCHITECTURE.md, DATABASE_SCHEMA.md and SECURITY.md. Browser grants on addresses tightened; owner RLS on relevant tables stays in force; staff MFA unchanged. Explicit Auth UID/claim/account check; private definer search_path pinned and no public worker. No service-role key. Guest order listing/details only via original Auth identity; guessed number or key is not a credential. No separate guest order token. Day 5 cart/wishlist merge never transfers orders. Guest session loss can lose access. Store only opaque owner-scoped idempotency key in localStorage for retry; no address there. Direct customer writes to inventory, order money and payment state forbidden. Checkout rejects invalid/missing config, never claims free shipping. Hold releases only pending/unpaid (or definitive failed/cancelled) with no uncertain/paid attempt; worker uses row locks + skip locked and bounded batch. A future payment flow must reconcile late/unknown outcomes and take the same order lock; consumption intentionally forbidden until then.

## Verification evidence
| Test | Actual result |
|---|---|
| cust typecheck, ESLint, Vite production build | PASS (generated hosted contracts included) |
| admin typecheck, ESLint, Vite production build | PASS, existing chunk-size warning only; no admin changes |
| PostgreSQL 17.12 checkout_pg.mjs | PASS 77 assertions; actual independent connections, two observed blocked lock waits; concurrent duplicate one order/hold; last-unit race one succeeds, one rejects; no negative stock or oversell; late forced rollback, address CRUD/default/cross-owner, invalid PIN/phone/address, stale publication/stock/price/digest, exact paise, immutable snapshots, guest isolation/claim mismatch, cancelled/expired/failed release and retries, uncertain payment protected |
| Local DB Day 2–5 regression access/catalog/storefront/shopping suites | PASS all four; shopping 61 assertions |
| Local storefront validation | PASS |
| Playwright checkout | PASS simulated REST/Auth: member/guest address, unavailable configuration, stale review, lost response+refresh recovery, pending status, own history, cancellation, cross-guest denial, responsive 320/390/768/1024/1440px |
| Playwright auth/storefront/shopping | PASS all three simulated suites; shopping 14 mutations, auth login/error/session/registration intent/reset intent (not actual email lifecycle) |
| Actual hosted SQL negative role test | PASS anon, authenticated without JWT, raw-write and private expiry denial; no inserts |
| Actual hosted REST negative test | PASS 8 checkout/address/order RPC HTTP 401; 6 sensitive tables HTTP 401; invalid bearer HTTP 401; private worker HTTP 406 |
| Hosted cron | PASS applied, active, successful execution observed |
| Hosted security/performance advisory check | No ERROR findings; existing/intentional warnings documented in SECURITY.md, including cron schema inaccessible to browser roles; no index dropped or policy weakened |

## Pending / limitations
- No real hosted positive checkout, reservation, order history, address, admin MFA or storage test; no approved actual identity and no real products, production checkout_configuration absent. Invalid token rejected live; expired genuine Auth session and full email confirmation/recovery require authorized identity. No dummy accounts. 
- Owner-approved shipping, tax, delivery coverage, reservation duration, cancellation and store policies. Uniform rate only; mixed GST, invoices, coupons, notifications and contact verification are not implemented. Payment integration and consumption deliberately deferred; unconfigured checkout fails closed. Do not accept live orders until approval and later payment/acceptance gates.
- First administrator [ADMIN_EMAIL_PLACEHOLDER], real customer authentication lifecycle, Supabase CLI remote linking, validated production Vercel redirects and authorized administrator storage tests remain pending as accepted previously. No cron deployment claim beyond the verified job/empty execution. Monitor scheduler failure and unknown-payment reconciliation. 
- No DSA SHEET modifications; Day 7 not started.
