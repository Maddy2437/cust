# Authentication and access controls
Both clients use Supabase Auth with separate storage keys, PKCE, session restoration and local sign-out. The customer routes are /login, /register, /forgot, /reset and /account. Email confirmation is required. The reset form uses a valid session after the recovery link exchange and also supports a signed-in password change. The admin app exposes /login and a restricted /admin gate. Each access check calls admin_access under the caller JWT. Client state only controls rendering.

## First administrator — deferred
Reserved email marker `[ADMIN_EMAIL_PLACEHOLDER]`. Keep this marker in source. Never send it to Auth or insert it into a database. No automatic bootstrap, browser role flag or email allowlist grants access.

1. Wait for the owner to supply and approve the actual mailbox privately. Confirm the dashboard project is clothing-store-prod (chnfvvtfvcccleyqvhap). Dashboard OAuth and store Auth are separate.
2. In Authentication → Users, invite the approved permanent identity using the trusted operator account after configuring an appropriate invitation callback, or verify the existing dedicated store identity. The owner must complete email verification and set their own password. Verify the exact email and Auth UUID independently. Stop on any mismatch.
3. Have the owner sign in at the staff app /login, choose Set up authenticator, scan privately and verify the TOTP. Check that access remains denied before membership. Never record the QR code or a one-time code.
4. Only after explicit authorization, use the store SQL editor with a trusted operator. Substitute the independently verified UUID and actual address in a private execution copy only. Leave the repository unchanged. Confirm no current administrator exists. The following template refuses the literal email marker and checks the verified factor.

```sql
insert into private.admin_memberships(user_id,active)
select u.id,true from auth.users u
where u.id = '<verified-uuid>'::uuid
and lower(u.email) = lower('[ADMIN_EMAIL_PLACEHOLDER]')
and u.email not like '[%' and u.email_confirmed_at is not null
and u.is_anonymous is false
and not exists (select 1 from private.admin_memberships where active)
and exists (select 1 from auth.mfa_factors f where f.user_id=u.id
            and f.factor_type='totp' and f.status='verified')
returning user_id;
```

5. Require one returned UUID matching the approved owner. Stop on zero rows or conflict. Sign out and sign in again. Confirm admin_access returns false before MFA and true only after the challenge. Test an authorized image upload and verify draft visibility from a separate guest session. To revoke, disable the exact membership and revoke its sessions. Never weaken the private schema restrictions.

## Policy rationale
- Published policies allow active categories, visible products, their images and active variants, plus limited approved review columns. Storefront settings expose only string values for store_name, support_email and shipping_notice. Never store secrets here.
- Ownership policies bind profiles, addresses, carts and wishlists to auth.uid(), and item ownership to the parent. Profile edits cover only display name and phone. Order lines, orders, history, shipments and returns are owner-readable. Pricing, payments, refunds, coupons, reservations and stock are server-controlled.
- Staff policies allow operational reads, catalog and setting changes, shipment editing, and restricted status progression with history. Only adjust_stock permits staff stock changes. It checks membership, updates a balance atomically and writes a unique movement in the same transaction. Checkout reservation, release and refund routines remain future work. Do not enable checkout before concurrency and replay testing.
- The product-images bucket is private, 5 MiB per file, JPEG/PNG/WebP. Read through the Storage API with a publishable client. Object names must match a visible product_images.object_path for shoppers. Staff can manage objects under a single directory with a safe filename, for example UUID/UUID.webp. Use random paths and disable upsert by default. MIME filters do not verify image content. Validate and re-encode before production upload workflows.
- Guest sessions use authenticated ownership with separate UUIDs. guestSession is reserved for explicit checkout and preserves existing sessions. No lookup by order ID, automatic merge or recovery by email alone. A future claim function must verify contact possession, rate-limit and consume an expiring challenge bound to that order before transactional transfer. No guest checkout UI is active.


## Day 3 extensions
The browser never grants membership or uses service-role credentials. The staff gate rechecks on session changes, focus, and every 60 seconds; the database independently enforces staff membership and AAL2. Stock balances and movements cannot be directly modified by the browser. Only the audited adjustment RPC updates on-hand units with row locking, atomic audit writes and exact replay handling. Do not resubmit an uncertain adjustment after navigation/reload without reconciling history. Private image previews expire after 120 seconds; previously issued links may survive unpublishing until expiration. The client decodes/re-encodes accepted file types, but this is not a trusted server-side content scan. File uploads and metadata attachment are separate operations; avoid simultaneous orphan cleanup/uploads. Linked object updates and deletes are restricted by Storage policies. Real staff acceptance remains blocked by administrator provisioning; no public registration.


## Day 4 public storefront
Anonymous and authenticated roles can call three read-only invoker RPCs. `storefront_internal.visible_stock()` is the sole non-exposed definer helper, with pinned search path, explicit visibility predicates and restricted execute grants; it projects only variant ID and capped quantity (not balances or reservations). Auth UID is not required because public discovery is intentionally available without login. Hosted REST explicitly rejected the internal schema and raw inventory/orders/profiles. Existing policies still govern Storage; no bucket-public change. Browser requests short-lived signed URLs, never a service-role key. Already-issued links can last until expiry. No checkout trust in discovery quantities; future transaction must revalidate. Free plan does not support leaked-password protection; no upgrade authorized. See [Day 4 report](DAY_4_REPORT.md).


## Day 5 shopping security
- Preserve all four owner RLS policies; revoke browser INSERT/UPDATE/DELETE privileges on carts, cart_items, wishlists and wishlist_items. The four public invoker RPCs grant execution only to authenticated (including guest Auth sessions); the internal definers pin an empty search_path, use auth.uid(), and explicitly filter all owned records. The eligibility helper has no API execution grant. All new raw transfer-table access is denied. Actual public REST denied the four RPCs and shopping tables with HTTP 401; private schema selection returned 406. Actual hosted rollback-only role checks also denied identity-free authenticated calls and raw writes.
- A guest transfer is neither an identity link nor an email-only lookup. An unguessable UUID bearer capability is tied to the guest that created it and to the SHA-256 hash of the intended confirmed email. Only the matching permanent Auth identity can claim. Raw token is returned once and stored in the requesting browser for at most 24h. Do not log it, include it in URLs, use it for orders, or put it in analytics. A token and verified destination are both required; old tokens are rotated, used tokens replay safely for the same claimant, and the guest cannot claim. This trusts a same-browser login intent; shared browser use, XSS, loss of local storage, expiration and abandoned guest accounts require follow-up mitigation. Automated CAPTCHAs and guest cleanup policies should be reviewed before general launch.
- Owner-scoped locks prevent lost cart updates and merge duplication. Cart stock is a snapshot, not a reservation; two customers may add the last item independently. Reject invalid stock at every mutation, show changes on read and block placeholder checkout for invalid lines. Actual checkout MUST use a separate atomic inventory reservation transaction.
- No production customer or admin was provisioned or modified, no service-role credential is used, and no dummy catalog or uploaded image was created. Existing advisors warn about anonymous-role policies (intentional ownership on shopping, existing staff checks elsewhere), intentionally policy-free non-exposed transfer table (deny direct access), and unavailable leaked-password protection on the current plan. The claimed-by FK index finding was fixed; the empty database naturally reports the new index unused. Do not weaken policies to remove informational alerts.
