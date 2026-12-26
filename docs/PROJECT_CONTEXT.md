# Project context
Single clothing merchant: sarees, kurtis, co-ord sets, ethnic, women's, kids' and related apparel. One owner, initially fewer than 20 orders/day. Two independent frontends (cust and admin) and one shared Supabase backend; Vercel hosting; Razorpay and cash on delivery; manual courier dispatch. Registered and guest checkout. No marketplace, automated courier integration, Express server or Render instance. Premium original brand aesthetic; no imitation of a proprietary storefront interface.

## Decisions pending owner approval
- Brand name/logo/colors, product imagery rights and initial catalog/SKU sizing conventions.
- Delivery coverage/PIN rules, shipping fees/free threshold, COD availability and handling, manual courier process.
- Taxes, invoice requirements and rounding, discount/coupon stacking (proposed: one coupon/order).
- Cancellation window, return/exchange eligibility, return shipping, restock inspection and refund timelines.
- Authentication email/SMS channel, guest verification and notification service, admin accounts and MFA.
- Reservation duration, capture behavior and reconciliation schedule, audit/PII retention, backup budget.
- Production domains, hosting and Supabase project ownership, payment-provider merchant readiness, expected budget.
- Review moderation and analytics definitions; define net revenue vs gross collected.
Defaults are proposals, not live store policies. Business owner supplies approved policy copy and legal/tax treatment before release.

## Day 6 release gate
The order-creation infrastructure is deployed, but no checkout pricing configuration or business data was inserted. The owner must approve real India delivery coverage, shipping fees, tax treatment/rounding (including shipping), reservation duration and cancellation policy. The Day 6 calculator supports a uniform explicitly configured rate, not general mixed-rate GST or invoicing. Do not enable production checkout until those decisions, a real catalog, the active expiry job, payment milestone and authorized end-to-end acceptance are complete. First administrator remains [ADMIN_EMAIL_PLACEHOLDER]. No real customer test identities have been approved.

## Day 7 — payment foundation
The payment-aware storefront is implemented in cust, the sole backend owner. Online and COD are disabled by default and must remain disabled until business authorization and approved credentials/configuration. Reserved online orders may retry before expiry; captures after expiry are recorded for manual reconciliation, not confirmation. No payment activation, hosted fixtures or real collection is part of Day 7. See [Day 7 report](DAY_7_REPORT.md).
