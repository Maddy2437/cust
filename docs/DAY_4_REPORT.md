# Day 4 — Customer storefront and product discovery
Date: 26 December 2026. Scope: Day 4 only. The canonical backend is cust; the admin repository was not modified. No account, membership, catalogue fixture, discount, product image, order or other business data was created in the hosted project. DSA SHEET was not accessed.

## Implemented pages
| Route | Feature |
|---|---|
| / | Responsive homepage with configurable announcement/promotion, editorial hero, active categories, featured in-stock products, timestamp-sorted arrivals |
| /shop | Server-filtered discovery, search, category/price/size/colour filters, newest and both price sorts, 12-item pagination and URL query state |
| /categories | Dynamic active collections |
| /products/:slug | Ordered image gallery, variant-specific pricing and stock, disabled unavailable combinations, bounded quantity UI, description, shipping/returns placeholder or configured copy, related products |
| /bag, /wishlist | Entry-point pages only; no backend/cart/wishlist writes |
| /information/:topic | About, contact, shipping, returns, privacy and terms (explicit placeholders until approved) |
| /login, /register, /forgot, /reset, /account | Existing auth flow integrated into shared layout; guest browsing remains public |
| unmatched routes | Not-found experience |

Components: Header, Footer, Layout, Home, CategoryGrid, ProductShelf, ProductGrid, SecureImage, Price, Crumbs, Shop, FilterForm (native mobile dialog), ProductPage, Gallery, Selector, Information, EntryPage, StoreBoundary. Reusable resource and image URL helpers handle loading/errors/empty states and signed-image retry. No new npm dependencies. React and Supabase chunks are split for caching.

## Visual and configuration decisions
Warm ivory, charcoal, muted burgundy; serif headings, whitespace and simple responsive product photography frames. No invented brand: `Storefront` is a replaceable name placeholder. The local WebP editorial textile illustration is generated original atmospheric art, not a photograph of a sellable product, and is never inserted into the product catalogue. A smaller mobile asset is used. Every product card/gallery image must come from the actual product_images metadata and private Storage. No fake reviews or discounts. The announcement is rendered only if configured; the default promotion area is a neutral browsing invitation. Branding, support email and shipping notice can use existing allowlisted store_settings; optional public deployment variables configure announcements, returns and promotions. Legal/policy and social/contact information must be supplied before launch.

## Actual hosted deployment
Target verified: clothing-store-prod, `chnfvvtfvcccleyqvhap`, eu-west-1. After explicit approval, the connected Supabase integration applied `20261226061943_storefront_discovery.sql`. Migration history confirmed 5 entries. Prior migrations unchanged. Generated customer database types were refreshed from the hosted schema. The new RPCs are additive customer-only endpoints; admin's existing shared table and RPC contracts remain compatible without modifying that repository.

- `storefront_catalog` uses the lowest effective price of the same available variant satisfying all filters. Stable sort by price/date/ID, 1–25 rows/request, offset bounded to 100,000. UI uses 12 plus one next-page probe. Featured and newest shelves use four records.
- `storefront_variants` returns only active variants of published products in active categories, including sold-out variants with quantity 0. Inventory is staff-only. Narrow non-exposed `storefront_internal.visible_stock()` helper projects variant ID and `least(10, on_hand-reserved)`; no raw balances, reservation counts, staff/account or order rows. Public functions are invoker, read-only, fixed search paths and explicit grants.
- `storefront_options` returns actual size/colour options for available variants in a category. Existing category/settings/product metadata queries use RLS.
- No raw inventory grants or Storage policy/bucket changes. Private Storage SELECT policy permits only visible linked images for public users. Staff-only write policies retained. 120-second signed URLs requested in batches, memory-cached for at most 100 seconds. Already issued URLs may remain valid until expiry; failures display a retryable placeholder. Original admin upload normalization bounds the image dimensions; no paid image transformation service assumed.
- Quantity selector reflects the chosen variant, caps at 10, and is not a reservation. It cannot add to a cart yet. Product price labels do not assert an MRP or false savings; actual regular and sale price are shown only if distinct.

