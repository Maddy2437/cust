begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
create table private.admin_memberships(user_id uuid primary key references auth.users, active boolean not null default false, granted_at timestamptz not null default now());
alter table private.admin_memberships enable row level security;
revoke all on private.admin_memberships from public,anon,authenticated;
create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and auth.jwt()->>'aal'='aal2' and auth.jwt()->>'is_anonymous'='false'
 and exists(select 1 from private.admin_memberships where user_id=auth.uid() and active)
$$;
revoke all on function private.is_admin() from public,anon;
grant execute on function private.is_admin() to authenticated;
create function private.touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) unique not null,
  display_name text not null,
  phone text,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.profiles for each row execute function private.touch();
alter table public.profiles enable row level security;
revoke all on public.profiles from public,anon,authenticated;
grant all on public.profiles to service_role;
grant select on public.profiles to authenticated;
create policy staff on public.profiles for select to authenticated using ((select private.is_admin()));
create policy own on public.profiles for select to authenticated using (user_id=(select auth.uid()));
grant insert, update, delete on public.profiles to authenticated;
create policy manage on public.profiles for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) not null,
  recipient text not null,
  phone text not null,
  line1 text not null,
  line2 text,
  city text not null,
  region text not null,
  postal_code text not null,
  country char(2) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.addresses for each row execute function private.touch();
