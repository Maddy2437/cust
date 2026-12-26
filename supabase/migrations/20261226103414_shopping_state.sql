begin;
-- Existing shopping tables remain canonical. Keep every ownership policy.
-- Writes are restricted to validated transactional RPCs; prices are snapshots
-- of database prices, never an input parameter.
alter table public.cart_items add column added_price_paise bigint check(added_price_paise>0);
revoke insert, update, delete on public.carts,public.cart_items,public.wishlists,public.wishlist_items from public,anon,authenticated;

-- A capability is issued only to the currently authenticated guest, bound to
-- the intended confirmed email and usable once, by that permanent identity.
-- No credentials, raw tokens or email addresses are stored in this table.
create table storefront_internal.guest_transfers (
  source_id uuid primary key references auth.users(id) on delete cascade,
  token_hash bytea not null unique,
  email_hash bytea not null,
  expires_at timestamptz not null,
  claimed_by uuid references auth.users(id) on delete cascade,
  claimed_at timestamptz,
  check ((claimed_by is null) = (claimed_at is null))
);
alter table storefront_internal.guest_transfers enable row level security;
revoke all on storefront_internal.guest_transfers from public,anon,authenticated;

-- Not exposed and not executable by API roles. Stock is capped as on Day 4;
-- a cart NEVER changes or reserves inventory. Subsequent reads see stock changes.
create function storefront_internal.eligible_variants()
returns table(variant_id uuid,product_id uuid,price_paise bigint,quantity_limit integer)
language sql stable set search_path='' as $$
 select v.id,p.id,coalesce(v.sale_price_paise,v.price_paise),
 least(10,greatest(coalesce(i.on_hand-i.reserved,0),0))::integer
 from public.product_variants v join public.products p on p.id=v.product_id
 join public.categories c on c.id=p.category_id
 left join public.inventory i on i.variant_id=v.id
 where v.active and p.status='published' and p.published_at<=now() and c.active
$$;
revoke all on function storefront_internal.eligible_variants() from public,anon,authenticated;

create function storefront_internal.shopping_state()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null then raise exception 'SHOP_AUTH_REQUIRED' using errcode='42501'; end if;
 select jsonb_build_object(
 'cart',coalesce((
 select jsonb_agg(jsonb_build_object(
 'variantId',ci.variant_id,'productId',v.product_id,'quantity',ci.quantity,
 'name',p.name,'slug',p.slug,'size',case when ev.variant_id is not null then v.size end,
 'color',case when ev.variant_id is not null then v.color end,
 'imagePath',im.object_path,'pricePaise',ev.price_paise::text,
 'addedPricePaise',ci.added_price_paise::text,'limit',coalesce(ev.quantity_limit,0)
 ) order by ci.created_at,ci.id)
 from public.carts ca join public.cart_items ci on ci.cart_id=ca.id
 join public.product_variants v on v.id=ci.variant_id
 left join storefront_internal.eligible_variants() ev on ev.variant_id=v.id
 left join public.products p on p.id=v.product_id and ev.variant_id is not null
 left join lateral (select object_path from public.product_images where product_id=p.id order by position,id limit 1) im on true
 where ca.user_id=u),'[]'::jsonb),
 'wishlist',coalesce((
 select jsonb_agg(jsonb_build_object(
 'productId',wi.product_id,'name',p.name,'slug',p.slug,'imagePath',im.object_path,
 'pricePaise',availability.price::text,'available',coalesce(availability.available,false)
 ) order by wi.created_at,wi.id)
 from public.wishlists w join public.wishlist_items wi on wi.wishlist_id=w.id
 left join public.products p on p.id=wi.product_id and p.status='published'
   and p.published_at<=now() and exists(select 1 from public.categories c where c.id=p.category_id and c.active)
 left join lateral (select object_path from public.product_images where product_id=p.id order by position,id limit 1) im on true
 left join lateral (select coalesce(min(price_paise) filter(where quantity_limit>0),min(price_paise)) price,
 bool_or(quantity_limit>0) available from storefront_internal.eligible_variants() where product_id=p.id) availability on true
 where w.user_id=u),'[]'::jsonb)) into result;
 return result;
end $$;

