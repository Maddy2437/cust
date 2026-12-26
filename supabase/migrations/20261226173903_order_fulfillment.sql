begin;
-- Day 8: manual fulfillment only. Day 7 payment, inventory and snapshot
-- transitions remain authoritative; no data backfill or activation.
alter table public.orders add column fulfillment_version integer not null default 0 check(fulfillment_version>=0);
alter table public.orders drop constraint orders_status_check,
 add constraint orders_status_check check(status in ('pending_payment','confirmed','processing','packed','shipped','delivered','cancelled'));
alter table public.shipments add column tracking_url text;
alter table public.shipments drop constraint shipments_status_check,
 add constraint shipments_status_check check(status in ('pending','ready','dispatched','in_transit','out_for_delivery','delivered','failed','returned'));
alter table public.shipments add constraint fulfillment_dispatch_required check
 (status not in ('in_transit','out_for_delivery','failed') or dispatch_at is not null);

-- Retain existing owner/staff SELECT policies. Remove the old direct write
-- path, including column grants. Existing service/payment workers are unaffected.
revoke insert,update,delete on public.orders,public.shipments from public,anon,authenticated;
revoke update(status) on public.orders from public,anon,authenticated;
revoke insert(order_id,courier,awb,dispatch_at,estimated_delivery_date,delivered_at,customer_note,status),
 update(courier,awb,dispatch_at,estimated_delivery_date,delivered_at,customer_note,status) on public.shipments from public,anon,authenticated;
-- Remove the obsolete write policies as defense in depth; read policies are untouched.
drop policy staff_progress on public.orders;
drop policy staff_ship on public.shipments;
drop policy staff_track on public.shipments;

create table private.fulfillment_events (
 operation_id uuid primary key,
 order_id uuid not null references public.orders(id),
 actor_id uuid not null references auth.users(id),
 request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'),
 version integer not null check(version>0),
 action text not null check(action in ('process','pack','dispatch','details','in_transit','out_for_delivery','delivered','failed','returned','cancel')),
 from_order text not null,
 to_order text not null,
 from_delivery text not null,
 to_delivery text not null,
 customer_note text,
 before_tracking jsonb,
 after_tracking jsonb,
 created_at timestamptz not null default clock_timestamp(),
 unique(order_id,version)
);
alter table private.fulfillment_events enable row level security;
revoke all on private.fulfillment_events from public,anon,authenticated,service_role;
create index fulfillment_events_actor_idx on private.fulfillment_events(actor_id);
create index orders_fulfillment_created_idx on public.orders(created_at desc,id);
create index orders_fulfillment_status_idx on public.orders(status,created_at desc,id);

create function private.immutable_fulfillment_history() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'FULFILLMENT_HISTORY_IMMUTABLE' using errcode='42501'; end $$;
create trigger immutable_fulfillment_event before update or delete on private.fulfillment_events
 for each row execute function private.immutable_fulfillment_history();
create trigger immutable_status_history before update or delete on public.order_status_history
 for each row execute function private.immutable_fulfillment_history();

create function private.fulfillment_staff() returns void language plpgsql stable set search_path='' as $$
begin
 if not coalesce(private.is_admin(),false) then
   raise exception 'FULFILLMENT_STAFF_REQUIRED' using errcode='42501';
 end if;
end $$;

-- Staff cannot confirm a pending order or manufacture a payment. A validated
-- financial allocation and exactly consumed line reservations are prerequisites.
create function private.fulfillment_allocated(o public.orders) returns boolean language sql stable set search_path='' as $$
 select coalesce(o.payment_method in ('online','cod'),false)
 and not exists(select 1 from public.payments p where p.order_id=o.id and p.review_required)
 and exists(select 1 from public.payments p where p.order_id=o.id and p.method=o.payment_method
   and p.amount_paise=o.total_paise and p.currency=o.currency and
   ((o.payment_method='online' and p.status='captured' and
     coalesce((select sum(r.amount_paise) from public.refunds r where r.payment_id=p.id and r.status='succeeded'),0)=0)
    or (o.payment_method='cod' and p.status in ('pending_collection','collected'))))
 and exists(select 1 from public.order_items where order_id=o.id)
 and not exists(select 1 from public.order_items oi left join public.inventory_reservations r
   on r.order_id=oi.order_id and r.variant_id=oi.variant_id
   where oi.order_id=o.id and (r.id is null or r.status<>'consumed' or r.quantity<>oi.quantity))
