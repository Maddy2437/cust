begin;
-- Expose only the current caller's decision. Membership data stays private.
create function public.admin_access() returns boolean language sql stable security invoker
set search_path='' as $$select coalesce(private.is_admin(),false)$$;
revoke all on function public.admin_access() from public, anon;
grant execute on function public.admin_access() to authenticated;
revoke execute on function private.touch() from public,anon,authenticated;

revoke insert,update,delete on public.profiles from authenticated;
grant insert(user_id,display_name,phone), update(display_name,phone) on public.profiles to authenticated;
create index return_line on public.return_requests(order_id,order_item_id);
alter table public.shipments add constraint dispatch_required check
 ((status not in ('dispatched','delivered') or dispatch_at is not null)
 and (status <> 'delivered' or delivered_at is not null));
alter table public.inventory_reservations add constraint reservation_window check(expires_at>created_at);

-- Only named display values may reach visitors.
grant select(setting_key,value) on public.store_settings to anon;
create policy storefront on public.store_settings for select to anon,authenticated
 using (setting_key in ('store_name','support_email','shipping_notice') and jsonb_typeof(value)='string');
-- Allow staff to maintain catalog metadata. Archive referenced products.
do $$
declare t text;
begin
 foreach t in array array['categories','products','product_variants','product_images','store_settings'] loop
 execute format('grant insert,update on public.%I to authenticated',t);
 execute format('create policy staff_insert on public.%I for insert to authenticated with check ((select private.is_admin()))',t);
 execute format('create policy staff_update on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))',t);
 end loop;
end $$;
grant delete on public.product_images to authenticated;
create policy staff_remove on public.product_images for delete to authenticated using ((select private.is_admin()));
-- No direct adjustment of reserved stock, payment state or order totals.
-- Processing and dispatch use narrow transitions, with history in the same transaction.
grant update(status) on public.orders to authenticated;
create policy staff_progress on public.orders for update to authenticated
 using ((select private.is_admin()) and status in ('confirmed','processing','shipped'))
 with check ((select private.is_admin()) and status in ('processing','shipped','delivered'));
create function private.order_progress() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(private.is_admin(),false) or
 (old.status,new.status) not in (('confirmed','processing'),('processing','shipped'),('shipped','delivered'))
 then raise exception 'Invalid order transition'; end if;
 if new.status in ('shipped','delivered') and not exists(select 1 from public.shipments where order_id=old.id and status=case new.status when 'shipped' then 'dispatched' else 'delivered' end)
 then raise exception 'Shipment state mismatch'; end if;
 insert into public.order_status_history(order_id,from_status,to_status) values(old.id,old.status,new.status);
 return new;
end $$;
revoke all on function private.order_progress() from public,anon,authenticated;
create trigger progress after update of status on public.orders for each row
 when (current_user='authenticated' and old.status is distinct from new.status) execute function private.order_progress();
grant insert(order_id,courier,awb,dispatch_at,estimated_delivery_date,delivered_at,customer_note,status),
 update(courier,awb,dispatch_at,estimated_delivery_date,delivered_at,customer_note,status) on public.shipments to authenticated;
create policy staff_ship on public.shipments for insert to authenticated with check ((select private.is_admin()));
create policy staff_track on public.shipments for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
-- Stock balances change only through an audited, serialized adjustment.
create function private.adjust(v uuid, delta integer, note text, operation uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(private.is_admin(),false) or delta=0 or coalesce(trim(note),'')='' then raise exception 'Adjustment refused'; end if;
 update public.inventory set on_hand=on_hand+delta where variant_id=v and on_hand+delta>=reserved;
 if not found then raise exception 'Invalid balance or variant'; end if;
 insert into public.inventory_movements(variant_id,actor_id,delta_on_hand,delta_reserved,reason,operation_key)
 values(v,auth.uid(),delta,0,note,operation);
end $$;
revoke all on function private.adjust(uuid,integer,text,uuid) from public,anon;
grant execute on function private.adjust(uuid,integer,text,uuid) to authenticated;
create function public.adjust_stock(v uuid,delta integer,note text,operation uuid) returns void
 language sql security invoker set search_path='' as $$select private.adjust(v,delta,note,operation)$$;
revoke all on function public.adjust_stock(uuid,integer,text,uuid) from public,anon;
grant execute on function public.adjust_stock(uuid,integer,text,uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('product-images','product-images',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy published_image on storage.objects for select to anon,authenticated
 using(bucket_id='product-images' and exists(select 1 from public.product_images i where i.object_path=objects.name));
create policy staff_image on storage.objects for all to authenticated
 using(bucket_id='product-images' and (select private.is_admin()))
 with check(bucket_id='product-images' and (select private.is_admin()) and name ~* '^[a-z0-9_-]+/[a-z0-9_-]+[.](webp|png|jpe?g)$');
commit;
