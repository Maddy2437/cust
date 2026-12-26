begin;
-- Preserve existing financial enums and order-total invariant. COD surcharge is
-- part of the delivery charge in storage; its separately immutable component is
-- shown to the customer. Legacy Day 6 pending orders cannot enter Day 7 payment.
alter table public.orders add column payment_method text check(payment_method in ('online','cod')),
 add column payment_mode text check(payment_mode in ('test','live')),
 add column payment_fee_paise bigint not null default 0 check(payment_fee_paise>=0 and payment_fee_paise<=shipping_paise);
alter table public.payments add column gateway_receipt text unique check(gateway_receipt is null or gateway_receipt ~ '^[a-f0-9]{32}$'),
 add column gateway_mode text check(gateway_mode in ('test','live')),
 add column review_required boolean not null default false;
create unique index one_online_gateway_order on public.payments(order_id) where gateway_receipt is not null;
create table private.payment_events (
 event_key text primary key check(char_length(event_key) between 1 and 180),
 body_hash text not null check(body_hash ~ '^[a-f0-9]{64}$'),
 payment_id uuid references public.payments,
 provider_payment_id text,
 event_status text not null check(event_status in ('authorized','captured','failed','ignored')),
 recorded_at timestamptz not null default now()
);
alter table private.payment_events enable row level security;
revoke all on private.payment_events from public,anon,authenticated;
create index payment_events_payment_id_idx on private.payment_events(payment_id);

-- Only explicitly approved private configuration is accepted. No seed/default
-- amounts; false/missing/malformed values leave the relevant method disabled.
create function private.payment_config() returns jsonb language plpgsql stable set search_path='' as $$
declare v jsonb; online boolean:=false; cod boolean:=false; fee bigint; min_amount bigint; max_amount bigint; mode text;
begin
 select value into v from public.store_settings where setting_key='payment_configuration';
 if jsonb_typeof(v)='object' then
   mode:=v->>'razorpay_mode';
   online:=coalesce(v->'online_enabled'='true'::jsonb and mode in ('test','live'),false);
   if v->'cod_enabled'='true'::jsonb and jsonb_typeof(v->'cod_fee_paise')='number' and jsonb_typeof(v->'cod_min_paise')='number' and jsonb_typeof(v->'cod_max_paise')='number'
      and (v->>'cod_fee_paise')~'^[0-9]{1,15}$' and (v->>'cod_min_paise')~'^[0-9]{1,15}$' and (v->>'cod_max_paise')~'^[0-9]{1,15}$' then
     fee:=(v->>'cod_fee_paise')::bigint;min_amount:=(v->>'cod_min_paise')::bigint;max_amount:=(v->>'cod_max_paise')::bigint;
     cod:=max_amount>=min_amount and max_amount>0;
   end if;
 end if;
 return jsonb_build_object('online_enabled',online,'cod_enabled',cod,'razorpay_mode',case when online then mode else null end,
 'cod_fee_paise',case when cod then fee else null end,'cod_min_paise',case when cod then min_amount else null end,'cod_max_paise',case when cod then max_amount else null end);
end $$;
create function private.payment_methods() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c jsonb;
begin
 perform private.checkout_identity(false);c:=private.payment_config();
 return jsonb_build_object('online_enabled',c->'online_enabled','cod_enabled',c->'cod_enabled');