$$;
create function private.fulfillment_cancel_allowed(o public.orders) returns boolean language sql stable set search_path='' as $$
 select o.status='pending_payment' and o.checkout_digest is not null
 and not exists(select 1 from public.shipments where order_id=o.id)
 and not exists(select 1 from public.payments p where p.order_id=o.id
   and (o.payment_method='online' or p.status not in ('failed','cancelled')))
 and not exists(select 1 from public.inventory_reservations where order_id=o.id and status='consumed')
$$;
create function private.fulfillment_actions(o public.orders,s public.shipments) returns text[] language plpgsql stable set search_path='' as $$
declare d text:=coalesce(s.status,'pending');
begin
 if private.fulfillment_cancel_allowed(o) then return array['cancel']; end if;
 if not private.fulfillment_allocated(o) then return array[]::text[]; end if;
 if o.status='confirmed' and d='pending' then return array['process']; end if;
 if o.status='processing' and d='pending' then return array['pack']; end if;
 if o.status='packed' and d='ready' then return array['details','dispatch']; end if;
 if o.status='shipped' then
   case d
     when 'dispatched' then return array['details','in_transit','out_for_delivery','failed','delivered','returned'];
     when 'in_transit' then return array['details','out_for_delivery','failed','delivered','returned'];
     when 'out_for_delivery' then return array['details','failed','delivered','returned'];
     when 'failed' then return array['details','in_transit','out_for_delivery','returned'];
     else return array[]::text[];
   end case;
 end if;
 return array[]::text[];
end $$;

-- Only HTTPS absolute tracking URLs; forbid credentials, whitespace, controls
-- and backslashes. No server fetch or courier integration.
create function private.valid_tracking_url(v text) returns boolean language sql immutable set search_path='' as $$
 select v is null or (char_length(v)<=2048 and v !~ '[[:space:][:cntrl:]]' and strpos(v,chr(92))=0 and
 v ~* '^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]([a-z0-9-]{0,61}[a-z0-9])?(:[0-9]{1,5})?([/?#][^[:space:]]*)?$'
 and char_length(substring(v from '(?i)^https://([^:/?#]+)'))<=253
 and coalesce(substring(v from '(?i)^https://[^:/?#]+:([0-9]{1,5})(?:[/?#]|$)')::integer,443) between 1 and 65535)
$$;
alter table public.shipments add constraint fulfillment_tracking_url_check check(private.valid_tracking_url(tracking_url));
-- CHECK execution may require EXECUTE on a function for a trusted backend
-- writing shipments; function is pure and no browser write privilege remains.
revoke all on function private.valid_tracking_url(text) from public,anon,authenticated;
grant execute on function private.valid_tracking_url(text) to service_role;

-- Private read projections: only public tracking fields are returned to owners.
create function private.fulfillment_shipment(s public.shipments) returns jsonb language sql stable set search_path='' as $$
 select case when s.id is null then null else jsonb_build_object('status',s.status,'courier',s.courier,'awb',s.awb,
 'dispatch_at',s.dispatch_at,'estimated_delivery_date',s.estimated_delivery_date,'delivered_at',s.delivered_at,
 'tracking_url',s.tracking_url,'note',s.customer_note) end
$$;

