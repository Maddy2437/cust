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