end $$;
create function private.payment_checkout_review(p_method text,p_address_id uuid,p_guest_address jsonb,p_lock boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare q jsonb; c jsonb; cfg jsonb; base numeric; shipping numeric; fee numeric:=0; tax numeric; total numeric; h text;
begin
 if p_method is null or p_method not in ('online','cod') then raise exception 'PAYMENT_METHOD_INVALID' using errcode='22023'; end if;
 q:=private.checkout_review(p_address_id,p_guest_address,p_lock);
 if p_lock then perform 1 from public.store_settings where setting_key='payment_configuration' for share; end if;
 c:=private.payment_config();
 if not (q->>'ready')::boolean then return q||jsonb_build_object('payment_method',p_method,'payment_fee_paise',null); end if;
 if not coalesce((c->>(p_method||'_enabled'))::boolean,false) then
   return q||jsonb_build_object('ready',false,'payment_method',p_method,'payment_fee_paise',null,'shipping_paise',null,'tax_paise',null,'total_paise',null,'reservation_minutes',null,'digest',null);
 end if;
 base:=(q->>'total_paise')::numeric;shipping:=(q->>'shipping_paise')::numeric;tax:=(q->>'tax_paise')::numeric;
 if p_method='cod' then
   if base<(c->>'cod_min_paise')::numeric or base>(c->>'cod_max_paise')::numeric then raise exception 'COD_AMOUNT_INELIGIBLE' using errcode='22023'; end if;
   fee:=(c->>'cod_fee_paise')::numeric;cfg:=private.checkout_config();
   if (cfg->>'tax_on_shipping')::boolean then
     tax:=tax+round((shipping+fee)*(cfg->>'tax_basis_points')::int/10000)-round(shipping*(cfg->>'tax_basis_points')::int/10000);
   end if;
 end if;
 total:=(q->>'subtotal_paise')::numeric+shipping+fee+tax;
 if total<=0 or total>9007199254740991 then raise exception 'PAYMENT_AMOUNT_INVALID' using errcode='22023'; end if;
 h:=encode(sha256(convert_to((q||jsonb_build_object('method',p_method,'payment_config',c,'fee',fee,'tax',tax,'total',total))::text,'UTF8')),'hex');
 return q||jsonb_build_object('payment_method',p_method,'payment_mode',case when p_method='online' then c->>'razorpay_mode' else null end,'payment_fee_paise',fee::text,'tax_paise',tax::text,'total_paise',total::text,'digest',h);
end $$;
create function private.payment_checkout_quote(p_method text,p_address_id uuid,p_guest_address jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin return private.payment_checkout_review(p_method,p_address_id,p_guest_address,false); end $$;

-- Validate exact live holds for every item; caller locks order before inventory.
create function private.payment_holds_valid(o public.orders) returns boolean language sql volatile set search_path='' as $$
 select o.status='pending_payment' and o.reservation_expires_at>clock_timestamp()
 and exists(select 1 from public.order_items where order_id=o.id)
 and not exists(select 1 from public.order_items oi left join public.inventory_reservations r on r.order_id=oi.order_id and r.variant_id=oi.variant_id
 left join public.inventory i on i.variant_id=oi.variant_id where oi.order_id=o.id
 and (r.id is null or r.status<>'held' or r.quantity<>oi.quantity or r.expires_at<=clock_timestamp() or i.id is null or i.reserved<r.quantity or i.on_hand<r.quantity))
$$;
create function private.finalize_payment_inventory(p_order uuid,p_actor uuid) returns void language plpgsql set search_path='' as $$
declare o public.orders%rowtype; r public.inventory_reservations%rowtype;
begin
 select * into o from public.orders where id=p_order for update;
 if not found then raise exception 'PAYMENT_ORDER_NOT_FOUND'; end if;
 perform i.id from public.inventory i join public.inventory_reservations ir on ir.variant_id=i.variant_id where ir.order_id=o.id order by i.variant_id for update of i;
 if not coalesce(private.payment_holds_valid(o),false) then raise exception 'PAYMENT_RESERVATION_INVALID'; end if;
 if not exists(select 1 from public.payments p where p.order_id=o.id and p.method=o.payment_method and p.amount_paise=o.total_paise and p.status in ('captured','pending_collection')) then raise exception 'PAYMENT_NOT_VERIFIED'; end if;
 for r in select * from public.inventory_reservations where order_id=o.id and status='held' order by variant_id for update loop
   update public.inventory set on_hand=on_hand-r.quantity,reserved=reserved-r.quantity where variant_id=r.variant_id and reserved>=r.quantity and on_hand>=r.quantity;
   if not found then raise exception 'PAYMENT_RESERVATION_INVALID'; end if;
   update public.inventory_reservations set status='consumed' where id=r.id;
   insert into public.inventory_movements(variant_id,order_id,actor_id,delta_on_hand,delta_reserved,reason,operation_key)
   values(r.variant_id,o.id,p_actor,-r.quantity,-r.quantity,'Payment allocation',gen_random_uuid());
 end loop;
 update public.orders set status='confirmed' where id=o.id;
 insert into public.order_status_history(order_id,from_status,to_status,customer_note) values(o.id,'pending_payment','confirmed',case when o.payment_method='cod' then 'Cash on delivery order confirmed; payment not collected.' else 'Payment captured and stock allocated.' end);
end $$;

create or replace function private.immutable_order_snapshot() returns trigger language plpgsql set search_path='' as $$
begin
 if row(new.user_id,new.order_number,new.checkout_key,new.contact,new.shipping_address,new.currency,new.subtotal_paise,
 new.discount_paise,new.shipping_paise,new.tax_paise,new.total_paise,new.checkout_digest,new.reservation_expires_at,new.created_at,new.payment_method,new.payment_fee_paise,new.payment_mode)
 is distinct from row(old.user_id,old.order_number,old.checkout_key,old.contact,old.shipping_address,old.currency,old.subtotal_paise,
 old.discount_paise,old.shipping_paise,old.tax_paise,old.total_paise,old.checkout_digest,old.reservation_expires_at,old.created_at,old.payment_method,old.payment_fee_paise,old.payment_mode)
 then raise exception 'ORDER_SNAPSHOT_IMMUTABLE' using errcode='42501'; end if;
 return new;
end $$;
create or replace function private.guard_checkout_reservation() returns trigger language plpgsql set search_path='' as $$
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
     if not exists(select 1 from public.orders o join public.payments p on p.order_id=o.id
       where o.id=old.order_id and o.payment_method=p.method and o.status='pending_payment'
       and p.amount_paise=o.total_paise and p.status in ('captured','pending_collection')) then
       raise exception 'PAYMENT_CONSUMPTION_NOT_ENABLED' using errcode='42501';
     end if;
     return new;
   end if;
   if new.status<>'released' then raise exception 'RESERVATION_INVALID' using errcode='22023'; end if;
 end if;
 return new;
end $$;

create function private.create_payment_checkout(p_key uuid,p_digest text,p_method text,p_address_id uuid,p_guest_address jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); o public.orders%rowtype; q jsonb; ln jsonb; ca uuid;
 qty integer; vid uuid; expires timestamptz; order_ref text;
begin
 if p_key is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then raise exception 'CHECKOUT_INVALID_ATTEMPT' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 select * into o from public.orders where user_id=u and checkout_key=p_key;
 if found then
   if o.checkout_digest is distinct from p_digest or o.payment_method is distinct from p_method then raise exception 'CHECKOUT_KEY_CONFLICT' using errcode='22023'; end if;
   return private.checkout_receipt(o);
 end if;
 q:=private.payment_checkout_review(p_method,p_address_id,p_guest_address,true);
 if not (q->>'ready')::boolean then raise exception 'CHECKOUT_NOT_CONFIGURED' using errcode='22023'; end if;
 if q->>'digest'<>p_digest then raise exception 'CHECKOUT_REVIEW_CHANGED' using errcode='22023'; end if;
 expires:=clock_timestamp()+make_interval(mins=>(q->>'reservation_minutes')::int);
 order_ref:='ORD-'||upper(replace(gen_random_uuid()::text,'-',''));
 insert into public.orders(user_id,order_number,checkout_key,contact,shipping_address,currency,subtotal_paise,discount_paise,shipping_paise,tax_paise,total_paise,status,checkout_digest,reservation_expires_at,payment_method,payment_fee_paise,payment_mode)
 values(u,order_ref,p_key,jsonb_build_object('recipient',q#>>'{address,recipient}','phone',q#>>'{address,phone}'),
 q->'address','INR',(q->>'subtotal_paise')::bigint,0,(q->>'shipping_paise')::bigint+(q->>'payment_fee_paise')::bigint,(q->>'tax_paise')::bigint,(q->>'total_paise')::bigint,'pending_payment',p_digest,expires,p_method,(q->>'payment_fee_paise')::bigint,q->>'payment_mode')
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
 if p_method='cod' then
   insert into public.payments(order_id,attempt_no,method,amount_paise,currency,status)
   values(o.id,1,'cod',o.total_paise,'INR','pending_collection');
   perform private.finalize_payment_inventory(o.id,u);
   select * into o from public.orders where id=o.id;
 end if;
 return private.checkout_receipt(o);
end $$;

create or replace function private.release_checkout_order(p_order uuid,p_actor uuid,p_note text) returns boolean
language plpgsql set search_path='' as $$
declare o public.orders%rowtype; r public.inventory_reservations%rowtype; changed boolean:=false;
begin
 select * into o from public.orders where id=p_order for update;
 if not found or o.checkout_digest is null or o.status not in ('pending_payment','cancelled') then return false; end if;
 if exists(select 1 from public.payments where order_id=o.id and status not in ('failed','cancelled')
      and not (coalesce(o.payment_method='online',false) and o.reservation_expires_at<=clock_timestamp() and status in ('pending','authorized')))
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
create or replace function private.cancel_checkout(p_number text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); o public.orders%rowtype;
begin
 select * into o from public.orders where user_id=u and order_number=p_number for update;
 if not found or o.checkout_digest is null then raise exception 'ORDER_NOT_FOUND' using errcode='22023'; end if;
 if o.status='cancelled' then perform private.release_checkout_order(o.id,u,'Order cancelled by customer.'); return private.checkout_receipt(o); end if;
 if o.payment_method='online' and o.reservation_expires_at>clock_timestamp() and exists(select 1 from public.payments p where p.order_id=o.id) then raise exception 'ORDER_CANCEL_UNAVAILABLE' using errcode='22023'; end if;
 if not private.release_checkout_order(o.id,u,'Order cancelled by customer.') then raise exception 'ORDER_CANCEL_UNAVAILABLE' using errcode='22023'; end if;
 select * into o from public.orders where id=o.id; return private.checkout_receipt(o);
end $$;
create or replace function private.expire_checkout_reservations(p_limit int default 100) returns int
language plpgsql security definer set search_path='' as $$
declare ids uuid[]; oid uuid; released int:=0;
begin
 if p_limit is null or p_limit not between 1 and 200 then raise exception 'EXPIRY_BATCH_INVALID' using errcode='22023'; end if;
 -- Lock candidate orders, then the entire batch's inventory in UUID order.
 select array_agg(t.id) into ids from (select o.id from public.orders o
 where o.checkout_digest is not null and o.status in ('pending_payment','cancelled')
 and exists(select 1 from public.inventory_reservations r where r.order_id=o.id and r.status='held')
 and (o.status='cancelled' or o.reservation_expires_at<=clock_timestamp()
      or (o.payment_method is null and exists(select 1 from public.payments p where p.order_id=o.id and p.status='failed')))
 and not exists(select 1 from public.payments p where p.order_id=o.id and p.status not in ('failed','cancelled')
      and not (coalesce(o.payment_method='online',false) and o.reservation_expires_at<=clock_timestamp() and p.status in ('pending','authorized')))
 and not exists(select 1 from public.inventory_reservations r where r.order_id=o.id and r.status='consumed')
 order by o.id limit p_limit for update of o skip locked) t;
 if ids is null then return 0; end if;
 perform i.id from public.inventory i where i.variant_id in (select r.variant_id from public.inventory_reservations r where r.order_id=any(ids) and r.status='held')
 order by i.variant_id for update of i;
 foreach oid in array ids loop
   if private.release_checkout_order(oid,null,'Unpaid reservation released.') then released:=released+1; end if;
 end loop; return released;
end $$;

create or replace function private.customer_payment_state(p_order_id uuid) returns text language sql stable set search_path='' as $$
 select case
 when exists(select 1 from public.payments p where p.order_id=p_order_id and p.review_required) then 'review_required'
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status in ('captured','collected')
 and coalesce((select sum(r.amount_paise) from public.refunds r where r.payment_id=p.id and r.status='succeeded'),0)>=p.amount_paise) then 'refunded'
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status in ('captured','collected')) then 'paid'
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status='authorized') then 'processing'
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status in ('pending','pending_collection')) then 'pending'
 when exists(select 1 from public.payments p where p.order_id=p_order_id and status='failed') then 'failed'
 when exists(select 1 from public.orders o where o.id=p_order_id and o.status='cancelled') then 'cancelled'
 else 'pending' end