create function private.fulfillment_update(p_order uuid,p_operation uuid,p_version int,p_updated_at timestamptz,p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; s public.shipments%rowtype; prev private.fulfillment_events%rowtype;
 u uuid:=auth.uid(); h text; old_status text; old_delivery text; next_status text; next_delivery text; before_tracking jsonb; after_tracking jsonb;
 v_courier text; v_awb text; url text; note text; estimate date; dispatched date; today date:=(clock_timestamp() at time zone 'Asia/Kolkata')::date;
begin
 perform private.fulfillment_staff();
 if p_order is null or p_operation is null or p_version is null or p_version<0 or p_updated_at is null
 or p_action is null or p_action not in ('process','pack','dispatch','details','in_transit','out_for_delivery','delivered','failed','returned','cancel')
 or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>10000 then
   raise exception 'FULFILLMENT_INVALID' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_each(p_payload) j where j.key not in ('courier','awb','tracking_url','dispatch_date','estimated_delivery_date','note')
   or jsonb_typeof(j.value) not in ('string','null')) then raise exception 'FULFILLMENT_INVALID' using errcode='22023'; end if;
 if p_action not in ('details','dispatch') and (p_payload - 'note')<>'{}'::jsonb then raise exception 'FULFILLMENT_INVALID' using errcode='22023';end if;
 if p_action<>'dispatch' and p_payload ? 'dispatch_date' then raise exception 'FULFILLMENT_INVALID' using errcode='22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array(p_order,p_version,p_updated_at at time zone 'UTC',p_action,p_payload)::text,'UTF8')),'hex');
 select * into o from public.orders where id=p_order for update;
 if not found then raise exception 'FULFILLMENT_NOT_FOUND' using errcode='22023';end if;
 -- Retry the exact original request even after a successful response was lost.
 select * into prev from private.fulfillment_events where operation_id=p_operation;
 if found then
   if prev.order_id is distinct from p_order or prev.actor_id is distinct from u or prev.request_hash is distinct from h then
     raise exception 'FULFILLMENT_KEY_CONFLICT' using errcode='22023';
   end if;
   return jsonb_build_object('version',prev.version,'status',prev.to_order,'delivery_status',prev.to_delivery);
 end if;
 if o.fulfillment_version<>p_version or o.updated_at is distinct from p_updated_at then
   raise exception 'FULFILLMENT_STALE' using errcode='40001';
 end if;
 select * into s from public.shipments where order_id=o.id for update;
 old_status:=o.status; old_delivery:=coalesce(s.status,'pending');before_tracking:=private.fulfillment_shipment(s);
 next_status:=old_status;next_delivery:=old_delivery;
 if not p_action=any(private.fulfillment_actions(o,s)) then
   raise exception 'FULFILLMENT_TRANSITION_INVALID' using errcode='22023';
 end if;
 note:=nullif(btrim(p_payload->>'note'),'');
 if char_length(note)>500 or note ~ '[[:cntrl:]]' then raise exception 'FULFILLMENT_INVALID' using errcode='22023'; end if;
 case p_action
 when 'cancel' then
   if not private.release_checkout_order(o.id,u,'Unpaid order cancelled by staff.') then
     raise exception 'FULFILLMENT_TRANSITION_INVALID' using errcode='22023';
   end if;
   next_status:='cancelled';
 when 'process' then next_status:='processing';
 when 'pack' then
   next_status:='packed';next_delivery:='ready';
   insert into public.shipments(order_id,status) values(o.id,'ready')
   on conflict(order_id) do update set status='ready' where shipments.status='pending';
   if not found then raise exception 'FULFILLMENT_TRANSITION_INVALID' using errcode='22023'; end if;
 when 'details','dispatch' then
   v_courier:=case when p_payload ? 'courier' then nullif(btrim(p_payload->>'courier'),'') else s.courier end;
   v_awb:=case when p_payload ? 'awb' then nullif(btrim(p_payload->>'awb'),'') else s.awb end;
   url:=case when p_payload ? 'tracking_url' then nullif(btrim(p_payload->>'tracking_url'),'') else s.tracking_url end;
   estimate:=s.estimated_delivery_date;
   if p_payload ? 'estimated_delivery_date' then
     if nullif(p_payload->>'estimated_delivery_date','') is null then estimate:=null;
     elsif p_payload->>'estimated_delivery_date' ~ '^\d{4}-\d{2}-\d{2}$' then estimate:=(p_payload->>'estimated_delivery_date')::date;
     else raise exception 'FULFILLMENT_INVALID' using errcode='22023';end if;
   end if;
   if char_length(v_courier)>100 or v_courier ~ '[[:cntrl:]]' or char_length(v_awb)>100 or v_awb ~ '[[:cntrl:]]'
      or not private.valid_tracking_url(url) then raise exception 'FULFILLMENT_INVALID' using errcode='22023'; end if;
   dispatched:=(s.dispatch_at at time zone 'Asia/Kolkata')::date;
   if p_action='dispatch' then
     if coalesce(p_payload->>'dispatch_date','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'FULFILLMENT_INVALID' using errcode='22023';end if;
     dispatched:=(p_payload->>'dispatch_date')::date;
     if dispatched>today or dispatched<(o.created_at at time zone 'Asia/Kolkata')::date then
       raise exception 'FULFILLMENT_INVALID' using errcode='22023';
     end if;
     next_status:='shipped';next_delivery:='dispatched';
   end if;
   if (old_status='shipped' or p_action='dispatch') and (v_courier is null or v_awb is null or dispatched is null) then
     raise exception 'FULFILLMENT_TRACKING_REQUIRED' using errcode='22023';
   end if;
   if estimate is not null and (estimate<coalesce(dispatched,(o.created_at at time zone 'Asia/Kolkata')::date) or estimate>today+365) then
     raise exception 'FULFILLMENT_INVALID' using errcode='22023';
   end if;
   update public.shipments sh set courier=v_courier,awb=v_awb,tracking_url=url,
    estimated_delivery_date=estimate,customer_note=case when p_payload ? 'note' then note else sh.customer_note end,
    status=next_delivery,dispatch_at=case when p_action='dispatch' then dispatched::timestamp at time zone 'Asia/Kolkata' else sh.dispatch_at end
    where sh.order_id=o.id;
   if not found then raise exception 'FULFILLMENT_TRANSITION_INVALID' using errcode='22023';end if;
 else
   next_delivery:=p_action;
   if p_action='delivered' then next_status:='delivered';end if;
   update public.shipments set status=next_delivery,
     delivered_at=case when p_action='delivered' then clock_timestamp() else delivered_at end,
     customer_note=case when p_payload ? 'note' then note else customer_note end
     where order_id=o.id;
   if not found then raise exception 'FULFILLMENT_TRANSITION_INVALID' using errcode='22023';end if;
 end case;
 update public.orders set status=next_status,fulfillment_version=fulfillment_version+1 where id=o.id returning * into o;
 if next_status<>old_status and p_action<>'cancel' then
   insert into public.order_status_history(order_id,from_status,to_status,customer_note)
    values(o.id,old_status,next_status,case p_action when 'process' then 'Order processing started.'
     when 'pack' then 'Order packed.' when 'dispatch' then 'Order dispatched.' when 'delivered' then 'Order delivered.' end);
 end if;
 select * into s from public.shipments where order_id=o.id; after_tracking:=private.fulfillment_shipment(s);
 insert into private.fulfillment_events(operation_id,order_id,actor_id,request_hash,version,action,from_order,to_order,from_delivery,to_delivery,customer_note,before_tracking,after_tracking)
 values(p_operation,o.id,u,h,o.fulfillment_version,p_action,old_status,next_status,old_delivery,next_delivery,note,before_tracking,after_tracking);
 return jsonb_build_object('version',o.fulfillment_version,'status',next_status,'delivery_status',next_delivery);
end $$;

create function private.fulfillment_attention(o public.orders,d text) returns boolean language sql stable set search_path='' as $$
 select coalesce(private.customer_payment_state(o.id) in ('review_required','failed'),false)
 or (o.status='pending_payment' and o.reservation_expires_at<=now())
 or d in ('failed','returned')
 or (o.status='delivered' and o.payment_method='cod' and private.customer_payment_state(o.id)='pending')
$$;
create function private.fulfillment_list_row(o public.orders,s public.shipments) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',o.id,'number',o.order_number,'created_at',o.created_at,'updated_at',o.updated_at,
 'name',coalesce(o.contact->>'recipient',o.shipping_address->>'recipient',''),'phone',coalesce(o.contact->>'phone',o.shipping_address->>'phone',''),
 'email',o.contact->>'email','item_count',coalesce((select sum(quantity) from public.order_items where order_id=o.id),0),
 'total_paise',o.total_paise::text,'method',o.payment_method,'payment_status',private.customer_payment_state(o.id),
 'status',o.status,'delivery_status',coalesce(s.status,'pending'),'attention',coalesce(private.fulfillment_attention(o,coalesce(s.status,'pending')),false))
