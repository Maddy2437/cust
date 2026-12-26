# Security boundary
RLS is enabled on all 25 tables. Each relation has explicit grants. Test with browser credentials, never a privileged client.

| Scope | Day 1 access |
|---|---|
| Visitors | Active categories, published products with active category and elapsed publication time, attached images, active variants and approved review fields. |
| Authenticated, including anonymous guests | Same catalog plus own profiles, addresses, carts, wishlists and their items. Both existing and new row ownership are checked for writes. Own orders, items, shipments, status history and returns are read-only. |
| Staff | Read business records via active private membership and an aal2 non-anonymous JWT. No separate access to shopper carts or wishlists. No direct privileged browser writes. |
| Backend | Payments, refunds, stock, reservations, movement history, coupons, redemptions and settings are staff-readable and protected from direct shopper access. Future Edge Functions must verify caller, membership, inputs and transition before using privileged credentials. |

An operator must verify a permanent account and MFA enrollment, then provision its auth UUID in private.admin_memberships through a trusted database session. Set active=false to revoke. No public registration for staff. Keep private outside exposed schemas. The private authorization helper uses a fixed search path and narrowly scoped execute privileges. Dashboard routing is pending.

Before checkout, enable anonymous Supabase Auth with abuse protection. Bind orders to the verified JWT subject. Never authorize by order number. Lost sessions require a rate-limited, single-use verified contact challenge via a future guest-order-claim function. Do not expose payment attempts, internal notes or secret keys to shoppers. Build a safe status endpoint later. Keep draft images private and add Storage policies before upload. Verify policy behavior on hosted Supabase before launch.
