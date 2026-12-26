# Shared store architecture
## Boundaries and ownership
Two independent React + TypeScript (strict) + Vite + Tailwind + React Router + Lucide applications deploy to distinct Vercel projects. Both use the same Supabase URL and publishable key for each environment. There is one PostgreSQL source of truth, no Express/Render service, no monorepo and no vendor tenancy. Catalog refresh on navigation or after mutation is sufficient at the anticipated volume; realtime is optional. The cust repository owns versioned migrations, functions, DB tests and generated type source; cust consumes the same generated schema types, pinned to a compatible revision. Breaking changes require coordinated releases; additive migrations first, then both clients, then removal of obsolete fields. Never run migrations from both deployments.

```mermaid
flowchart TB
 C[cust Vercel SPA] --> S[Supabase Auth and Data API]
 A[admin Vercel SPA] --> S
 C --> F[Supabase Edge Functions]
 A --> F
 S --> D[(PostgreSQL + RLS)]
 S --> B[Storage]
 F --> D
 F --> R[Razorpay]
 R --> F
```

## Application boundaries
Each app owns its lockfile, Vite config, React Router entry point, Tailwind theme, connection component and Supabase client. The storefront uses editorial typography and warm colors. The dashboard uses system typography and neutral surfaces. Both share accent and focus tokens. Add feature folders as workflows arrive. Only cust/supabase owns SQL and function sources. No privileged workflow is active in these shells.

## Canonical database
See [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md). Store prices as integer INR paise; amounts are recomputed server-side, never client-authoritative. Separate fulfillment, payment, refund and reservation state. Historical order lines and delivery addresses are snapshots. Archive products instead of deleting referenced records.

## Current access
See [security](SECURITY.md) for implemented policies. The following workflows are future designs. All business mutations outside the owner-managed tables remain disabled for browser roles.

## Trusted operations
Routine RLS-protected profile and catalog reads use client API; address, cart, wishlist and checkout mutations use scoped transactional RPCs. Admin reads and noncritical catalog edits can use RLS; stock, checkout and state transitions are server-authoritative. Edge Functions orchestrate external APIs, call scoped transactional DB routines and verify authorization. Proposed functions:
- Day 6 checkout_quote RPC: server price, stock, tax and shipping review (coupons not enabled).
- Day 6 create_checkout RPC: validate owner/contact/address/variant/qty and review digest; atomic DB reservation + pending order + snapshots + history. Future payment integration is separate.
- verify-payment: authenticate order owner; compare signed gateway response to stored provider order ID; fetch gateway status and confirm amount/currency/capture before finalizing.
- payment-webhook: public endpoint with gateway signature authentication on exact raw bytes before parsing; dedup by provider event ID, handle retries/out-of-order delivery; no session JWT required for this endpoint only.
- reconcile-payments / expire-reservations: scheduled trusted tasks; reconcile unknown outcomes and late capture before releasing, retry failed tasks, alert on discrepancy.
- admin-order-action, admin-stock-adjustment, admin-refund: active membership/MFA, validate transition or return disposition, audit actor.
- guest-order-claim, request-cancellation, request-return, review-submit: owner check, verified claims/eligibility, rate limit.
All money/stock actions use DB transactions; external calls are outside DB transactions and tracked with durable attempts and reconciliation, not assumed atomic. Write sanitized correlation IDs, never full addresses, access tokens or card details.

## Payment lifecycle
1. Server recalculates checkout in paise, creates immutable local order + reservations under transaction and checkout idempotency key, records attempt before calling gateway.
2. Online: trusted function creates gateway order; stores provider order ID and returns publishable key ID + amount + provider order ID. If response uncertain, reconcile before retrying; do not generate another payable attempt blindly.
3. Gateway hosted checkout collects payment. Callback is advisory; server verifies HMAC over stored gateway order ID and payment ID using secret; constant-time comparison. Verify provider record matches stored amount/currency/order and captured status.
4. Webhook validates raw signature with distinct webhook secret, records unique event and applies monotonic transitions in a DB transaction; retries are safe. A captured payment finalizes the order once, consumes reservation and applies coupon once. A failed attempt does not cancel a subsequently captured order. Payment authorized but not captured is not paid.
5. COD uses no gateway: confirm order and consume reservation atomically; COD status remains unpaid until authorized collection evidence recorded. Cancellation/returns use audited transitions and restore stock only once when eligible.
6. Timeout: release reserved stock only after safe reconciliation; captured after release triggers manual exception/refund workflow, not overselling. Refund initiation stores idempotent local attempt and reconciles gateway result, partial sums bounded by captured amount; return inventory is separate from refund.
No sensitive card data is stored.

## Deployment / operations
Two Vercel Vite builds (npm ci; npm run build; dist); configure SPA fallback to index.html, independent domains and preview deployments. Production frontends share one production Supabase project; use local Supabase or a separate non-production project for dev/test, never production PII in previews. The cust repository owns migration release, generated types and function deployment; deploy compatible backend before clients. Maintain CI lint/typecheck/test/build on both, DB policy + concurrency tests in cust. Backups/restore drill, rate-limit abuse, monitor errors and payment reconciliation. Retain audit records and define retention schedule. Test online payments with a test environment only until business owner approves production readiness.