$$;
create or replace function private.customer_order(p_number text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); o public.orders%rowtype;
begin
 select * into o from public.orders where user_id=u and order_number=p_number;
 if not found then return null; end if;
 return private.checkout_receipt(o)||jsonb_build_object('created_at',o.created_at,'payment_status',private.customer_payment_state(o.id),
 'payment_method',o.payment_method,'payment_mode',o.payment_mode,'payment_fee_paise',o.payment_fee_paise::text,'address',o.shipping_address,'subtotal_paise',o.subtotal_paise::text,'shipping_paise',(o.shipping_paise-o.payment_fee_paise)::text,'tax_paise',o.tax_paise::text,'discount_paise',o.discount_paise::text,
 'lines',coalesce((select jsonb_agg(jsonb_build_object('product_id',product_id,'variant_id',variant_id,'name',name,'sku',sku,'size',size,'color',color,'quantity',quantity,
 'unit_price_paise',unit_price_paise::text,'line_subtotal_paise',line_subtotal_paise::text,'tax_paise',tax_paise::text) order by id) from public.order_items where order_id=o.id),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(jsonb_build_object('status',to_status,'created_at',created_at,'note',customer_note) order by created_at,id) from public.order_status_history where order_id=o.id),'[]'::jsonb),
 'can_pay',coalesce(o.payment_method='online',false) and private.payment_holds_valid(o) and (private.payment_config()->>'online_enabled')::boolean and o.payment_mode=private.payment_config()->>'razorpay_mode' and not exists(select 1 from public.payments where order_id=o.id and status in ('captured','collected','authorized')),
 'can_cancel',o.checkout_digest is not null and o.status='pending_payment' and not exists(select 1 from public.payments p where p.order_id=o.id and (o.payment_method='online' or p.status not in ('failed','cancelled'))));