$$;

create function private.admin_order_metrics() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;
begin
 perform private.fulfillment_staff();
 select jsonb_build_object('total',count(*),'new',count(*) filter(where o.status='pending_payment'),
 'confirmed',count(*) filter(where o.status='confirmed'),'processing',count(*) filter(where o.status='processing'),
 'packed',count(*) filter(where o.status='packed'),'dispatched',count(*) filter(where o.status='shipped'),
 'delivered',count(*) filter(where o.status='delivered'),'cancelled',count(*) filter(where o.status='cancelled'),
 'attention',count(*) filter(where private.fulfillment_attention(o,coalesce(s.status,'pending'))))
 into r from public.orders o left join public.shipments s on s.order_id=o.id;
 return r;
end $$;

create function private.admin_orders(p_filters jsonb,p_limit int,p_offset int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb; q text; from_date date; to_date date; m text; ps text; os text; ds text; sort text; attention boolean;
begin
 perform private.fulfillment_staff();
 if jsonb_typeof(p_filters) is distinct from 'object' or octet_length(p_filters::text)>3000 or p_limit is null
  or p_limit not between 1 and 50 or p_offset is null or p_offset not between 0 and 100000 then
   raise exception 'FULFILLMENT_FILTER_INVALID' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_each(p_filters) j where j.key not in ('search','from','to','method','payment','status','delivery','sort','attention')
  or (j.key='attention' and jsonb_typeof(j.value) not in ('boolean','null'))
  or (j.key<>'attention' and jsonb_typeof(j.value) not in ('string','null'))) then
   raise exception 'FULFILLMENT_FILTER_INVALID' using errcode='22023';end if;
 q:=lower(btrim(coalesce(p_filters->>'search','')));m:=nullif(p_filters->>'method','');ps:=nullif(p_filters->>'payment','');
 os:=nullif(p_filters->>'status','');ds:=nullif(p_filters->>'delivery','');sort:=coalesce(p_filters->>'sort','newest');
 attention:=coalesce((p_filters->>'attention')::boolean,false);
 if coalesce(p_filters->>'from','') !~ '^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$'
 or coalesce(p_filters->>'to','') !~ '^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$' then
   raise exception 'FULFILLMENT_FILTER_INVALID' using errcode='22023';end if;
 begin
   from_date:=nullif(p_filters->>'from','')::date;to_date:=nullif(p_filters->>'to','')::date;
 exception when datetime_field_overflow or invalid_datetime_format then
   raise exception 'FULFILLMENT_FILTER_INVALID' using errcode='22023';
 end;
 if char_length(q)>120 or (from_date is not null and to_date is not null and from_date>to_date)
 or (m is not null and m not in ('online','cod','legacy'))
 or (ps is not null and ps not in ('pending','processing','paid','failed','cancelled','refunded','review_required'))
 or (os is not null and os not in ('pending_payment','confirmed','processing','packed','shipped','delivered','cancelled'))
 or (ds is not null and ds not in ('pending','ready','dispatched','in_transit','out_for_delivery','delivered','failed','returned'))
 or sort not in ('newest','oldest','updated','highest','lowest') then raise exception 'FULFILLMENT_FILTER_INVALID' using errcode='22023';end if;
 with filtered as materialized (
   select o.id,o.created_at,o.updated_at,o.total_paise
   from public.orders o left join public.shipments s on s.order_id=o.id
   where (q='' or strpos(lower(o.order_number),q)>0 or strpos(lower(coalesce(o.contact->>'recipient',o.shipping_address->>'recipient','')),q)>0
    or strpos(lower(coalesce(o.contact->>'phone',o.shipping_address->>'phone','')),q)>0 or strpos(lower(coalesce(o.contact->>'email','')),q)>0)
   and (from_date is null or o.created_at>=from_date::timestamp at time zone 'Asia/Kolkata')
   and (to_date is null or o.created_at<(to_date+1)::timestamp at time zone 'Asia/Kolkata')
   and (m is null or coalesce(o.payment_method,'legacy')=m)
   and (ps is null or private.customer_payment_state(o.id)=ps)
   and (os is null or o.status=os) and (ds is null or coalesce(s.status,'pending')=ds)
   and (not attention or private.fulfillment_attention(o,coalesce(s.status,'pending')))
 ), page as (
   select id,row_number() over(order by case when sort='oldest' then created_at end asc,
    case when sort='updated' then updated_at end desc,case when sort='highest' then total_paise end desc,
    case when sort='lowest' then total_paise end asc,created_at desc,id) rn from filtered
   order by rn offset p_offset limit p_limit
 )
 select jsonb_build_object('count',(select count(*) from filtered),
 'rows',coalesce((select jsonb_agg(private.fulfillment_list_row(o,s) order by page.rn) from page
   join public.orders o on o.id=page.id left join public.shipments s on s.order_id=o.id),'[]'::jsonb)) into r;
 return r;
