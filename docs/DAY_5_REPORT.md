# Day 5 — Shopping bag, wishlist and customer shopping state
Date: 26 December 2026. Scope: customer app and canonical shared backend only.

## Release prerequisites
Day 4 was approved and verified on remote main: e4b736146d11b35dd73756f44cf1e9eb1d9a1246, tree f00acf9b11a0f60914090ab529c968001a7c9ef5. All 63 files matched the local baseline. Admin main was 543e83fdd709b3f7dd8e3e6a3cf940d20abcc69f and was not modified. Only the project clothing-store-prod (chnfvvtfvcccleyqvhap, eu-west-1, ACTIVE_HEALTHY) was accessed; DSA SHEET was not accessed. The remote Day 5 commit and tree verification are reported separately after the push.

## Customer experience
- Product detail: selected size, colour, actual variant, current price and capped quantity; Add to bag and saved wishlist heart now call backend operations.
- Shopping bag (/bag): thumbnails, item description/options/price, quantity stepper, remove and confirmed clear, aggregate count in header, item subtotals, exact INR subtotal, availability and price-change notices, invalid-line removal/fix, retry, empty/loading state, continue shopping. The subtotal excludes unavailable/over-limit lines, and the checkout CTA is disabled while invalid lines exist.
- Wishlist (/wishlist): saved state on product cards and details, persistent guest/permanent saves, removal, price and stock status, image, clear unavailable item handling, loading/empty/error states. Move to bag opens the product's variant selector and atomically adds and removes the saved product only on successful validation.
- Checkout (/checkout) is a labeled placeholder stating that no order, payment or stock reservation has been created. No checkout, shipping quote, payment, coupon, COD, order, refunds or returns workflows implemented.
- Responsive design follows the Day 4 editorial style. Desktop (1440px) and mobile (390px) screenshot artifacts use simulated fixtures and existing editorial image, not actual catalog inventory. Responsive bag checked at 320/390/768/1024/1440px.

## Shared backend
Two append-only migrations were created using Supabase CLI and applied via the verified project integration:
1. 20261226103414_shopping_state.sql: added server-written nullable added_price_paise snapshot (bigint) on cart_items, no data backfill, revoked raw authenticated shopping writes, kept all eight existing owner policies; private transfer table and restricted helper/RPC functions.
2. 20261226103811_shopping_transfer_claim_index.sql: index on guest_transfers.claimed_by after performance-advisor review.

Actual Supabase migration history lists seven canonical migrations; post-deployment inspection verified RLS and permissions on the four shopping tables and private transfer table, public functions security-invoker, internal definers outside exposed schema, unauthenticated execute denied, authenticated execute granted only to intended helpers/RPCs. The private eligibility helper and transfer table have no authenticated API access. The generated public TypeScript schema was refreshed from the hosted database in cust. Admin's consumed contracts are unaffected by additive shopping-only fields/APIs; no duplicate migration or admin push.

Both migrations are transactional, preserve records, and can fail atomically. If application deployment must be rolled back, turn off shopping entry points and revert frontend; do not restore direct browser writes or drop snapshot/ticket data casually. Write a reviewed forward correction if needed. Production was empty of products, carts, wishlists and reservations before deployment and remains so. Final query confirmed 0 carts/items, wishlists/items, products, reservations, transfer tickets and admin memberships; Auth reported 2 existing identities. This work created no hosted Auth identity or membership, no business data, no Storage objects.

## Session and merge threat model
A shopper who browses has no new Auth identity. First explicit add/save uses existing anonymous Auth or starts it; refresh restores the identity via the SDK. Owner UUID is determined by auth.uid() in every backend operation, not client input. Permanent shopping state persists in Supabase, and UI rejects stale identity responses. Direct writes are denied while existing owner reads remain protected by RLS.
Before a guest submits sign in/register, the backend issues a random token (only when guest shopping state exists) tied to that guest, a hashed intended email, and a 24-hour expiry. Browser retains the opaque capability for same-browser confirmation. Claim requires permanent verified Auth email, valid unused matching capability and valid anonymous source (same-ID conversion also supported). Advisory owner locks serialize all shopping writes and deterministic two-owner merge; matching quantities are summed and capped, distinct variants preserved, unavailable lines removed, valid wishes unioned, source shopping emptied, and consumption recorded in one transaction. Same claimant replay returns alreadyMerged; wrong identity, anonymous or expired claim rejected. No email-only recovery, order transfer, or admin role change. A failed merge is displayed, can be retried, and can be explicitly dismissed.
Stock is never reserved by cart, so multiple shoppers can have an item that later sells out. Quantity is checked against min(10, max(on_hand-reserved,0)) on every mutation and merge. On later fetch, changed quantities and current price are reflected; subtotal uses decimal paise strings + JS BigInt. Subsequent checkout must revalidate, lock actual inventory and reserve atomically.