end $$;


-- Only service_role (Edge Function) can call the gateway routines. The Edge
-- Auth getUser result supplies UID and anonymous flag, never browser fields.
create function private.payment_actor(p_uid uuid,p_guest boolean) returns void language plpgsql stable set search_path='' as $$
begin
 if p_uid is null or p_guest is null or not exists(select 1 from auth.users where id=p_uid and is_anonymous=p_guest and (p_guest or email_confirmed_at is not null)) then
   raise exception 'PAYMENT_AUTH_REQUIRED' using errcode='42501';
 end if;
end $$;
create function private.gateway_receipt(p public.payments,o public.orders,action text) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('action',action,'receipt',p.gateway_receipt,'gateway_order_id',p.provider_order_id,'gateway_payment_id',p.provider_payment_id,'amount_paise',p.amount_paise::text,'currency',p.currency,
 'mode',p.gateway_mode,'created_at_epoch',floor(extract(epoch from p.created_at))::bigint,'status',p.status,'order_number',o.order_number,'review_required',p.review_required)
$$;
create function private.begin_gateway(p_uid uuid,p_guest boolean,p_number text,p_mode text) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype;p public.payments%rowtype;c jsonb; key uuid;
begin
 perform private.payment_actor(p_uid,p_guest);
 select * into o from public.orders where user_id=p_uid and order_number=p_number for update;
 if not found or o.payment_method is distinct from 'online' then raise exception 'PAYMENT_ORDER_NOT_FOUND' using errcode='22023'; end if;
 c:=private.payment_config();
 if not (c->>'online_enabled')::boolean or p_mode is distinct from c->>'razorpay_mode' or p_mode is distinct from o.payment_mode then raise exception 'PAYMENT_DISABLED' using errcode='22023'; end if;
 if not coalesce(private.payment_holds_valid(o),false) then raise exception 'PAYMENT_RESERVATION_INVALID' using errcode='22023'; end if;
 select * into p from public.payments where order_id=o.id and gateway_receipt is not null for update;
 if found then
   if p.status in ('captured','collected','cancelled') or p.review_required or p.gateway_mode is distinct from p_mode then raise exception 'PAYMENT_NOT_ELIGIBLE' using errcode='22023'; end if;
   if p.status='authorized' then return private.gateway_receipt(p,o,'processing'); end if;
   -- The provider order itself supports retries. A failed attempt never creates
   -- a new provider order. Unknown creation outcomes are recovered, not reposted.
   if p.provider_order_id is null then return private.gateway_receipt(p,o,'recover'); end if;
   return private.gateway_receipt(p,o,'ready');
 end if;
 if exists(select 1 from public.payments where order_id=o.id) then raise exception 'PAYMENT_NOT_ELIGIBLE' using errcode='22023'; end if;
 key:=gen_random_uuid();
 insert into public.payments(id,order_id,attempt_no,method,amount_paise,currency,status,gateway_receipt,gateway_mode)
 values(key,o.id,1,'online',o.total_paise,'INR','pending',replace(key::text,'-',''),p_mode) returning * into p;
 return private.gateway_receipt(p,o,'create');
