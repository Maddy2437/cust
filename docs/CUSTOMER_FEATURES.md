# Customer application scope and acceptance
- Homepage: brand hero, categories, new arrivals, featured collections/best sellers, promotions, policy footer.
- Catalog: category browse, search, price/size/availability filters, price/popularity/newest sorting, responsive product cards and pagination.
- Product details: gallery, description, prices/discount, size/color/SKU availability, quantity, cart/wishlist, related products.
- Cart: add/remove/update, subtotal, coupon and shipping quote, final server amount; clear errors for unavailable variants.
- Accounts: registration/sign-in, guest checkout, addresses/profile, wishlist, order history/detail. No guest order lookup by public ID alone.
- Checkout: verified contact, address/phone, server-validated summary and shipping/coupon, online and COD, clear pending/failure states and retry handling.
- Orders: confirmation after authoritative state, tracking courier/AWB/dispatch/ETA, cancellation and returns/exchanges per approved policy.
- About, contact, FAQ, shipping, returns/refunds, privacy and terms; actual business-approved content only.
Acceptance: catalog updates made in admin appear in cust, guest and registered purchase flows work, no price tampering or oversell, own order only, no success when payment unverified, tracking update visible, usable on mobile/keyboard, real loading/errors/empty states.


## Day 4 delivery
Public browsing, category discovery, featured/new arrivals, server-filtered shop (search, category, price, size, colour, newest/price sorting), URL filters and 12-item pagination. Product details include ordered private Storage previews, actual variant pricing and capped available quantity, related products and entry-point only bag/wishlist. Unavailable combinations are disabled. Existing customer auth routes and future explicit guestSession helper are preserved. Responsive mobile navigation and native modal filter drawer. Real empty catalogue states, local simulated populated workflows, hosted negative access tests. No cart or checkout functionality. See [Day 4 report](DAY_4_REPORT.md) for route and acceptance details.


## Day 5 delivery
Bag and wishlist are now active. Product details add the selected actual variant; quantity changes and duplicate adds validate live cap, separate size/colour rows stay distinct, removable unavailable lines and changed price/stock warnings appear, subtotal is calculated with exact BigInt paise. Bag has thumbnail/details, per-line totals, clear confirmation, count, loading/error/retry and empty states. Wishlist hearts show saved state on cards and details, save/remove is persistent, and Move to bag selects the variant on the details page before an atomic backend move. Both guest and permanent identities persist through Supabase, and guest shopping records merge securely on confirmed login/registration. The Day 5 checkout placeholder was replaced in Day 6. All real positive hosted workflows await authorized identities and real products. See [Day 5 report](DAY_5_REPORT.md).

## Day 6 delivery
- /addresses: confirmed-member saved delivery address list, add/edit/delete, default selection, bounded India mobile/PIN/required fields. First address is default; deleting default promotes remaining address. Guest address saved only as delivery/contact snapshot with an order.
- /checkout: selected saved or inline guest address, current variant name/size/colour/SKU/quantity/unit amount and item subtotal, explicit backend review, shipping/tax/total only if configured, price change warning, no payment. Return to bag/change address and retry stale data. No order is shown as paid or confirmed.
- /orders and /orders/:number: identity-scoped paginated list, snapshot detail, totals, status/payment state and history, reservation expiry and customer-confirmed cancellation of unpaid orders. No courier tracking. Guest users keep original Auth browser session; order reference alone is never access.
- If a request outcome is unknown, check the persisted identity-specific idempotency key before submitting again. Checkout requires working localStorage for this recovery; no delivery details are persisted there. After refresh, the user can review again or the previous order is recovered if it committed.

## Day 7 — payment selection and order status
Customer checkout displays online payment and cash on delivery availability, validates the chosen method server-side, and shows any COD fee separately. A reviewed online order goes to its owned detail page for secure payment and retry while eligible. The browser only displays the refreshed backend order state after signature verification; declined/dismissed attempts do not create a successful order. COD confirmation allocates stock but is not paid. Expired or cancelled orders cannot reopen normal online payment, and late capture shows a manual-review message. Both methods remain unavailable by default.
