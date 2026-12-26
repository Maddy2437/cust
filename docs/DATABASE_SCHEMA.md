# Store schema
The [initial SQL migration](../supabase/migrations/20261226052756_store_foundation.sql) defines each column, type, check, index and policy. It creates 24 public tables plus private.admin_memberships. Every public table has a UUID primary key and timestamp trigger. Foreign keys restrict deletion by default. Cart and wishlist items cascade on parent deletion. Monetary values use INR paise. Enforce safe integer bounds when converting bigint values to JavaScript.

| Domain | Relationships and invariants |
|---|---|
| Identity | auth.users owns a unique profile, multiple addresses and orders. Anonymous Auth sessions also have unique user IDs. Staff membership is separate. |
| Catalog | Categories contain products. Images have a unique position per product. Variants have unique SKUs and normalized size/color pairs per product. Inventory holds one balance per variant. |
| Shopping | One cart and wishlist per identity. No repeated variant in a cart or repeated product in a wishlist. |
| Fulfillment | Orders snapshot contact, address and totals. Lines preserve SKU, name, size, color, price and adjustments. Status history is separate from the single shipment and line-level return requests. |
| Inventory | A reservation references a purchased variant. Available equals on_hand minus reserved. Movement operation keys prevent duplicate adjustments. |
| Payments | One order can have many attempts but at most one captured or collected payment. Refunds reference a payment and unique operation key. |
| Other | Coupons use fixed paise or basis points. One redemption per order. Reviews reference a unique purchased line. Settings have unique keys. |

## Contract distribution
cust/src/types/contract.ts is the reviewed row model. Copy it unchanged into admin after every schema change and compare SHA-256 checksums. No runtime cross-imports. Regenerate src/types/database.ts from the hosted public schema in cust after migrations and synchronize both files. Customer maps to profiles and Delivery to shipments. JSON snapshots need runtime validation.

## Future transaction requirements
The migration supplies structural constraints. Business routines, event recording, verified guest recovery and audit logging are pending. The following rules require server implementation before enabling checkout.

## State and consistency rules
Fulfillment: pending_payment -> confirmed -> processing -> shipped -> delivered; pending_payment/confirmed/processing -> cancelled subject to business policy. Return request separate: requested -> approved/rejected -> received -> resolved. Payment attempts: pending -> authorized -> captured/failed; failed may reconcile to captured only with verified evidence. COD: pending_collection -> collected or cancelled. Refunds: requested -> submitted -> succeeded/failed, and aggregate refunded state derived from successful refunds. Never let payment events regress fulfillment or mark a failed attempt as an order-wide cancellation. Permit only one captured successful payment per order; multiple captures raise a reconciliation exception.

Lock inventory rows in deterministic variant order, verify available = on_hand - reserved, reserve all lines atomically or reject all. Lock coupon row to enforce caps; reserve coupon redemption alongside inventory. Finalize capture/COD once by locking order/payment, consuming held reservations (decrement reserved and on_hand), insert movements with unique operation keys. Release only still-held reservation once; cancelled unshipped consumed inventory can restore via one audited movement. Returned stock is restored only after receipt/inspection and never merely on refund; validate cumulative returned quantities. Lock payment for refund limits; aggregate pending/successful amounts cannot exceed captured amount. Enforce arithmetic total = subtotal - discount + shipping + tax, discount <= subtotal, and cross-row state/quantity rules in future trusted transactional routines. Do not store client-calculated totals as authority. Order history and movement records are append-only.

## Day 2
The canonical cust/supabase/migrations directory tracks hosted versions 20261226052756 (unchanged foundation SQL, renamed to match hosted history), 20261226053007 (access controls and private image bucket) and 20261226053144 (restrict platform event trigger). The Supabase integration generated src/types/database.ts from the hosted schema. Both apps use the same Tables aliases in src/types/contract.ts. Regenerate each application contract when its consumed public schema changes; customer-only additive APIs need not change the admin application. Snapshot JSON and text state fields need runtime validation.


## Day 3 catalog operations
The canonical migration is `cust/supabase/migrations/20261226060136_catalog_operations.sql` (already deployed). No additional tables: inventory initializes for each variant; staff update only the low-stock threshold directly. The stock RPC serializes on the inventory row, rejects changes below reserved stock and commits one audit movement per operation UUID. Publication requires a valid active category, active variant, and an existing linked image. Category/product deletion is limited by references and product status. Variant retirement preserves history. SKU uniqueness is case-insensitive. `store_overview()` is a staff-only invoker RPC; money aggregates are decimal paise strings. Generated TypeScript contracts are shared.


## Day 4 discovery API
`20261226061943_storefront_discovery.sql` was deployed to clothing-store-prod. No new business tables or changed raw inventory policies. Three invoker public RPCs (`storefront_catalog`, `storefront_variants`, `storefront_options`) expose the published catalogue only. A dedicated non-exposed helper projects variant ID and quantity limit 0–10 from authoritative balances. Its output explicitly checks active variant/category and published product. Raw inventory fields are not available to public clients. Combined filters match a single in-stock variant; lowest matching effective price determines ordering and card price. Details include sold-out variants; discontinued variants are omitted. No inventory reservation or cart insertion.


## Day 5 shopping API (deployed)
- `20261226103414_shopping_state.sql` preserves existing carts/cart_items/wishlists/wishlist_items unique keys and ownership policies. Adds nullable server-written `cart_items.added_price_paise` (positive bigint; previous rows remain valid). Current effective variant price is always authoritative. Adds private `storefront_internal.guest_transfers` with source PK, token hash unique, target email hash, expiry and consumed destination; RLS enabled and no client table grants/policies. The private table is not a duplicate shopping table.
- `20261226103811_shopping_transfer_claim_index.sql` adds the claimed-by FK index after advisor review.
- `shopping_state()` returns runtime-validated JSON `{cart,wishlist}`. Prices are decimal paise strings (or null), quantity limits are 0–10; unavailable owned lines retain their identifier for removal, not unpublished metadata. No cross-owner IDs are accepted.
- `shopping_change(p_action,p_product?,p_variant?,p_quantity?)` handles add, set, remove, clear, wish_add, wish_remove, wish_move. Add/set/move require the correct published product, active variant and 1–10 quantity no greater than currently available. Duplicate variants are merged by PK/unique key; invalid input aborts the transaction. Wish_move is atomic. Removing/clearing unavailable items is permitted. Server-calculated snapshot stores the initial effective price; an existing line retains its snapshot. Merge preserves the lowest known snapshot across matching source/destination lines to indicate a price change, not a price promise.
- `prepare_guest_transfer(p_email)` requires a real anonymous Auth identity; issues a random UUID token only if shopping state exists, expires after 24h, rotates old unclaimed ticket. `claim_guest_transfer(p_token)` requires a verified permanent Auth email, matching capability and anonymous source (or the same converted identity). Revalidates and atomically merges both carts and wishlist; returns dropped/adjusted counts and an idempotent replay flag. No owner, totals or price argument is exposed.
- Cart state never affects inventory or reservation tables; race safety at checkout remains a separate future requirement. Database prices/subtotal are exact integer paise via string/BigInt.