end $$;
create function private.gateway_context(p_uid uuid,p_guest boolean,p_number text) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype;p public.payments%rowtype;
begin
 perform private.payment_actor(p_uid,p_guest);
 select * into o from public.orders where user_id=p_uid and order_number=p_number and payment_method='online';
 if not found then raise exception 'PAYMENT_ORDER_NOT_FOUND' using errcode='22023'; end if;
 select * into p from public.payments where order_id=o.id and gateway_receipt is not null;
 if not found or p.provider_order_id is null then raise exception 'PAYMENT_GATEWAY_NOT_READY' using errcode='22023'; end if;
 return private.gateway_receipt(p,o,'verify');
end $$;
create function private.attach_gateway(p_uid uuid,p_guest boolean,p_receipt text,p_gateway_order text,p_amount bigint,p_currency text,p_mode text) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype;p public.payments%rowtype; oid uuid;
begin
 perform private.payment_actor(p_uid,p_guest);
 select order_id into oid from public.payments where gateway_receipt=p_receipt;
 select * into o from public.orders where id=oid and user_id=p_uid for update;
 if not found then raise exception 'PAYMENT_ORDER_NOT_FOUND' using errcode='22023'; end if;
 select * into p from public.payments where gateway_receipt=p_receipt for update;
 if p_gateway_order is null or p_gateway_order !~ '^order_[A-Za-z0-9]{1,64}$' or p_amount is distinct from p.amount_paise or p_currency is distinct from p.currency or p_mode is distinct from p.gateway_mode
 or (p.provider_order_id is not null and p.provider_order_id<>p_gateway_order) then raise exception 'PAYMENT_GATEWAY_MISMATCH' using errcode='22023';end if;
 update public.payments set provider_order_id=p_gateway_order where id=p.id returning * into p;
 return private.gateway_receipt(p,o,case when private.payment_holds_valid(o) and p.status in ('pending','failed') and not p.review_required then 'ready' else 'processing' end);