end $$;

create function private.admin_order_detail(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o public.orders%rowtype;s public.shipments%rowtype;
begin
 perform private.fulfillment_staff();
 select * into o from public.orders where id=p_order;
 if not found then return null;end if;
 select * into s from public.shipments where order_id=o.id;
 return private.fulfillment_list_row(o,s)||jsonb_build_object('version',o.fulfillment_version,'address',o.shipping_address,
 'subtotal_paise',o.subtotal_paise::text,'discount_paise',o.discount_paise::text,'shipping_paise',(o.shipping_paise-o.payment_fee_paise)::text,
 'tax_paise',o.tax_paise::text,'fee_paise',o.payment_fee_paise::text,
 'shipment',private.fulfillment_shipment(s),'allowed_actions',to_jsonb(private.fulfillment_actions(o,s)),
 'lines',coalesce((select jsonb_agg(jsonb_build_object('id',oi.id,'name',oi.name,'sku',oi.sku,'size',oi.size,'color',oi.color,
 'quantity',oi.quantity,'unit_price_paise',oi.unit_price_paise::text,'discount_paise',oi.discount_paise::text,'tax_paise',oi.tax_paise::text,
 'subtotal_paise',oi.line_subtotal_paise::text,
 'image_path',(select i.object_path from public.product_images i where i.product_id=oi.product_id order by i.position,i.id limit 1)) order by oi.id)
 from public.order_items oi where oi.order_id=o.id),'[]'::jsonb),
 'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'attempt',p.attempt_no,'method',p.method,'status',p.status,
 'amount_paise',p.amount_paise::text,'review_required',p.review_required,'created_at',p.created_at,'updated_at',p.updated_at) order by p.attempt_no) from public.payments p where p.order_id=o.id),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(jsonb_build_object('from',h.from_status,'status',h.to_status,'note',h.customer_note,'created_at',h.created_at) order by h.created_at,h.id) from public.order_status_history h where h.order_id=o.id),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'actor_id',e.actor_id,'version',e.version,'from_order',e.from_order,'to_order',e.to_order,
 'from_delivery',e.from_delivery,'to_delivery',e.to_delivery,'note',e.customer_note,'before_tracking',e.before_tracking,'after_tracking',e.after_tracking,'created_at',e.created_at) order by e.version)
 from private.fulfillment_events e where e.order_id=o.id),'[]'::jsonb));
