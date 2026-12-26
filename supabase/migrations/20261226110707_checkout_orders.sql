begin;
-- Day 6: additive address and order snapshots; existing RLS and shared schema retained.
alter table public.addresses add column landmark text, add column is_default boolean not null default false;
-- Existing addresses remain intact; choose a deterministic first default.
with first_address as (select distinct on(user_id) id from public.addresses order by user_id,created_at,id)
update public.addresses a set is_default=true from first_address f where a.id=f.id;
create unique index addresses_one_default on public.addresses(user_id) where is_default;
revoke insert,update,delete on public.addresses from public,anon,authenticated;
-- Tighten the previous permissive guest-access policy. Staff MFA read remains.
alter policy own on public.addresses using (user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
alter policy manage on public.addresses using (user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false')
 with check (user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');

alter table public.orders add column checkout_digest text check(checkout_digest ~ '^[0-9a-f]{64}$'),
 add column reservation_expires_at timestamptz;
alter table public.order_items add column product_id uuid references public.products,
 add column line_subtotal_paise bigint generated always as (quantity::bigint*unit_price_paise) stored;
update public.order_items oi set product_id=v.product_id from public.product_variants v where v.id=oi.variant_id;
alter table public.order_items alter column product_id set not null;
create index order_items_product_id_idx on public.order_items(product_id);

create function private.immutable_order_line() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'ORDER_SNAPSHOT_IMMUTABLE' using errcode='42501'; end $$;
create trigger order_line_immutable before update or delete on public.order_items
for each row execute function private.immutable_order_line();
create function private.immutable_order_snapshot() returns trigger language plpgsql set search_path='' as $$
begin
 if row(new.user_id,new.order_number,new.checkout_key,new.contact,new.shipping_address,new.currency,new.subtotal_paise,
 new.discount_paise,new.shipping_paise,new.tax_paise,new.total_paise,new.checkout_digest,new.reservation_expires_at,new.created_at)
 is distinct from row(old.user_id,old.order_number,old.checkout_key,old.contact,old.shipping_address,old.currency,old.subtotal_paise,
 old.discount_paise,old.shipping_paise,old.tax_paise,old.total_paise,old.checkout_digest,old.reservation_expires_at,old.created_at)
 then raise exception 'ORDER_SNAPSHOT_IMMUTABLE' using errcode='42501'; end if;
 return new;
end $$;
create trigger order_snapshot_immutable before update on public.orders for each row execute function private.immutable_order_snapshot();

-- Day 7 will implement audited consumption under the same order/inventory locks.
-- No direct held->consumed transition can claim payment or alter stock today.
create function private.guard_checkout_reservation() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
   if new.status<>'held' or not exists(select 1 from public.order_items oi where oi.order_id=new.order_id and oi.variant_id=new.variant_id and oi.quantity=new.quantity)
   then raise exception 'RESERVATION_INVALID' using errcode='22023'; end if;
   return new;
 end if;
 if row(new.order_id,new.variant_id,new.quantity,new.expires_at,new.created_at) is distinct from
    row(old.order_id,old.variant_id,old.quantity,old.expires_at,old.created_at)
 then raise exception 'RESERVATION_IMMUTABLE' using errcode='42501'; end if;
 if new.status<>old.status then
   if old.status<>'held' then raise exception 'RESERVATION_TERMINAL' using errcode='22023'; end if;
   if new.status='consumed' then
     if old.expires_at<=clock_timestamp() then raise exception 'RESERVATION_EXPIRED' using errcode='22023'; end if;
     raise exception 'PAYMENT_CONSUMPTION_NOT_ENABLED' using errcode='42501';
   end if;
   if new.status<>'released' then raise exception 'RESERVATION_INVALID' using errcode='22023'; end if;
 end if;
 return new;
end $$;
create trigger checkout_reservation_guard before insert or update on public.inventory_reservations for each row execute function private.guard_checkout_reservation();

-- Internal validators are deliberately inaccessible to API roles.
create function private.checkout_identity(p_permanent boolean default false) returns uuid
language plpgsql stable security invoker set search_path='' as $$
declare u uuid:=auth.uid(); guest boolean; claim text:=auth.jwt()->>'is_anonymous';
begin
 if u is null or claim is null or claim not in ('true','false') then raise exception 'CHECKOUT_AUTH_REQUIRED' using errcode='42501'; end if;
 select a.is_anonymous into guest from auth.users a where a.id=u;
 if not found or guest is distinct from (claim='true') then raise exception 'CHECKOUT_AUTH_REQUIRED' using errcode='42501'; end if;
 if p_permanent and (guest or not exists(select 1 from auth.users where id=u and email_confirmed_at is not null))
 then raise exception 'ADDRESS_MEMBER_REQUIRED' using errcode='42501'; end if;
 return u;
end $$;

create function private.normalize_delivery(a jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare k text; normalized jsonb; mobile text; pin text; country text; val text;
begin
 if a is null or jsonb_typeof(a)<>'object' or octet_length(a::text)>5000 then raise exception 'ADDRESS_INVALID' using errcode='22023'; end if;
 if exists(select 1 from jsonb_object_keys(a) s(key) where key not in ('recipient','phone','line1','line2','landmark','city','region','postal_code','country'))
 then raise exception 'ADDRESS_INVALID' using errcode='22023'; end if;
 foreach k in array array['recipient','phone','line1','city','region','postal_code'] loop
   if jsonb_typeof(a->k) is distinct from 'string' or nullif(trim(a->>k),'') is null then raise exception 'ADDRESS_INVALID' using errcode='22023'; end if;
 end loop;
 foreach k in array array['line2','landmark','country'] loop
   if a?k and jsonb_typeof(a->k) not in ('string','null') then raise exception 'ADDRESS_INVALID' using errcode='22023'; end if;
 end loop;
 mobile:=regexp_replace(trim(a->>'phone'),'^[+]91[ ]?','');
 if mobile !~ '^[6-9][0-9]{9}$' then raise exception 'ADDRESS_PHONE_INVALID' using errcode='22023'; end if;
 pin:=trim(a->>'postal_code'); if pin !~ '^[1-9][0-9]{5}$' then raise exception 'ADDRESS_PIN_INVALID' using errcode='22023'; end if;
 country:=upper(coalesce(nullif(trim(a->>'country'),''),'IN'));
 if country<>'IN' then raise exception 'ADDRESS_COUNTRY_INVALID' using errcode='22023'; end if;
 foreach k in array array['recipient','line1','line2','landmark','city','region'] loop
   val:=trim(a->>k);
   if char_length(val)>(case when k in ('line1','line2','landmark') then 200 else 100 end)
      or val ~ '[[:cntrl:]]' then raise exception 'ADDRESS_INVALID' using errcode='22023'; end if;
 end loop;
 normalized:=jsonb_build_object('recipient',trim(a->>'recipient'),'phone',mobile,'line1',trim(a->>'line1'),
 'line2',nullif(trim(a->>'line2'),''),'landmark',nullif(trim(a->>'landmark'),''),
 'city',trim(a->>'city'),'region',trim(a->>'region'),'postal_code',pin,'country',country);
 return normalized;
end $$;
create function private.address_snapshot(a public.addresses) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('recipient',a.recipient,'phone',a.phone,'line1',a.line1,'line2',a.line2,
 'landmark',a.landmark,'city',a.city,'region',a.region,'postal_code',a.postal_code,'country',trim(a.country))
$$;

create function private.customer_addresses() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(true); result jsonb;
begin
 select coalesce(jsonb_agg(private.address_snapshot(a)||jsonb_build_object('id',a.id,'is_default',a.is_default)
   order by a.is_default desc,a.created_at,a.id),'[]'::jsonb)
 into result from public.addresses a where a.user_id=u; return result;
end $$;
create function private.change_address(p_action text,p_id uuid,p_address jsonb,p_default boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(true); a jsonb; existing public.addresses%rowtype; chosen uuid; make_default boolean;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if p_action is null or p_action not in ('save','delete','default') then raise exception 'ADDRESS_INVALID' using errcode='22023'; end if;
 if p_id is not null then
   select * into existing from public.addresses where id=p_id and user_id=u for update;
   if not found then raise exception 'ADDRESS_NOT_FOUND' using errcode='22023'; end if;
 elsif p_action<>'save' then raise exception 'ADDRESS_NOT_FOUND' using errcode='22023'; end if;
 if p_action='delete' then
   delete from public.addresses where id=p_id and user_id=u;
   if existing.is_default then
     select id into chosen from public.addresses where user_id=u order by created_at,id limit 1;
     update public.addresses set is_default=true where id=chosen and user_id=u;
   end if;
 elsif p_action='default' then
   update public.addresses set is_default=false where user_id=u and is_default and id<>p_id;
   update public.addresses set is_default=true where user_id=u and id=p_id;
 else
   a:=private.normalize_delivery(p_address);
   make_default:=coalesce(p_default,false) or coalesce(existing.is_default,false) or not exists(select 1 from public.addresses where user_id=u and is_default);
   if make_default then update public.addresses set is_default=false where user_id=u and is_default and id is distinct from p_id; end if;
   if p_id is null then
     insert into public.addresses(user_id,recipient,phone,line1,line2,landmark,city,region,postal_code,country,is_default)
     values(u,a->>'recipient',a->>'phone',a->>'line1',a->>'line2',a->>'landmark',a->>'city',a->>'region',a->>'postal_code',a->>'country',make_default);
   else
     update public.addresses set recipient=a->>'recipient',phone=a->>'phone',line1=a->>'line1',line2=a->>'line2',
       landmark=a->>'landmark',city=a->>'city',region=a->>'region',postal_code=a->>'postal_code',country=a->>'country',is_default=make_default where user_id=u and id=p_id;
   end if;
 end if;
 return private.customer_addresses();
end $$;

-- One explicit owner-approved checkout_configuration object, never seeded here.
-- All amounts are exact integer paise; tax on line subtotals is rounded half-up.
-- If pricing/eligibility is unapproved or malformed, quote totals are unavailable.
create function private.checkout_config() returns jsonb language plpgsql stable set search_path='' as $$
declare v jsonb; shipping numeric; tax integer; minutes integer;
begin
 select value into v from public.store_settings where setting_key='checkout_configuration';
 if jsonb_typeof(v) is distinct from 'object' or v->'enabled' is distinct from 'true'::jsonb
 or jsonb_typeof(v->'shipping_paise') is distinct from 'number' or jsonb_typeof(v->'tax_basis_points') is distinct from 'number'
 or jsonb_typeof(v->'reservation_minutes') is distinct from 'number' or jsonb_typeof(v->'tax_on_shipping') is distinct from 'boolean'
 then return null; end if;
 if (v->>'shipping_paise') !~ '^[0-9]{1,16}$' or (v->>'tax_basis_points') !~ '^[0-9]{1,5}$'
 or (v->>'reservation_minutes') !~ '^[0-9]{1,2}$' then return null; end if;
 shipping:=(v->>'shipping_paise')::numeric;tax:=(v->>'tax_basis_points')::int;minutes:=(v->>'reservation_minutes')::int;
 if shipping>9007199254740991 or tax>10000 or minutes not between 5 and 60 then return null; end if;
 return jsonb_build_object('shipping_paise',shipping::bigint,'tax_basis_points',tax,'tax_on_shipping',(v->>'tax_on_shipping')::boolean,'reservation_minutes',minutes);
end $$;

-- Compute under the caller's verified identity. Submit re-runs this after
-- deterministic locks; no money, quantity, stock or ownership supplied by UI.
create function private.checkout_review(p_address_id uuid,p_guest_address jsonb,p_lock boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); guest boolean:=(auth.jwt()->>'is_anonymous')='true';
 a jsonb; cfg jsonb; ca uuid; n int; valid int; lines jsonb; subtotal numeric; tax numeric; shipping numeric; total numeric; payload jsonb;
begin
 if guest then
   if p_address_id is not null then raise exception 'ADDRESS_INVALID' using errcode='22023'; end if;
   a:=private.normalize_delivery(p_guest_address);
 else
   perform private.checkout_identity(true);
   if p_address_id is null or p_guest_address is not null then raise exception 'ADDRESS_INVALID' using errcode='22023'; end if;
   select private.normalize_delivery(private.address_snapshot(x)) into a from public.addresses x where x.user_id=u and x.id=p_address_id;
   if not found then raise exception 'ADDRESS_NOT_FOUND' using errcode='22023'; end if;
 end if;
 select id into ca from public.carts where user_id=u;
 select count(*) into n from public.cart_items where cart_id=ca;
 if n=0 then raise exception 'CHECKOUT_EMPTY' using errcode='22023'; end if;
 if n>100 then raise exception 'CHECKOUT_TOO_MANY_ITEMS' using errcode='22023'; end if;
 if p_lock then
   -- Cart/address/merge mutations use the same owner advisory lock. Lock variant
   -- then parent/category (matches catalog mutation trigger ordering); lock
   -- inventory rows by UUID, matching cancellation/expiry and stock adjustment.
   perform v.id from public.product_variants v join public.cart_items ci on ci.variant_id=v.id where ci.cart_id=ca order by v.id for share of v;
   perform p.id from public.products p where p.id in (select v.product_id from public.product_variants v join public.cart_items ci on ci.variant_id=v.id where ci.cart_id=ca) order by p.id for share of p;
   perform c.id from public.categories c where c.id in (select p.category_id from public.products p join public.product_variants v on v.product_id=p.id join public.cart_items ci on ci.variant_id=v.id where ci.cart_id=ca) order by c.id for share of c;
   perform i.id from public.inventory i join public.cart_items ci on ci.variant_id=i.variant_id where ci.cart_id=ca order by i.variant_id for update of i;
   perform 1 from public.store_settings where setting_key='checkout_configuration' for share;
 end if;
 cfg:=private.checkout_config();
 with checked as (
   select ci.variant_id,v.product_id,p.name,v.sku,v.size,v.color,ci.quantity,
     coalesce(v.sale_price_paise,v.price_paise) price,ci.added_price_paise added,
     (ci.quantity::numeric*coalesce(v.sale_price_paise,v.price_paise)) line,
     case when cfg is not null then round(ci.quantity::numeric*coalesce(v.sale_price_paise,v.price_paise)*(cfg->>'tax_basis_points')::int/10000) end line_tax
   from public.cart_items ci join public.product_variants v on v.id=ci.variant_id
   join public.products p on p.id=v.product_id join public.categories c on c.id=p.category_id
   join public.inventory i on i.variant_id=v.id where ci.cart_id=ca and v.active and p.status='published' and p.published_at<=now() and c.active
   and ci.quantity between 1 and least(10,i.on_hand-i.reserved)
 )
 select count(*),coalesce(sum(line),0),coalesce(sum(line_tax),0),
 jsonb_agg(jsonb_build_object('product_id',product_id,'variant_id',variant_id,'name',name,'sku',sku,'size',size,'color',color,
 'quantity',quantity,'unit_price_paise',price::text,'added_price_paise',added::text,'line_subtotal_paise',line::text,'tax_paise',line_tax::text) order by variant_id)
 into valid,subtotal,tax,lines from checked;
 if valid<>n then raise exception 'CHECKOUT_CART_CHANGED' using errcode='22023'; end if;
 if subtotal>9223372036854775807 then raise exception 'CHECKOUT_AMOUNT_INVALID' using errcode='22023'; end if;
 if cfg is null then
   return jsonb_build_object('ready',false,'address',a,'lines',lines,'subtotal_paise',subtotal::text,
     'shipping_paise',null,'tax_paise',null,'total_paise',null,'reservation_minutes',null,'digest',null);
 end if;
 shipping:=(cfg->>'shipping_paise')::numeric;
 if (cfg->>'tax_on_shipping')::boolean then tax:=tax+round(shipping*(cfg->>'tax_basis_points')::int/10000); end if;
 total:=subtotal+shipping+tax;
 if total>9223372036854775807 then raise exception 'CHECKOUT_AMOUNT_INVALID' using errcode='22023'; end if;
 payload:=jsonb_build_object('ready',true,'address',a,'lines',lines,'subtotal_paise',subtotal::text,'shipping_paise',shipping::text,
 'tax_paise',tax::text,'total_paise',total::text,'reservation_minutes',(cfg->>'reservation_minutes')::int);
 -- Hash includes pricing policy (even when changes happen to round identically),
 -- ownership and the complete reviewed address/lines. It is not authorization.
 return payload||jsonb_build_object('digest',encode(sha256(convert_to((payload||jsonb_build_object('owner',u,'configuration',cfg))::text,'UTF8')),'hex'));
end $$;
create function private.checkout_quote(p_address_id uuid,p_guest_address jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin return private.checkout_review(p_address_id,p_guest_address,false); end $$;

create function private.checkout_receipt(o public.orders) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('order_number',o.order_number,'status',o.status,'total_paise',o.total_paise::text,'reservation_expires_at',o.reservation_expires_at)
$$;
create function private.lookup_checkout(p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); o public.orders%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 select * into o from public.orders where user_id=u and checkout_key=p_key and checkout_digest is not null;
 if not found then return null; end if; return private.checkout_receipt(o);
end $$;
create function private.create_checkout(p_key uuid,p_digest text,p_address_id uuid,p_guest_address jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); o public.orders%rowtype; q jsonb; ln jsonb; ca uuid;
 qty integer; vid uuid; expires timestamptz; order_ref text;
begin
 if p_key is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then raise exception 'CHECKOUT_INVALID_ATTEMPT' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 select * into o from public.orders where user_id=u and checkout_key=p_key;
 if found then
   if o.checkout_digest is distinct from p_digest then raise exception 'CHECKOUT_KEY_CONFLICT' using errcode='22023'; end if;
   return private.checkout_receipt(o);
 end if;
 q:=private.checkout_review(p_address_id,p_guest_address,true);
 if not (q->>'ready')::boolean then raise exception 'CHECKOUT_NOT_CONFIGURED' using errcode='22023'; end if;
 if q->>'digest'<>p_digest then raise exception 'CHECKOUT_REVIEW_CHANGED' using errcode='22023'; end if;
 expires:=clock_timestamp()+make_interval(mins=>(q->>'reservation_minutes')::int);
 order_ref:='ORD-'||upper(replace(gen_random_uuid()::text,'-',''));
 insert into public.orders(user_id,order_number,checkout_key,contact,shipping_address,currency,subtotal_paise,discount_paise,shipping_paise,tax_paise,total_paise,status,checkout_digest,reservation_expires_at)
 values(u,order_ref,p_key,jsonb_build_object('recipient',q#>>'{address,recipient}','phone',q#>>'{address,phone}'),
 q->'address','INR',(q->>'subtotal_paise')::bigint,0,(q->>'shipping_paise')::bigint,(q->>'tax_paise')::bigint,(q->>'total_paise')::bigint,'pending_payment',p_digest,expires)
 returning * into o;
 for ln in select value from jsonb_array_elements(q->'lines') loop
   vid:=(ln->>'variant_id')::uuid;qty:=(ln->>'quantity')::int;
   update public.inventory set reserved=reserved+qty where variant_id=vid and on_hand-reserved>=qty;
   if not found then raise exception 'CHECKOUT_CART_CHANGED' using errcode='22023'; end if;
   insert into public.order_items(order_id,product_id,variant_id,sku,name,size,color,quantity,unit_price_paise,discount_paise,tax_paise)
   values(o.id,(ln->>'product_id')::uuid,vid,ln->>'sku',ln->>'name',ln->>'size',ln->>'color',qty,(ln->>'unit_price_paise')::bigint,0,(ln->>'tax_paise')::bigint);
   insert into public.inventory_reservations(order_id,variant_id,quantity,expires_at,status) values(o.id,vid,qty,expires,'held');
   insert into public.inventory_movements(variant_id,order_id,actor_id,delta_on_hand,delta_reserved,reason,operation_key) values(vid,o.id,u,0,qty,'Checkout reservation',gen_random_uuid());
 end loop;
 insert into public.order_status_history(order_id,from_status,to_status,customer_note) values(o.id,null,'pending_payment','Order created; payment has not been processed.');
 select id into ca from public.carts where user_id=u;
 delete from public.cart_items where cart_id=ca;
 return private.checkout_receipt(o);
end $$;

-- Payment labels are derived from actual attempts; Day 6 creates no payment row.
create function private.customer_payment_state(p_order_id uuid) returns text language sql stable set search_path='' as $$
 select case
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status in ('captured','collected')
 and coalesce((select sum(r.amount_paise) from public.refunds r where r.payment_id=p.id and r.status='succeeded'),0)>=p.amount_paise) then 'refunded'
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status in ('captured','collected')) then 'paid'
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status in ('pending','authorized','pending_collection')) then 'pending'
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status='failed') then 'failed'
 when exists(select 1 from public.orders o where o.id=p_order_id and o.status='cancelled') then 'cancelled'
 else 'pending' end
$$;
create function private.customer_orders(p_limit int,p_offset int) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); result jsonb;
begin
 if p_limit is null or p_limit not between 1 and 50 or p_offset is null or p_offset not between 0 and 100000 then raise exception 'ORDER_PAGINATION_INVALID' using errcode='22023'; end if;
 select coalesce(jsonb_agg(private.checkout_receipt(o)||jsonb_build_object('created_at',o.created_at,'payment_status',private.customer_payment_state(o.id)) order by o.created_at desc,o.id),'[]'::jsonb)
 into result from public.orders o where o.user_id=u and o.id in (select a.id from public.orders a where a.user_id=u order by a.created_at desc,a.id offset p_offset limit p_limit);
 return result;
end $$;
create function private.customer_order(p_number text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); o public.orders%rowtype;
begin
 select * into o from public.orders where user_id=u and order_number=p_number;
 if not found then return null; end if;
 return private.checkout_receipt(o)||jsonb_build_object('created_at',o.created_at,'payment_status',private.customer_payment_state(o.id),
 'address',o.shipping_address,'subtotal_paise',o.subtotal_paise::text,'shipping_paise',o.shipping_paise::text,'tax_paise',o.tax_paise::text,'discount_paise',o.discount_paise::text,
 'lines',coalesce((select jsonb_agg(jsonb_build_object('product_id',product_id,'variant_id',variant_id,'name',name,'sku',sku,'size',size,'color',color,'quantity',quantity,
 'unit_price_paise',unit_price_paise::text,'line_subtotal_paise',line_subtotal_paise::text,'tax_paise',tax_paise::text) order by id) from public.order_items where order_id=o.id),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(jsonb_build_object('status',to_status,'created_at',created_at,'note',customer_note) order by created_at,id) from public.order_status_history where order_id=o.id),'[]'::jsonb),
 'can_cancel',o.checkout_digest is not null and o.status='pending_payment' and not exists(select 1 from public.payments p where p.order_id=o.id and p.status not in ('failed','cancelled')));
end $$;

-- Order lock precedes inventory locks. Never cancel/release a paid or uncertain
-- payment. Day 7 must take the same order lock before its payment transitions.
create function private.release_checkout_order(p_order uuid,p_actor uuid,p_note text) returns boolean
language plpgsql set search_path='' as $$
declare o public.orders%rowtype; r public.inventory_reservations%rowtype; changed boolean:=false;
begin
 select * into o from public.orders where id=p_order for update;
 if not found or o.checkout_digest is null or o.status not in ('pending_payment','cancelled') then return false; end if;
 if exists(select 1 from public.payments where order_id=o.id and status not in ('failed','cancelled'))
 or exists(select 1 from public.inventory_reservations where order_id=o.id and status='consumed') then return false; end if;
 perform i.id from public.inventory i join public.inventory_reservations ir on ir.variant_id=i.variant_id
 where ir.order_id=o.id and ir.status='held' order by i.variant_id for update of i;
 for r in select * from public.inventory_reservations where order_id=o.id and status='held' order by variant_id for update loop
   update public.inventory set reserved=reserved-r.quantity where variant_id=r.variant_id and reserved>=r.quantity;
   if not found then raise exception 'RESERVATION_BALANCE_MISMATCH'; end if;
   update public.inventory_reservations set status='released' where id=r.id and status='held';
   insert into public.inventory_movements(variant_id,order_id,actor_id,delta_on_hand,delta_reserved,reason,operation_key)
   values(r.variant_id,o.id,p_actor,0,-r.quantity,p_note,gen_random_uuid());
   changed:=true;
 end loop;
 if o.status='pending_payment' then
   update public.orders set status='cancelled' where id=o.id;
   insert into public.order_status_history(order_id,from_status,to_status,customer_note) values(o.id,'pending_payment','cancelled',p_note);
   changed:=true;
 end if;
 return changed;
end $$;
create function private.cancel_checkout(p_number text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); o public.orders%rowtype;
begin
 select * into o from public.orders where user_id=u and order_number=p_number for update;
 if not found or o.checkout_digest is null then raise exception 'ORDER_NOT_FOUND' using errcode='22023'; end if;
 if o.status='cancelled' then perform private.release_checkout_order(o.id,u,'Order cancelled by customer.'); return private.checkout_receipt(o); end if;
 if not private.release_checkout_order(o.id,u,'Order cancelled by customer.') then raise exception 'ORDER_CANCEL_UNAVAILABLE' using errcode='22023'; end if;
 select * into o from public.orders where id=o.id; return private.checkout_receipt(o);
end $$;
create function private.expire_checkout_reservations(p_limit int default 100) returns int
language plpgsql security definer set search_path='' as $$
declare ids uuid[]; oid uuid; released int:=0;
begin
 if p_limit is null or p_limit not between 1 and 200 then raise exception 'EXPIRY_BATCH_INVALID' using errcode='22023'; end if;
 -- Lock candidate orders, then the entire batch's inventory in UUID order.
 select array_agg(t.id) into ids from (select o.id from public.orders o
 where o.checkout_digest is not null and o.status in ('pending_payment','cancelled')
 and exists(select 1 from public.inventory_reservations r where r.order_id=o.id and r.status='held')
 and (o.status='cancelled' or o.reservation_expires_at<=clock_timestamp()
      or exists(select 1 from public.payments p where p.order_id=o.id and p.status='failed'))
 and not exists(select 1 from public.payments p where p.order_id=o.id and p.status not in ('failed','cancelled'))
 and not exists(select 1 from public.inventory_reservations r where r.order_id=o.id and r.status='consumed')
 order by o.id limit p_limit for update of o skip locked) t;
 if ids is null then return 0; end if;
 perform i.id from public.inventory i where i.variant_id in (select r.variant_id from public.inventory_reservations r where r.order_id=any(ids) and r.status='held')
 order by i.variant_id for update of i;
 foreach oid in array ids loop
   if private.release_checkout_order(oid,null,'Unpaid reservation released.') then released:=released+1; end if;
 end loop; return released;
end $$;

-- Public invoker boundary; definers in non-exposed private schema.
create function public.customer_addresses() returns jsonb language sql stable security invoker set search_path='' as $$select private.customer_addresses()$$;
create function public.change_address(p_action text,p_id uuid default null,p_address jsonb default null,p_default boolean default false) returns jsonb language sql security invoker set search_path='' as $$select private.change_address(p_action,p_id,p_address,p_default)$$;
create function public.checkout_quote(p_address_id uuid default null,p_guest_address jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select private.checkout_quote(p_address_id,p_guest_address)$$;
create function public.create_checkout(p_key uuid,p_digest text,p_address_id uuid default null,p_guest_address jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select private.create_checkout(p_key,p_digest,p_address_id,p_guest_address)$$;
create function public.lookup_checkout(p_key uuid) returns jsonb language sql security invoker set search_path='' as $$select private.lookup_checkout(p_key)$$;
create function public.customer_orders(p_limit int default 25,p_offset int default 0) returns jsonb language sql stable security invoker set search_path='' as $$select private.customer_orders(p_limit,p_offset)$$;
create function public.customer_order(p_number text) returns jsonb language sql stable security invoker set search_path='' as $$select private.customer_order(p_number)$$;
create function public.cancel_checkout(p_number text) returns jsonb language sql security invoker set search_path='' as $$select private.cancel_checkout(p_number)$$;

revoke all on function private.immutable_order_line(),private.immutable_order_snapshot(),private.guard_checkout_reservation(),private.checkout_identity(boolean),
 private.normalize_delivery(jsonb),private.address_snapshot(public.addresses),private.checkout_config(),private.checkout_review(uuid,jsonb,boolean),
 private.checkout_receipt(public.orders),private.customer_payment_state(uuid),private.release_checkout_order(uuid,uuid,text),private.expire_checkout_reservations(int)
 from public,anon,authenticated;
revoke all on function private.customer_addresses(),private.change_address(text,uuid,jsonb,boolean),private.checkout_quote(uuid,jsonb),
 private.create_checkout(uuid,text,uuid,jsonb),private.lookup_checkout(uuid),private.customer_orders(int,int),private.customer_order(text),private.cancel_checkout(text),
 public.customer_addresses(),public.change_address(text,uuid,jsonb,boolean),public.checkout_quote(uuid,jsonb),public.create_checkout(uuid,text,uuid,jsonb),
 public.lookup_checkout(uuid),public.customer_orders(int,int),public.customer_order(text),public.cancel_checkout(text)
 from public,anon,authenticated;
grant execute on function private.customer_addresses(),private.change_address(text,uuid,jsonb,boolean),private.checkout_quote(uuid,jsonb),
 private.create_checkout(uuid,text,uuid,jsonb),private.lookup_checkout(uuid),private.customer_orders(int,int),private.customer_order(text),private.cancel_checkout(text),
 public.customer_addresses(),public.change_address(text,uuid,jsonb,boolean),public.checkout_quote(uuid,jsonb),public.create_checkout(uuid,text,uuid,jsonb),
 public.lookup_checkout(uuid),public.customer_orders(int,int),public.customer_order(text),public.cancel_checkout(text)
 to authenticated;
-- Worker runs as the database job owner; no API role can execute it.
commit;