end $$;

-- Role-restricted event ingestion, after independent provider verification.
-- Event ID and its canonical body digest are durable with the same transaction
-- as payment/stock/history. Advisory lock on event ID prevents replay races;
-- order row precedes payment + inventory locks, same as checkout expiry.
create function private.apply_gateway_event(p_event text,p_hash text,p_receipt text,p_gateway_order text,p_gateway_payment text,p_amount bigint,p_currency text,p_status text,p_mode text,p_uid uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ev private.payment_events%rowtype; o public.orders%rowtype; p public.payments%rowtype; oid uuid; valid_hold boolean:=false;
begin
 if p_event is null or char_length(p_event) not between 1 and 180 or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or p_status is null or p_status not in ('authorized','captured','failed','ignored') then raise exception 'PAYMENT_EVENT_INVALID' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('payment-event:'||p_event,7));
 select * into ev from private.payment_events where event_key=p_event;
 if found then
   if ev.body_hash<>p_hash then raise exception 'PAYMENT_EVENT_CONFLICT' using errcode='22023'; end if;
   if p_uid is not null and not exists(select 1 from public.payments pv join public.orders ord on ord.id=pv.order_id where pv.id=ev.payment_id and ord.user_id=p_uid) then raise exception 'PAYMENT_ORDER_NOT_FOUND' using errcode='22023';end if;
   return jsonb_build_object('result','duplicate');
 end if;
 if p_status='ignored' then
   insert into private.payment_events(event_key,body_hash,event_status) values(p_event,p_hash,'ignored');
   return jsonb_build_object('result','ignored');
 end if;
 select order_id into oid from public.payments where gateway_receipt=p_receipt;
 if oid is null and p_uid is null then
   -- A provider account can serve unrelated orders. Our durable receipt row
   -- always precedes the network POST; an unknown receipt cannot belong to it.
   insert into private.payment_events(event_key,body_hash,event_status) values(p_event,p_hash,'ignored');
   return jsonb_build_object('result','ignored');
 end if;
 select * into o from public.orders where id=oid and (p_uid is null or user_id=p_uid) for update;
 if not found or o.payment_method is distinct from 'online' then raise exception 'PAYMENT_ORDER_NOT_FOUND' using errcode='22023';end if;
 select * into p from public.payments where gateway_receipt=p_receipt for update;
 if p_amount is distinct from p.amount_paise or p_amount is distinct from o.total_paise or p_currency is distinct from 'INR' or p_mode is distinct from p.gateway_mode
 or p_gateway_order is null or p_gateway_order !~ '^order_[A-Za-z0-9]{1,64}$'
 or p_gateway_payment is null or p_gateway_payment !~ '^pay_[A-Za-z0-9]{1,64}$'
 or (p.provider_order_id is not null and p.provider_order_id<>p_gateway_order) then raise exception 'PAYMENT_GATEWAY_MISMATCH' using errcode='22023'; end if;
 -- Binding is permitted from the independently fetched provider order receipt;
 -- handles a timed-out create response before the ID was saved locally.
 if p.provider_order_id is null then update public.payments set provider_order_id=p_gateway_order where id=p.id; end if;
 if p.status='captured' then
   if p_status='captured' and p.provider_payment_id<>p_gateway_payment then raise exception 'PAYMENT_MULTIPLE_CAPTURE_REVIEW'; end if;
 elsif p_status='captured' then
   perform i.id from public.inventory i join public.inventory_reservations ir on ir.variant_id=i.variant_id where ir.order_id=o.id order by i.variant_id for update of i;
   valid_hold:=coalesce(private.payment_holds_valid(o),false);
   if not valid_hold and o.status='pending_payment' and o.reservation_expires_at<=clock_timestamp() then
     perform private.release_checkout_order(o.id,null,'Unpaid reservation expired before verified capture.');
   end if;
   update public.payments set status='captured',provider_payment_id=p_gateway_payment,review_required=not valid_hold where id=p.id;
   if valid_hold then
     perform private.finalize_payment_inventory(o.id,null);
   else
     -- Captured funds are real, but the order is not confirmed. Human resolution
     -- is mandatory; no automatic re-reservation/refund or false confirmation.
     select * into o from public.orders where id=o.id;
     insert into public.order_status_history(order_id,from_status,to_status,customer_note)
     values(o.id,o.status,o.status,'Payment received after reservation became unavailable; manual resolution required.');
   end if;
 elsif p_status='authorized' then
   if p.status in ('pending','failed','authorized') and (p.status<>'authorized' or p.provider_payment_id=p_gateway_payment) and not exists(select 1 from private.payment_events e where e.payment_id=p.id and e.provider_payment_id=p_gateway_payment and e.event_status='failed') then
     update public.payments set status='authorized',provider_payment_id=p_gateway_payment where id=p.id;
   end if;
 elsif p_status='failed' then
   if p.status in ('pending','failed') or (p.status='authorized' and p.provider_payment_id=p_gateway_payment) then
     update public.payments set status='failed',provider_payment_id=null where id=p.id;
   end if;
 end if;
 insert into private.payment_events(event_key,body_hash,payment_id,provider_payment_id,event_status)
 values(p_event,p_hash,p.id,p_gateway_payment,p_status);
 select * into p from public.payments where id=p.id;
 select * into o from public.orders where id=o.id;
 return jsonb_build_object('result','processed','status',p.status,'order_status',o.status,'review_required',p.review_required);