create function storefront_internal.shopping_change(p_action text,p_product uuid,p_variant uuid,p_quantity integer)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ca uuid; w uuid; old_qty integer; desired bigint; cap integer; price bigint;
begin
 if u is null then raise exception 'SHOP_AUTH_REQUIRED' using errcode='42501'; end if;
 if p_action is null or p_action not in ('add','set','remove','clear','wish_add','wish_remove','wish_move') then
   raise exception 'SHOP_INVALID_ACTION' using errcode='22023';
 end if;
 -- All writes for one owner (including merge) serialize on the same lock.
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if p_action in ('wish_add','wish_remove','wish_move') then
   if p_product is null then raise exception 'SHOP_INVALID_PRODUCT' using errcode='22023'; end if;
   if p_action='wish_add' then
     if not exists(select 1 from public.products p join public.categories c on c.id=p.category_id
       where p.id=p_product and p.status='published' and p.published_at<=now() and c.active) then
       raise exception 'SHOP_UNAVAILABLE' using errcode='22023';
     end if;
     insert into public.wishlists(user_id) values(u) on conflict(user_id) do nothing;
   end if;
   select id into w from public.wishlists where user_id=u;
   if p_action='wish_add' then
     insert into public.wishlist_items(wishlist_id,product_id) values(w,p_product) on conflict(wishlist_id,product_id) do nothing;
     return;
   elsif p_action='wish_remove' then
     delete from public.wishlist_items where wishlist_id=w and product_id=p_product; return;
   elsif not exists(select 1 from public.wishlist_items where wishlist_id=w and product_id=p_product) then
     raise exception 'SHOP_NOT_SAVED' using errcode='22023';
   end if;
 end if;
 if p_action in ('add','wish_move') then
   insert into public.carts(user_id) values(u) on conflict(user_id) do nothing;
 end if;
 select id into ca from public.carts where user_id=u;
 if p_action='clear' then delete from public.cart_items where cart_id=ca; return; end if;
 if p_variant is null then raise exception 'SHOP_INVALID_VARIANT' using errcode='22023'; end if;
 if p_action='remove' then delete from public.cart_items where cart_id=ca and variant_id=p_variant; return; end if;
 if p_quantity is null or p_quantity not between 1 and 10 then raise exception 'SHOP_INVALID_QUANTITY' using errcode='22023'; end if;
 select ev.quantity_limit,ev.price_paise into cap,price from storefront_internal.eligible_variants() ev
 where ev.variant_id=p_variant and ev.product_id=p_product;
 if cap is null or cap=0 then raise exception 'SHOP_UNAVAILABLE' using errcode='22023'; end if;
 select quantity into old_qty from public.cart_items where cart_id=ca and variant_id=p_variant;
 if p_action='set' and old_qty is null then raise exception 'SHOP_NOT_IN_CART' using errcode='22023'; end if;
 desired:=case when p_action='set' then p_quantity else coalesce(old_qty,0)::bigint+p_quantity end;
 if desired>cap then raise exception 'SHOP_STOCK_CHANGED' using errcode='22023'; end if;
 insert into public.cart_items(cart_id,variant_id,quantity,added_price_paise)
 values(ca,p_variant,desired::integer,price)
 on conflict(cart_id,variant_id) do update set quantity=excluded.quantity,
   added_price_paise=coalesce(public.cart_items.added_price_paise,excluded.added_price_paise);
 if p_action='wish_move' then
   delete from public.wishlist_items where wishlist_id=w and product_id=p_product;
 end if;
end $$;

create function storefront_internal.prepare_guest_transfer(p_email text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); t uuid:=gen_random_uuid(); normalized text:=lower(trim(p_email));
begin
 if u is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'true'
 or not exists(select 1 from auth.users where id=u and is_anonymous) then
   raise exception 'SHOP_GUEST_REQUIRED' using errcode='42501';
 end if;
 if normalized is null or length(normalized)>320 or strpos(normalized,'@')<2 then
   raise exception 'SHOP_INVALID_EMAIL' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if not exists(select 1 from public.cart_items ci join public.carts c on c.id=ci.cart_id where c.user_id=u)
 and not exists(select 1 from public.wishlist_items wi join public.wishlists w on w.id=wi.wishlist_id where w.user_id=u) then return null; end if;
 insert into storefront_internal.guest_transfers(source_id,token_hash,email_hash,expires_at)
 values(u,sha256(convert_to(t::text,'UTF8')),sha256(convert_to(normalized,'UTF8')),now()+interval '24 hours')
 on conflict(source_id) do update set token_hash=excluded.token_hash,email_hash=excluded.email_hash,
 expires_at=excluded.expires_at,claimed_by=null,claimed_at=null;
 return t;
end $$;