## References and open decisions
Official docs: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [API keys](https://supabase.com/docs/guides/getting-started/api-keys), [Edge Function auth](https://supabase.com/docs/guides/functions/auth), [Razorpay checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps), [Vercel Vite](https://vercel.com/docs/frameworks/frontend/vite).
See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) and [roadmap](https://github.com/Maddy2437/admin/blob/main/docs/ROADMAP.md) for business decisions and phase gates.


## Day 4 storefront
Layout owns navigation, settings and the existing session. Home/Shop/Product pages use reusable resource, price/filter, image and card modules under src/features/storefront. Query parameters define a shop request; server joins product/category/variant and narrow inventory availability projection, sorts the matched variant price, then paginates. Product detail joins published product/category, reads ordered image metadata and active-variant availability; cards and galleries batch short-lived private signed URLs. No whole-catalog client download, no raw inventory reads, no admin or checkout authorization changes. Customer-only RPC additions live in the canonical cust migration; admin consumes the unchanged existing contracts.


## Day 5 shopping state
Customer-only ShoppingProvider follows the Supabase session UUID; pending responses are generation-scoped and private data is hidden whenever the identity changes. The first explicit add/save starts an anonymous session, never a page view. The same Supabase identity restores its state on refresh; permanent identities can access their own state from other devices. Focus, route entry and explicit refresh retrieve authoritative availability and prices. No local cart or wishlist copies compete with the database.

Shopping reads and writes use public invoker RPCs backed by narrowly scoped internal definers. All mutations take a transaction-level advisory lock on the owner UUID; merge locks both owners in deterministic order. Canonical RLS remains on the four shopping tables, with direct browser writes revoked. The customer client does not supply ownership, price, stock, or totals. Cart writes neither reserve nor decrement inventory; a later checkout transaction MUST revalidate and atomically reserve current stock.

Before guest login or registration, the current guest can prepare a short-lived transfer capability bound to the intended email. The server stores a token hash, target email hash, expiry, source identity and consumed destination; the browser holds the opaque token in localStorage for same-browser PKCE confirmation (24h maximum), never a guest refresh token. Only the authenticated, confirmed permanent email can claim it. Claiming locks both owners, validates both carts, caps matching variants at current purchasable stock, removes invalid lines, unions valid wishlist products, empties the source shopping records and marks the ticket consumed in one transaction. A retry by the same destination has no repeated effect. Same-ID identity conversion is safe. No guest orders, addresses, profiles or payments are transferred. A failed claim is visible and retryable; expiry, clearing browser storage and explicit dismissal may prevent recovery. The Day 5 checkout placeholder is superseded by the Day 6 routes below. Admin does not consume these customer-only APIs.

## Day 6 checkout and orders
Checkout, addresses and orders are customer-only views using the existing session identity and ShoppingProvider. Saved addresses require confirmed permanent Auth identities; guest delivery is inline and only snapshotted on the order. Browser inputs are not authoritative. Checkout quote performs fresh database validation and returns decimal paise strings, normalized address and order review digest. An explicit private checkout_configuration setting must be valid and enabled; otherwise final amounts are null and order creation is refused. The digest binds owner, selected address, all current lines, prices and config. A changed digest requires a new explicit review.

Create_checkout uses the same owner advisory lock as Day 5 shopping/address changes, checks the existing unique (user_id, checkout_key), and locks variant, product, category and sorted inventory rows plus the pricing config. It re-reads availability and computes the entire quote after locks, compares the digest, then creates pending order, immutable item/address/money snapshots, holds, stock movements and history, and clears the bag in one transaction. All writes roll back on error. Retries with the same key and digest return the existing receipt; a conflicting digest cannot create another order. The user-scoped pending key persists in browser storage until an authoritative result is recovered; no PII stored. Lookup also serializes with checkout on the owner lock. Guest identity access uses Supabase Auth, not an order-number bearer or email-only lookup. Day 5 shopping transfer does not transfer orders; same-ID verified conversion retains ownership, signing into a different identity does not.

Cancellation and the private expiry job first lock orders, then inventory in deterministic order; release held reservations exactly once, add negative reserved audit movement, and cancel unpaid orders with history. Job runs via Supabase pg_cron every minute (bounded 100 orders/run), not an external Edge Function. An active/uncertain/paid attempt is never released; Day 7 must reconcile those outcomes and share the order lock before payment-state transitions. Consumption is deliberately disabled today. No payments, shipment changes, coupons or external API requests occur in Day 6.

## Day 7 payment boundary
Customer checkout uses payment_methods, payment_checkout_quote and create_payment_checkout; quote digests bind method, configuration, fees, immutable amount and delivery. A verified session invokes razorpay-create; the service-only begin_gateway/attach_gateway routines obtain or recover exactly one provider order per store order. razorpay-verify and razorpay-webhook independently authenticate the callback and fetch current provider entities. apply_gateway_event commits event deduplication, status, stock consumption and history together. For COD, the initial transaction finalizes stock and records pending_collection; collection requires AAL2 staff and a delivered shipment. No direct browser payment writes. The existing expiry job releases unpaid online holds after the deadline including failed/authorized attempts, while legacy Day 6 behavior is preserved. Day 7 report describes deployment state.