## Verified evidence
| Test | Mode | Result |
|---|---|---|
| shopping.mjs all seven migrations | Disposable PGlite, synthetic local auth only | PASS 61 assertions: duplicate/different variants, exact current and added prices, invalid/mismatched variants, quantity/stock, draft, cross-guest/member isolation, raw write/price/ownership denial, wish add/remove/move, wrong/expired capability, merge clamp/prune/replay, same-identity conversion, no inventory change/reservation |
| shopping.py | Chromium, mocked Supabase Auth/REST/Storage | PASS 14 mutations + cart/wishlist and refresh, stock/price warning, independent guest contexts, login merge, registration-intent then simulated login merge, clear/remove, retry, checkout placeholder, five viewport widths; email delivery/confirmation not simulated as live |
| storefront.mjs | Local PGlite regression | PASS discovery, variant filters/stock, draft/inactive/sold-out exclusion, Storage/permissions |
| access.mjs | Local PGlite regression | PASS visitor/guest/member/MFA/revoked-admin |
| catalog.mjs | Local PGlite regression | PASS CRUD/publication/validation/stock/audit/authorization |
| storefront_validation.mjs | Local | PASS exact price and filter validation |
| storefront.py | Chromium mock regression | PASS discovery, filters, sorting, paging, URL restore, gallery, error/empty/sold-out/missing image recovery and responsive layout |
| auth.py | Chromium mock regression | PASS existing customer route protection, registration form, recovery form, login, refresh, logout |
| npm run typecheck / lint / build | Local final source | PASS / PASS / PASS |
| hosted_shopping.sql | Actual hosted SQL, rolled back, no JWT identity | PASS anonymous and identity-free auth operations denied; direct item/transfer privileges denied |
| hosted_shopping_api.py | Actual hosted public REST | PASS shopping RPCs and four tables HTTP 401; private schema HTTP 406 |
| Supabase migration history / catalog / indexes | Actual hosted SQL | PASS seven recorded migrations, claim FK index exists; no shopping or inventories modified |

Security advisors: policy-free RLS is intentional for unexposed guest_transfers and private admin_memberships; ownership/staff policies intentionally use authenticated roles for guests and permanent users; leaked-password protection is still unavailable on the current plan. The new unindexed FK finding was resolved; unused new index is expected on an empty project. See https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy and https://supabase.com/docs/guides/database/database-advisors?queryGroups=lint&lint=0012_auth_allow_anonymous_sign_ins.

## Remaining limitations and blockers
- Live authenticated cart/wishlist/merge and private image acceptance require actual authorized accounts and actual populated catalog. No dummy accounts or temporary staff were used. Local PGlite and mock browser tests are NOT live authenticated production tests.
- Pending Day 2: first administrator provisioning ([ADMIN_EMAIL_PLACEHOLDER]), real registration/email confirmation/password recovery/MFA, Supabase CLI linking, production Vercel redirect domains, authorized administrator Storage tests.
- Guest transfer is same-browser intent (24-hour capability); clearing local storage, expiry, explicit dismissal or switching browser before confirmation prevents transfer. Review anonymous abuse protection/CAPTCHA, expired ticket/abandoned guest retention policy, and cross-tab/concurrent load tests before launch. No guest account cleanup was run.
- Cart cap is intentionally 10 units per variant (Day 4 contract); not raw stock. A time-of-read stock change is handled later, not a guaranteed allocation. Positive real concurrent and checkout reservation tests await checkout scope.
- Actual branding/catalog/product images, shipping/returns copy and verified production frontend deployment still need owner confirmation. Sample screenshots are simulated fixtures.
- Day 6 is not started.