create function storefront_internal.claim_guest_transfer(p_token uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ticket storefront_internal.guest_transfers%rowtype; email text;
 ca uuid; source_cart uuid; w uuid; source_wish uuid; dropped integer:=0; adjusted integer:=0;
begin
 if u is null or auth.jwt()->>'is_anonymous' is distinct from 'false' then
   raise exception 'SHOP_MEMBER_REQUIRED' using errcode='42501';
 end if;
 select lower(trim(a.email)) into email from auth.users a where a.id=u and not a.is_anonymous and a.email_confirmed_at is not null;
 if email is null then raise exception 'SHOP_MEMBER_REQUIRED' using errcode='42501'; end if;
 select * into ticket from storefront_internal.guest_transfers where token_hash=sha256(convert_to(p_token::text,'UTF8'));
 if not found then raise exception 'SHOP_TRANSFER_INVALID' using errcode='22023'; end if;
 -- Acquire owner locks in deterministic order, then re-read ticket FOR UPDATE.
 perform pg_advisory_xact_lock(hashtextextended(least(u,ticket.source_id)::text,0));
 if u<>ticket.source_id then perform pg_advisory_xact_lock(hashtextextended(greatest(u,ticket.source_id)::text,0)); end if;
 select * into ticket from storefront_internal.guest_transfers where token_hash=sha256(convert_to(p_token::text,'UTF8')) for update;
 if not found or ticket.email_hash<>sha256(convert_to(email,'UTF8')) then raise exception 'SHOP_TRANSFER_INVALID' using errcode='22023'; end if;
 if ticket.claimed_by=u then return jsonb_build_object('alreadyMerged',true,'dropped',0,'adjusted',0); end if;
 if ticket.claimed_by is not null or ticket.expires_at<=now() then raise exception 'SHOP_TRANSFER_INVALID' using errcode='22023'; end if;
 if ticket.source_id<>u and not exists(select 1 from auth.users where id=ticket.source_id and is_anonymous) then
   raise exception 'SHOP_TRANSFER_INVALID' using errcode='22023';
 end if;
 insert into public.carts(user_id) values(u) on conflict(user_id) do nothing;
 insert into public.wishlists(user_id) values(u) on conflict(user_id) do nothing;
 select id into ca from public.carts where user_id=u;
 select id into w from public.wishlists where user_id=u;
 select id into source_cart from public.carts where user_id=ticket.source_id;
 select id into source_wish from public.wishlists where user_id=ticket.source_id;
 -- Revalidate destination as well as source, merging quantities once.
 with summed as (
   select ci.variant_id,sum(ci.quantity::bigint) qty,min(ci.added_price_paise) snapshot
   from public.cart_items ci where ci.cart_id in (ca,source_cart) group by ci.variant_id
 ), eligible as (
   select s.*,ev.price_paise,coalesce(ev.quantity_limit,0) cap from summed s
   left join storefront_internal.eligible_variants() ev on ev.variant_id=s.variant_id
 ), upserted as (
   insert into public.cart_items(cart_id,variant_id,quantity,added_price_paise)
   select ca,e.variant_id,least(e.qty,e.cap)::integer,coalesce(e.snapshot,e.price_paise) from eligible e where e.cap>0
   on conflict(cart_id,variant_id) do update set quantity=excluded.quantity,added_price_paise=excluded.added_price_paise
   returning variant_id
 ), removed as (
   delete from public.cart_items ci where ci.cart_id=ca and ci.variant_id in (select variant_id from eligible where cap=0)
   returning variant_id
 )
 select count(*) filter(where cap=0),count(*) filter(where cap>0 and qty>cap) into dropped,adjusted from eligible;
 if source_wish is distinct from w then
   insert into public.wishlist_items(wishlist_id,product_id)
   select w,wi.product_id from public.wishlist_items wi join public.products p on p.id=wi.product_id
   join public.categories c on c.id=p.category_id
   where wi.wishlist_id=source_wish and p.status='published' and p.published_at<=now() and c.active
   on conflict(wishlist_id,product_id) do nothing;
   delete from public.wishlist_items where wishlist_id=source_wish;
 end if;
 delete from public.wishlist_items wi where wi.wishlist_id=w and not exists(
   select 1 from public.products p join public.categories c on c.id=p.category_id
   where p.id=wi.product_id and p.status='published' and p.published_at<=now() and c.active);
 if source_cart is distinct from ca then delete from public.cart_items where cart_id=source_cart; end if;
 update storefront_internal.guest_transfers set claimed_by=u,claimed_at=now() where source_id=ticket.source_id;
 return jsonb_build_object('alreadyMerged',false,'dropped',dropped,'adjusted',adjusted);
end $$;

-- Public functions are INVOKER facades. Definers live only in the private
-- storefront_internal schema, pin search_path, and derive ownership from JWT.
create function public.shopping_state() returns jsonb language sql stable security invoker set search_path='' as $$
 select storefront_internal.shopping_state()
$$;
create function public.shopping_change(p_action text,p_product uuid default null,p_variant uuid default null,p_quantity integer default null)
returns void language sql security invoker set search_path='' as $$
 select storefront_internal.shopping_change(p_action,p_product,p_variant,p_quantity)
$$;
create function public.prepare_guest_transfer(p_email text) returns uuid language sql security invoker set search_path='' as $$
 select storefront_internal.prepare_guest_transfer(p_email)
$$;
create function public.claim_guest_transfer(p_token uuid) returns jsonb language sql security invoker set search_path='' as $$
 select storefront_internal.claim_guest_transfer(p_token)
$$;
revoke all on function storefront_internal.shopping_state(), storefront_internal.shopping_change(text,uuid,uuid,integer),
 storefront_internal.prepare_guest_transfer(text), storefront_internal.claim_guest_transfer(uuid),
 public.shopping_state(),public.shopping_change(text,uuid,uuid,integer),public.prepare_guest_transfer(text),public.claim_guest_transfer(uuid)
 from public,anon,authenticated;
grant execute on function storefront_internal.shopping_state(), storefront_internal.shopping_change(text,uuid,uuid,integer),
 storefront_internal.prepare_guest_transfer(text), storefront_internal.claim_guest_transfer(uuid),
 public.shopping_state(),public.shopping_change(text,uuid,uuid,integer),public.prepare_guest_transfer(text),public.claim_guest_transfer(uuid)
 to authenticated;
commit;