Observed hosted state: 25/25 application tables with RLS, four Storage policies, private product-images bucket, zero products, categories, catalogue cards and memberships; two pre-existing Auth users. No producer data seeded. Security advisor: one intentional private membership no-policy info, 25 existing anonymous-role-policy warnings (separate predicates still verified), leaked-password protection warning. Project plan confirmed Free; leaked-password protection requires Pro or above, no upgrade or Auth setting changes authorized. No matching connected Vercel projects for the two repository URLs; production redirects remain pending.

## Verification (distinguish environments)
| Test | Result | Environment |
|---|---|---|
| npm run lint; TypeScript via npm run build; Vite build | PASS | Local, no chunk-size warning after split |
| access.mjs, catalog.mjs, storefront.mjs | PASS | PGlite disposable PostgreSQL-compatible schema, all five migrations; synthetic data only |
| storefront_validation.mjs | PASS | Exact INR conversion, filter URL round-trip, price bounds |
| storefront.py | PASS | Playwright intercepted simulated populated API: home, combined filters, both price sorts, paging, query persistence, gallery, stock and price, quantity, sold-out, missing image recovery, invalid URLs, cart/wishlist placeholders, error retry, mobile drawer |
| auth.py | PASS | Simulated auth regression, no real account |
| admin_image_recovery.py | PASS | Simulated Day 3 admin media workflow: compensate after confirmed absent metadata; preserve object on uncertain lookup |
| hosted_storefront.sql | PASS | Actual hosted rollback-only roles; public RPCs, private reads/writes, bounded inputs and nonstaff AAL2 |
| hosted_api.py | PASS | Actual anonymous HTTP 200 for categories, products, three RPCs, all empty; raw inventory/order/profile HTTP 401, internal schema HTTP 406, nonexistent private signing HTTP 400 |
| hosted_browser.py | PASS | Actual hosted read response bytes via authorized HTTP relay (Chromium direct internet unavailable); desktop 1440, laptop 1024, tablet 768, mobile 390; homepage, shop, no results, invalid slug, mobile drawer, zero console errors, no overflow. Screenshots captured from actual empty catalogue. No simulated business data. |

Run from cust (Node 24, Python Playwright + installed Chromium). `CHROMIUM` optionally points to a browser executable. Use `HOSTED_HTTP_RELAY=1` only if the managed browser needs the authorized host HTTP transport; it forwards genuine public GET/read-only RPC responses. `SCREENSHOTS_DIR` optionally captures desktop/mobile. The hosted smoke tests are for the verified empty baseline and must be updated for a real populated catalogue. Browser tests must not use real credentials; mocked staff/customer fixtures stay isolated.

## Remaining issues and production gates
- First administrator provisioning is still blocked; `[ADMIN_EMAIL_PLACEHOLDER]` is a documentation marker, never inserted. Real admin catalog publication and authorized private image upload/preview/removal/customer viewing require approved identity and actual products. No positive hosted image-sign test was possible on an empty bucket; SQL fixture and mock browser tests verify the logic, actual API confirms negative access.
- Real customer registration, email confirmation, login, password recovery lifecycle testing remains pending with owner's approved permanent test identity; no dummy account.
- Supabase CLI linking remains pending secure CLI authentication; hosted integration migration verified instead. Vercel redirect configuration remains blocked on actual domains. No release or live production-host deployment performed.
- Leaked-password warning remains on Free plan. No paid plan upgrade performed.
- Multi-connection inventory concurrency stress testing remains unverified; previous atomic row-locking, reserved bounds and replay local tests passed. No production stock stress or dummy identities; perform against staging/local multi-connection Postgres before checkout.
- Image operations are not a distributed transaction; simulated two recovery branches pass, but live authorized storage reconciliation is unverified.
- Public catalogue optimized for small launch: bounded offsets; categories capped at 100 and detail galleries at 60 images. Large collection performance, search indexing and multi-user workload require future measurements. Availability displayed is a point-in-time discovery value; checkout must revalidate stock and price.
- Brand assets, actual products and approved legal, contact, delivery, returns and social copy remain necessary. Do not claim production readiness. No cart, checkout, payment, order, courier, refund, coupon or order history implementation. STOP after Day 4.