alter table public.addresses enable row level security;
revoke all on public.addresses from public,anon,authenticated;
grant all on public.addresses to service_role;
create index on public.addresses (user_id);
grant select on public.addresses to authenticated;
create policy staff on public.addresses for select to authenticated using ((select private.is_admin()));
create policy own on public.addresses for select to authenticated using (user_id=(select auth.uid()));
grant insert, update, delete on public.addresses to authenticated;
create policy manage on public.addresses for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  active boolean default false not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.categories for each row execute function private.touch();
alter table public.categories enable row level security;
revoke all on public.categories from public,anon,authenticated;
grant all on public.categories to service_role;
grant select on public.categories to anon,authenticated;
create policy published on public.categories for select to anon,authenticated using (active);
grant select on public.categories to authenticated;
create policy staff on public.categories for select to authenticated using ((select private.is_admin()));
create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories not null,
  slug text unique not null,
  name text not null,
  description text not null,
  featured boolean default false not null,
  status text check(status in ('draft','published','archived')) not null,
  published_at timestamptz,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check(status<>'published' or published_at is not null)
);
create trigger stamp before update on public.products for each row execute function private.touch();
alter table public.products enable row level security;
revoke all on public.products from public,anon,authenticated;
grant all on public.products to service_role;
create index on public.products (category_id);
grant select on public.products to anon,authenticated;
create policy published on public.products for select to anon,authenticated using (status='published' and published_at<=now() and exists(select 1 from public.categories c where c.id=category_id and c.active));
grant select on public.products to authenticated;
create policy staff on public.products for select to authenticated using ((select private.is_admin()));
create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products not null,
  object_path text unique not null,
  alt_text text not null,
  position integer check(position>=0) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(product_id,position)
);
create trigger stamp before update on public.product_images for each row execute function private.touch();
alter table public.product_images enable row level security;
revoke all on public.product_images from public,anon,authenticated;
grant all on public.product_images to service_role;
create index on public.product_images (product_id);
grant select on public.product_images to anon,authenticated;
create policy published on public.product_images for select to anon,authenticated using (exists(select 1 from public.products p where p.id=product_id));
grant select on public.product_images to authenticated;
create policy staff on public.product_images for select to authenticated using ((select private.is_admin()));
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products not null,
  sku text unique not null,
  size text not null,
  color text not null,
  price_paise bigint check(price_paise>0) not null,
  sale_price_paise bigint,
  active boolean default false not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check(sale_price_paise between 1 and price_paise)
);
create trigger stamp before update on public.product_variants for each row execute function private.touch();
alter table public.product_variants enable row level security;
revoke all on public.product_variants from public,anon,authenticated;
grant all on public.product_variants to service_role;
create index on public.product_variants (product_id);
grant select on public.product_variants to anon,authenticated;
create policy published on public.product_variants for select to anon,authenticated using (active and exists(select 1 from public.products p where p.id=product_id));
grant select on public.product_variants to authenticated;
create policy staff on public.product_variants for select to authenticated using ((select private.is_admin()));
create unique index variant_options on public.product_variants(product_id,lower(trim(size)),lower(trim(color)));
create table public.inventory (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid references public.product_variants unique not null,
  on_hand integer default 0 not null,
  reserved integer default 0 not null,
  low_stock_threshold integer default 0 not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check(reserved between 0 and on_hand and low_stock_threshold>=0)
);
create trigger stamp before update on public.inventory for each row execute function private.touch();
alter table public.inventory enable row level security;
revoke all on public.inventory from public,anon,authenticated;
grant all on public.inventory to service_role;
grant select on public.inventory to authenticated;
create policy staff on public.inventory for select to authenticated using ((select private.is_admin()));
create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) unique not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.carts for each row execute function private.touch();
alter table public.carts enable row level security;
revoke all on public.carts from public,anon,authenticated;
grant all on public.carts to service_role;
grant select on public.carts to authenticated;
create policy own on public.carts for select to authenticated using (user_id=(select auth.uid()));
grant insert, update, delete on public.carts to authenticated;
create policy manage on public.carts for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid references public.carts on delete cascade not null,
  variant_id uuid references public.product_variants not null,
  quantity integer check(quantity>0) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(cart_id,variant_id)
);
create trigger stamp before update on public.cart_items for each row execute function private.touch();
alter table public.cart_items enable row level security;
revoke all on public.cart_items from public,anon,authenticated;
grant all on public.cart_items to service_role;
create index on public.cart_items (cart_id);
create index on public.cart_items (variant_id);
grant select on public.cart_items to authenticated;
create policy own on public.cart_items for select to authenticated using (exists(select 1 from public.carts x where x.id=cart_id and x.user_id=(select auth.uid())));
grant insert, update, delete on public.cart_items to authenticated;
create policy manage on public.cart_items for all to authenticated using (exists(select 1 from public.carts x where x.id=cart_id and x.user_id=(select auth.uid()))) with check (exists(select 1 from public.carts x where x.id=cart_id and x.user_id=(select auth.uid())));
create table public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) unique not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.wishlists for each row execute function private.touch();
alter table public.wishlists enable row level security;
revoke all on public.wishlists from public,anon,authenticated;
grant all on public.wishlists to service_role;
grant select on public.wishlists to authenticated;
create policy own on public.wishlists for select to authenticated using (user_id=(select auth.uid()));
grant insert, update, delete on public.wishlists to authenticated;
create policy manage on public.wishlists for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  wishlist_id uuid references public.wishlists on delete cascade not null,
  product_id uuid references public.products not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(wishlist_id,product_id)
);
create trigger stamp before update on public.wishlist_items for each row execute function private.touch();
alter table public.wishlist_items enable row level security;
revoke all on public.wishlist_items from public,anon,authenticated;
grant all on public.wishlist_items to service_role;
create index on public.wishlist_items (wishlist_id);
create index on public.wishlist_items (product_id);
grant select on public.wishlist_items to authenticated;
create policy own on public.wishlist_items for select to authenticated using (exists(select 1 from public.wishlists x where x.id=wishlist_id and x.user_id=(select auth.uid())));
grant insert, update, delete on public.wishlist_items to authenticated;
create policy manage on public.wishlist_items for all to authenticated using (exists(select 1 from public.wishlists x where x.id=wishlist_id and x.user_id=(select auth.uid()))) with check (exists(select 1 from public.wishlists x where x.id=wishlist_id and x.user_id=(select auth.uid())));
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) not null,
  order_number text unique not null,
  checkout_key uuid not null,
  contact jsonb not null,
  shipping_address jsonb not null,
  currency text check(currency='INR') not null,
  subtotal_paise bigint check(subtotal_paise>=0) not null,
  discount_paise bigint check(discount_paise>=0) not null,
  shipping_paise bigint check(shipping_paise>=0) not null,
  tax_paise bigint check(tax_paise>=0) not null,
  total_paise bigint check(total_paise>=0) not null,
  status text check(status in ('pending_payment','confirmed','processing','shipped','delivered','cancelled')) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(user_id,checkout_key), check(discount_paise<=subtotal_paise and total_paise=subtotal_paise-discount_paise+shipping_paise+tax_paise)
);
create trigger stamp before update on public.orders for each row execute function private.touch();
alter table public.orders enable row level security;
revoke all on public.orders from public,anon,authenticated;
grant all on public.orders to service_role;
create index on public.orders (user_id);
grant select on public.orders to authenticated;
create policy staff on public.orders for select to authenticated using ((select private.is_admin()));
create policy own on public.orders for select to authenticated using (user_id=(select auth.uid()));
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders not null,
  variant_id uuid references public.product_variants not null,
  sku text not null,
  name text not null,
  size text not null,
  color text not null,
  quantity integer check(quantity>0) not null,
  unit_price_paise bigint check(unit_price_paise>=0) not null,
  discount_paise bigint not null,
  tax_paise bigint not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(order_id,variant_id),unique(order_id,id),check(discount_paise between 0 and quantity*unit_price_paise and tax_paise>=0)
);
create trigger stamp before update on public.order_items for each row execute function private.touch();
alter table public.order_items enable row level security;
revoke all on public.order_items from public,anon,authenticated;
grant all on public.order_items to service_role;
create index on public.order_items (order_id);
create index on public.order_items (variant_id);
grant select on public.order_items to authenticated;
create policy staff on public.order_items for select to authenticated using ((select private.is_admin()));
create policy own on public.order_items for select to authenticated using (exists(select 1 from public.orders x where x.id=order_id and x.user_id=(select auth.uid())));
create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders not null,
  from_status text,
  to_status text not null,
  customer_note text,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.order_status_history for each row execute function private.touch();