end $$;

-- Preserve existing checkout identity, ownership, payment and cancellation projections.
create or replace function private.customer_orders(p_limit int,p_offset int) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); result jsonb;
begin
 if p_limit is null or p_limit not between 1 and 50 or p_offset is null or p_offset not between 0 and 100000 then raise exception 'ORDER_PAGINATION_INVALID' using errcode='22023'; end if;
 select coalesce(jsonb_agg(private.checkout_receipt(o)||jsonb_build_object('created_at',o.created_at,'payment_status',private.customer_payment_state(o.id),'delivery_status',coalesce((select s.status from public.shipments s where s.order_id=o.id),'pending')) order by o.created_at desc,o.id),'[]'::jsonb)
 into result from public.orders o where o.user_id=u and o.id in (select a.id from public.orders a where a.user_id=u order by a.created_at desc,a.id offset p_offset limit p_limit);
 return result;
end $$;
create or replace function private.customer_order(p_number text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.checkout_identity(false); o public.orders%rowtype;
begin
 select * into o from public.orders where user_id=u and order_number=p_number;
 if not found then return null; end if;
 return private.checkout_receipt(o)||jsonb_build_object('created_at',o.created_at,'payment_status',private.customer_payment_state(o.id),
 'payment_method',o.payment_method,'payment_mode',o.payment_mode,'payment_fee_paise',o.payment_fee_paise::text,'address',o.shipping_address,
 'shipment',(select private.fulfillment_shipment(s) from public.shipments s where s.order_id=o.id),
 'delivery_history',coalesce((select jsonb_agg(jsonb_build_object('status',e.to_delivery,'action',e.action,'note',e.customer_note,'created_at',e.created_at) order by e.version)
 from private.fulfillment_events e where e.order_id=o.id and (e.from_delivery<>e.to_delivery or e.action='details')),'[]'::jsonb),'subtotal_paise',o.subtotal_paise::text,'shipping_paise',(o.shipping_paise-o.payment_fee_paise)::text,'tax_paise',o.tax_paise::text,'discount_paise',o.discount_paise::text,
 'lines',coalesce((select jsonb_agg(jsonb_build_object('product_id',product_id,'variant_id',variant_id,'name',name,'sku',sku,'size',size,'color',color,'quantity',quantity,
 'unit_price_paise',unit_price_paise::text,'line_subtotal_paise',line_subtotal_paise::text,'tax_paise',tax_paise::text) order by id) from public.order_items where order_id=o.id),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(jsonb_build_object('status',to_status,'created_at',created_at,'note',customer_note) order by created_at,id) from public.order_status_history where order_id=o.id),'[]'::jsonb),
 'can_pay',coalesce(o.payment_method='online',false) and private.payment_holds_valid(o) and (private.payment_config()->>'online_enabled')::boolean and o.payment_mode=private.payment_config()->>'razorpay_mode' and not exists(select 1 from public.payments where order_id=o.id and status in ('captured','collected','authorized')),
 'can_cancel',o.checkout_digest is not null and o.status='pending_payment' and not exists(select 1 from public.payments p where p.order_id=o.id and (o.payment_method='online' or p.status not in ('failed','cancelled'))));
