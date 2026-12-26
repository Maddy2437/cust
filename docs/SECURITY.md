# Authentication and access controls
Both clients use Supabase Auth with separate storage keys, PKCE, session restoration and local sign-out. The customer routes are /login, /register, /forgot, /reset and /account. Email confirmation is required. The reset form uses a valid session after the recovery link exchange and also supports a signed-in password change. The admin app exposes /login and a restricted /admin gate. Each access check calls admin_access under the caller JWT. Client state only controls rendering.

## First administrator
1. Have a trusted project operator create a dedicated permanent Auth identity using the store dashboard. Verify the email, account owner and UUID out of band. Never use customer profile flags.
2. Enable TOTP in hosted Auth. Sign in to the admin app, select Set up authenticator and verify the code. Enrollment alone confers no staff access.
3. A trusted operator checks the UUID, confirmed email and verified TOTP factor in Auth. From a trusted SQL session only, substitute that verified UUID below. No administrator was provisioned automatically.

```sql
insert into private.admin_memberships(user_id,active)
select u.id,true from auth.users u
where u.id = '<verified-uuid>'::uuid and u.email_confirmed_at is not null
and u.is_anonymous is false and exists (
 select 1 from auth.mfa_factors f where f.user_id=u.id
 and f.factor_type='totp' and f.status='verified'
);
```

4. Check exactly one row was created. Sign in again with MFA. Revoke by setting active=false for that UUID in the same trusted environment and revoke sessions. The membership table intentionally has no browser policies. A private helper checks current membership, non-anonymous status and aal2. Keep private outside exposed schemas.

## Policy rationale
- Published policies allow active categories, visible products, their images and active variants, plus limited approved review columns. Storefront settings expose only string values for store_name, support_email and shipping_notice. Never store secrets here.
- Ownership policies bind profiles, addresses, carts and wishlists to auth.uid(), and item ownership to the parent. Profile edits cover only display name and phone. Order lines, orders, history, shipments and returns are owner-readable. Pricing, payments, refunds, coupons, reservations and stock are server-controlled.
- Staff policies allow operational reads, catalog and setting changes, shipment editing, and restricted status progression with history. Only adjust_stock permits staff stock changes. It checks membership, updates a balance atomically and writes a unique movement in the same transaction. Checkout reservation, release and refund routines remain future work. Do not enable checkout before concurrency and replay testing.
- The product-images bucket is private, 5 MiB per file, JPEG/PNG/WebP. Read through the Storage API with a publishable client. Object names must match a visible product_images.object_path for shoppers. Staff can manage objects under a single directory with a safe filename, for example UUID/UUID.webp. Use random paths and disable upsert by default. MIME filters do not verify image content. Validate and re-encode before production upload workflows.
- Guest sessions use authenticated ownership with separate UUIDs. guestSession is reserved for explicit checkout and preserves existing sessions. No lookup by order ID, automatic merge or recovery by email alone. A future claim function must verify contact possession, rate-limit and consume an expiring challenge bound to that order before transactional transfer. No guest checkout UI is active.