end $$;

create function private.collect_cod(p_number text) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype;p public.payments%rowtype;u uuid:=auth.uid();
begin
 if not coalesce(private.is_admin(),false) then raise exception 'PAYMENT_STAFF_REQUIRED' using errcode='42501';end if;
 select * into o from public.orders where order_number=p_number and payment_method='cod' for update;
 if not found or o.status<>'delivered' or not exists(select 1 from public.shipments where order_id=o.id and status='delivered' and delivered_at is not null) then raise exception 'COD_COLLECTION_NOT_ELIGIBLE' using errcode='22023';end if;
 select * into p from public.payments where order_id=o.id and method='cod' for update;
 if not found or p.status not in ('pending_collection','collected') or p.amount_paise<>o.total_paise then raise exception 'COD_COLLECTION_NOT_ELIGIBLE' using errcode='22023';end if;
 if p.status='pending_collection' then
   update public.payments set status='collected' where id=p.id;
   insert into public.order_status_history(order_id,from_status,to_status,customer_note) values(o.id,o.status,o.status,'Cash on delivery payment collected.');
   insert into private.payment_events(event_key,body_hash,payment_id,event_status)
   values('cod:'||p.id,encode(sha256(convert_to(u::text,'UTF8')),'hex'),p.id,'captured');
 end if;
 return jsonb_build_object('status','collected','order_number',o.order_number);