alter table public.order_status_history enable row level security;
revoke all on public.order_status_history from public,anon,authenticated;
grant all on public.order_status_history to service_role;
create index on public.order_status_history (order_id);
grant select on public.order_status_history to authenticated;
create policy staff on public.order_status_history for select to authenticated using ((select private.is_admin()));
create policy own on public.order_status_history for select to authenticated using (exists(select 1 from public.orders x where x.id=order_id and x.user_id=(select auth.uid())));
create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders unique not null,
  courier text,
  awb text,
  dispatch_at timestamptz,
  estimated_delivery_date date,
  delivered_at timestamptz,
  customer_note text,
  status text check(status in ('pending','dispatched','delivered','returned')) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check(delivered_at>=dispatch_at)
);
create trigger stamp before update on public.shipments for each row execute function private.touch();
alter table public.shipments enable row level security;
revoke all on public.shipments from public,anon,authenticated;
grant all on public.shipments to service_role;
grant select on public.shipments to authenticated;
create policy staff on public.shipments for select to authenticated using ((select private.is_admin()));
create policy own on public.shipments for select to authenticated using (exists(select 1 from public.orders x where x.id=order_id and x.user_id=(select auth.uid())));
create table public.inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders not null,
  variant_id uuid references public.product_variants not null,
  quantity integer check(quantity>0) not null,
  expires_at timestamptz not null,
  status text check(status in ('held','consumed','released')) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(order_id,variant_id),foreign key(order_id,variant_id) references public.order_items(order_id,variant_id)
);
create trigger stamp before update on public.inventory_reservations for each row execute function private.touch();
alter table public.inventory_reservations enable row level security;
revoke all on public.inventory_reservations from public,anon,authenticated;
grant all on public.inventory_reservations to service_role;
create index on public.inventory_reservations (order_id);
create index on public.inventory_reservations (variant_id);
grant select on public.inventory_reservations to authenticated;
create policy staff on public.inventory_reservations for select to authenticated using ((select private.is_admin()));
create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid references public.product_variants not null,
  order_id uuid references public.orders,
  actor_id uuid references auth.users,
  delta_on_hand integer not null,
  delta_reserved integer not null,
  reason text not null,
  operation_key uuid unique not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check(delta_on_hand<>0 or delta_reserved<>0)
);
create trigger stamp before update on public.inventory_movements for each row execute function private.touch();
alter table public.inventory_movements enable row level security;
revoke all on public.inventory_movements from public,anon,authenticated;
grant all on public.inventory_movements to service_role;
create index on public.inventory_movements (variant_id);
create index on public.inventory_movements (order_id);
create index on public.inventory_movements (actor_id);
grant select on public.inventory_movements to authenticated;
create policy staff on public.inventory_movements for select to authenticated using ((select private.is_admin()));
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders not null,
  attempt_no integer check(attempt_no>0) not null,
  method text check(method in ('online','cod')) not null,
  amount_paise bigint check(amount_paise>0) not null,
  currency text check(currency='INR') not null,
  provider_order_id text unique,
  provider_payment_id text unique,
  status text check(status in ('pending','authorized','captured','failed','pending_collection','collected','cancelled')) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(order_id,attempt_no), check((method='cod' and status in ('pending_collection','collected','cancelled') and provider_order_id is null and provider_payment_id is null) or (method='online' and status in ('pending','authorized','captured','failed','cancelled')))
);
create trigger stamp before update on public.payments for each row execute function private.touch();
alter table public.payments enable row level security;
revoke all on public.payments from public,anon,authenticated;
grant all on public.payments to service_role;
create index on public.payments (order_id);
grant select on public.payments to authenticated;
create policy staff on public.payments for select to authenticated using ((select private.is_admin()));
create unique index single_collection on public.payments(order_id) where status in ('captured','collected');
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references public.payments not null,
  amount_paise bigint check(amount_paise>0) not null,
  reason text not null,
  operation_key uuid unique not null,
  provider_refund_id text unique,
  status text check(status in ('requested','submitted','succeeded','failed')) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.refunds for each row execute function private.touch();
