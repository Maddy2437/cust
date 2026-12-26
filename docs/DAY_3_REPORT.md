# Day 3 — Catalog administration and stock operations
Date: 26 December 2026. Scope: Day 3 only. The canonical backend stays in cust; admin consumes the same Supabase project and generated contract. No dummy customers, temporary administrators, or memberships were created. DSA SHEET was not accessed or modified.

## Hosted evidence
Verified target: clothing-store-prod, chnfvvtfvcccleyqvhap, eu-west-1. The Supabase integration applied `20261226060136_catalog_operations.sql` successfully; the deployed version is used as the filename. The previous three migrations remain unchanged. No CLI link was attempted or claimed.

| Inspection | Observed |
|---|---:|
| Migration history | 4 |
| Application tables with RLS | 25/25 |
| Application policies | 60 |
| Validated application constraints | 139 |
| Valid application indexes | 84 |
| Enabled noninternal application triggers | 30 |
| Storage policies | 4 |
| Admin memberships | 0 |
| Products / categories / inventory / orders / images | 0 each |
| Existing Auth users | 2 (pre-existing, no Day 3 account creation) |

The private product-images bucket remains nonpublic, 5 MiB per object, JPEG/PNG/WebP allowed. Hosted rollback test `supabase/tests/hosted_catalog.sql` returned PASS for anon, guest, unprovisioned AAL2 and unauthorized direct stock writes. It uses claims in a transaction, not actual login or an account. The security advisor returned one informational finding for intentionally policy-free private.admin_memberships, 25 warnings about policies on the authenticated role (anonymous sessions share that role; explicit ownership or membership/AAL2 predicates remain), and leaked-password protection disabled. Review the latter before production; no authentication settings changed. Performance advisor reported 29 unused-index findings on an empty/new store and 17 multiple-permissive-policy findings; keep supporting indexes and separate public/owner/staff policies until workload evidence supports tuning.

## Implementation
- Staff-only overview RPC aggregates non-archived products, published products, active categories and variants, available units, low-stock variants, total/open orders, gross collected and successful refunds (money returned as decimal paise strings; no invented sales data).
- Category and product management with draft creation, editable metadata, status, archive/restore, publication validation, and restrictive deletion. A referenced record cannot be hard deleted. Product deletion is for empty unpublished records only, including database FK restrictions. Variant retirement preserves inventory and order references.
- New variant creates a zero-stock row in the same transaction. SKU unique case-insensitively; exact INR-to-paise validation; sale price cannot exceed regular; size and colour required.
- Adjustment RPC locks the inventory row, bounds the new balance between reserved stock and int32 maximum, writes the audit movement in the same transaction, and replays an identical operation UUID without reapplying. Rejects conflicting UUID reuse. Only low-stock threshold is directly editable under staff policy; no direct balance or movement writes. Stock reservations remain a future checkout task.
- Publication requires active category, active variant and linked existing image. Database stamps publication time. Unpublish before disabling a category or active variant or removing an image. Image links and product associations cannot be reassigned; linked Storage objects cannot be replaced/deleted by staff until detached.
- Admin authenticated UI: session-specific backend staff/AAL2 verification, periodic/focus recheck, responsive overview and catalog, form constraints, loading/errors/empty states and destructive confirmations. Private Storage uploads normalize supported decoded images to WebP, use random product-specific paths, no upsert; previews use 120-second signed URLs. Attachment and object operations are separate requests, with best-effort cleanup and a manually confirmed orphan workflow (only files over 10 minutes old; do not run during an in-flight upload). An already-issued signed URL can remain usable until expiry.

## Verification
- Both apps: npm run typecheck (included in build), npm run lint, npm run build. Shared generated database.ts files match byte-for-byte. Admin workspace lazy-loads as a separate chunk; the base bundle still reports Vite’s non-blocking 500 kB chunk warning.
- Local PGlite tests `access.mjs` and `catalog.mjs` execute all migrations from scratch in a disposable database with synthetic roles. Positive staff operations, FK and field rejection, SKU uniqueness, sale price, image attachment/publication and deletion restrictions, exact stock replay, reserved stock bounds, audit history, metrics, anonymous/customer/AAL1/revoked membership denial. These do not provision live users.
- Browser Auth regression and catalog workflow tests use intercepted mock Supabase responses, never real accounts. Node validation tests cover pricing, slugs, required fields, invalid stock change and exact paise formatting.
- Hosted schema and negative authorization separately verified; real positive staff API/Storage acceptance and multi-connection stress testing remain unverified. Storage metadata and binary uploads are not a distributed transaction; recovery requires reconciliation after network errors. Pending retry key stays in the active stock editor; after reload/navigation reconcile audit history before resubmitting an uncertain outcome. No claim of production readiness.

## Pending dependencies retained from Day 2
1. First administrator provisioning using only owner-approved `[ADMIN_EMAIL_PLACEHOLDER]` process; no placeholder or dummy identity inserted.
2. Real customer registration, email confirmation, login and password recovery lifecycle tests — no temporary or dummy account.
3. Supabase CLI link to the verified reference after secure CLI authentication.
4. Production Vercel redirects after verifying actual deployment URLs.
5. Authorized administrator private Storage upload/preview/removal and real end-to-end staff CRUD, publication/visibility and stock acceptance after MFA provisioned.

Do not proceed to Day 4 without an explicit request.