end $$;

create or replace function public.store_overview() returns table(
 products_total bigint,published_products bigint,active_categories bigint,
 active_variants bigint,low_stock_variants bigint,available_units bigint,
 total_orders bigint,pending_orders bigint,gross_collected_paise text,refunded_paise text)
language plpgsql stable security invoker set search_path='' as $$
begin
 if not coalesce(private.is_admin(),false) then raise exception 'Staff access required' using errcode='42501'; end if;
 return query select
 (select count(*) from public.products where status<>'archived'),
 (select count(*) from public.products where status='published' and published_at<=now()),
 (select count(*) from public.categories where active),
 (select count(*) from public.product_variants v join public.products p on p.id=v.product_id where v.active and p.status<>'archived'),
 (select count(*) from public.inventory i join public.product_variants v on v.id=i.variant_id join public.products p on p.id=v.product_id where v.active and p.status<>'archived' and i.on_hand-i.reserved<=i.low_stock_threshold),
 (select coalesce(sum(i.on_hand-i.reserved),0)::bigint from public.inventory i join public.product_variants v on v.id=i.variant_id join public.products p on p.id=v.product_id where v.active and p.status<>'archived'),
 (select count(*) from public.orders),
 (select count(*) from public.orders where status in ('pending_payment','confirmed','processing','packed')),
 (select coalesce(sum(amount_paise),0)::text from public.payments where status in ('captured','collected')),
 (select coalesce(sum(amount_paise),0)::text from public.refunds where status='succeeded');
end $$;

create function public.admin_order_metrics() returns jsonb language sql stable security invoker set search_path='' as $$select private.admin_order_metrics()$$;
create function public.admin_orders(p_filters jsonb,p_limit int default 20,p_offset int default 0) returns jsonb language sql stable security invoker set search_path='' as $$select private.admin_orders(p_filters,p_limit,p_offset)$$;
create function public.admin_order_detail(p_order uuid) returns jsonb language sql stable security invoker set search_path='' as $$select private.admin_order_detail(p_order)$$;
create function public.admin_fulfillment_update(p_order uuid,p_operation uuid,p_version int,p_updated_at timestamptz,p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.fulfillment_update(p_order,p_operation,p_version,p_updated_at,p_action,p_payload)$$;
revoke all on function private.immutable_fulfillment_history(),private.fulfillment_staff(),private.fulfillment_allocated(public.orders),
 private.fulfillment_cancel_allowed(public.orders),private.fulfillment_actions(public.orders,public.shipments),
 private.fulfillment_shipment(public.shipments),private.fulfillment_attention(public.orders,text),private.fulfillment_list_row(public.orders,public.shipments)
 from public,anon,authenticated;
revoke all on function private.admin_order_metrics(),private.admin_orders(jsonb,int,int),private.admin_order_detail(uuid),
 private.fulfillment_update(uuid,uuid,int,timestamptz,text,jsonb),public.admin_order_metrics(),public.admin_orders(jsonb,int,int),public.admin_order_detail(uuid),
 public.admin_fulfillment_update(uuid,uuid,int,timestamptz,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.admin_order_metrics(),private.admin_orders(jsonb,int,int),private.admin_order_detail(uuid),
 private.fulfillment_update(uuid,uuid,int,timestamptz,text,jsonb),public.admin_order_metrics(),public.admin_orders(jsonb,int,int),public.admin_order_detail(uuid),
 public.admin_fulfillment_update(uuid,uuid,int,timestamptz,text,jsonb) to authenticated;
commit;