alter table public.refunds enable row level security;
revoke all on public.refunds from public,anon,authenticated;
grant all on public.refunds to service_role;
create index on public.refunds (payment_id);
grant select on public.refunds to authenticated;
create policy staff on public.refunds for select to authenticated using ((select private.is_admin()));
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text unique check(code=upper(trim(code))) not null,
  fixed_paise bigint check(fixed_paise>0),
  basis_points integer check(basis_points between 1 and 10000),
  min_paise bigint check(min_paise>=0) not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  max_uses integer check(max_uses>0),
  per_user integer check(per_user>0),
  enabled boolean default false not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check(num_nonnulls(fixed_paise,basis_points)=1 and starts_at<ends_at)
);
create trigger stamp before update on public.coupons for each row execute function private.touch();
alter table public.coupons enable row level security;
revoke all on public.coupons from public,anon,authenticated;
grant all on public.coupons to service_role;
grant select on public.coupons to authenticated;
create policy staff on public.coupons for select to authenticated using ((select private.is_admin()));
create table public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid references public.coupons not null,
  order_id uuid references public.orders unique not null,
  discount_paise bigint check(discount_paise>=0) not null,
  status text check(status in ('held','applied','released')) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.coupon_redemptions for each row execute function private.touch();
alter table public.coupon_redemptions enable row level security;
revoke all on public.coupon_redemptions from public,anon,authenticated;
grant all on public.coupon_redemptions to service_role;
create index on public.coupon_redemptions (coupon_id);
grant select on public.coupon_redemptions to authenticated;
create policy staff on public.coupon_redemptions for select to authenticated using ((select private.is_admin()));
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products not null,
  order_item_id uuid unique references public.order_items not null,
  rating integer check(rating between 1 and 5) not null,
  body text not null,
  status text check(status in ('pending','approved','rejected')) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.reviews for each row execute function private.touch();
alter table public.reviews enable row level security;
revoke all on public.reviews from public,anon,authenticated;
grant all on public.reviews to service_role;
create index on public.reviews (product_id);
grant select on public.reviews to anon,authenticated;
create policy published on public.reviews for select to anon,authenticated using (status='approved' and exists(select 1 from public.products p where p.id=product_id));
grant select on public.reviews to authenticated;
create policy staff on public.reviews for select to authenticated using ((select private.is_admin()));
revoke select on public.reviews from anon,authenticated; grant select(id,product_id,rating,body,status,created_at) on public.reviews to anon,authenticated;
create table public.store_settings (
  id uuid primary key default gen_random_uuid(),
  setting_key text unique not null,
  value jsonb not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create trigger stamp before update on public.store_settings for each row execute function private.touch();
alter table public.store_settings enable row level security;
revoke all on public.store_settings from public,anon,authenticated;
grant all on public.store_settings to service_role;
grant select on public.store_settings to authenticated;
create policy staff on public.store_settings for select to authenticated using ((select private.is_admin()));
create table public.return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders not null,
  order_item_id uuid not null,
  quantity integer check(quantity>0) not null,
  reason text not null,
  resolution text check(resolution in ('refund','exchange')) not null,
  status text check(status in ('requested','approved','rejected','received','resolved')) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  foreign key(order_id,order_item_id) references public.order_items(order_id,id)
);
create trigger stamp before update on public.return_requests for each row execute function private.touch();
alter table public.return_requests enable row level security;
revoke all on public.return_requests from public,anon,authenticated;
grant all on public.return_requests to service_role;
create index on public.return_requests (order_id);
grant select on public.return_requests to authenticated;
create policy staff on public.return_requests for select to authenticated using ((select private.is_admin()));
create policy own on public.return_requests for select to authenticated using (exists(select 1 from public.orders x where x.id=order_id and x.user_id=(select auth.uid())));
create index on public.orders(user_id,created_at desc);
create index on public.orders(status,created_at desc);
create index on public.products(category_id,status,published_at);
create index on public.inventory_reservations(status,expires_at);
create index on public.inventory_movements(variant_id,created_at desc);
create index on public.reviews(product_id,status);
commit;