end $$;

-- Browser RPCs are invoker wrappers, with private explicit authorization.
create function public.payment_methods() returns jsonb language sql stable security invoker set search_path='' as $$select private.payment_methods()$$;
create function public.payment_checkout_quote(p_method text,p_address_id uuid default null,p_guest_address jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select private.payment_checkout_quote(p_method,p_address_id,p_guest_address)$$;
create function public.create_payment_checkout(p_key uuid,p_digest text,p_method text,p_address_id uuid default null,p_guest_address jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select private.create_payment_checkout(p_key,p_digest,p_method,p_address_id,p_guest_address)$$;
create function public.collect_cod(p_number text) returns jsonb language sql security invoker set search_path='' as $$select private.collect_cod(p_number)$$;
revoke all on function private.payment_config(),private.payment_checkout_review(text,uuid,jsonb,boolean),private.payment_holds_valid(public.orders),private.finalize_payment_inventory(uuid,uuid),private.payment_actor(uuid,boolean),private.gateway_receipt(public.payments,public.orders,text) from public,anon,authenticated;
revoke all on function private.payment_methods(),private.payment_checkout_quote(text,uuid,jsonb),private.create_payment_checkout(uuid,text,text,uuid,jsonb),private.collect_cod(text),public.payment_methods(),public.payment_checkout_quote(text,uuid,jsonb),public.create_payment_checkout(uuid,text,text,uuid,jsonb),public.collect_cod(text) from public,anon,authenticated;
grant execute on function private.payment_methods(),private.payment_checkout_quote(text,uuid,jsonb),private.create_payment_checkout(uuid,text,text,uuid,jsonb),private.collect_cod(text),public.payment_methods(),public.payment_checkout_quote(text,uuid,jsonb),public.create_payment_checkout(uuid,text,text,uuid,jsonb),public.collect_cod(text) to authenticated;
-- Service only: never grant these capabilities to authenticated/anon.
create function public.begin_gateway(p_uid uuid,p_guest boolean,p_number text,p_mode text) returns jsonb language sql security invoker set search_path='' as $$select private.begin_gateway(p_uid,p_guest,p_number,p_mode)$$;
create function public.gateway_context(p_uid uuid,p_guest boolean,p_number text) returns jsonb language sql security invoker set search_path='' as $$select private.gateway_context(p_uid,p_guest,p_number)$$;
create function public.attach_gateway(p_uid uuid,p_guest boolean,p_receipt text,p_gateway_order text,p_amount bigint,p_currency text,p_mode text) returns jsonb language sql security invoker set search_path='' as $$select private.attach_gateway(p_uid,p_guest,p_receipt,p_gateway_order,p_amount,p_currency,p_mode)$$;
create function public.apply_gateway_event(p_event text,p_hash text,p_receipt text,p_gateway_order text,p_gateway_payment text,p_amount bigint,p_currency text,p_status text,p_mode text,p_uid uuid default null) returns jsonb language sql security invoker set search_path='' as $$select private.apply_gateway_event(p_event,p_hash,p_receipt,p_gateway_order,p_gateway_payment,p_amount,p_currency,p_status,p_mode,p_uid)$$;
revoke all on function private.begin_gateway(uuid,boolean,text,text),private.gateway_context(uuid,boolean,text),private.attach_gateway(uuid,boolean,text,text,bigint,text,text),private.apply_gateway_event(text,text,text,text,text,bigint,text,text,text,uuid),public.begin_gateway(uuid,boolean,text,text),public.gateway_context(uuid,boolean,text),public.attach_gateway(uuid,boolean,text,text,bigint,text,text),public.apply_gateway_event(text,text,text,text,text,bigint,text,text,text,uuid) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function private.begin_gateway(uuid,boolean,text,text),private.gateway_context(uuid,boolean,text),private.attach_gateway(uuid,boolean,text,text,bigint,text,text),private.apply_gateway_event(text,text,text,text,text,bigint,text,text,text,uuid),public.begin_gateway(uuid,boolean,text,text),public.gateway_context(uuid,boolean,text),public.attach_gateway(uuid,boolean,text,text,bigint,text,text),public.apply_gateway_event(text,text,text,text,text,bigint,text,text,text,uuid) to service_role;
commit;
