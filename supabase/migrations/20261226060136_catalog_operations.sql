begin;
-- Day 3 catalog operations. Existing RLS continues to enforce all reads/writes.
alter table public.categories add constraint category_name_valid check(char_length(trim(name)) between 1 and 120),
 add constraint category_slug_valid check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug)<=120);
alter table public.products add constraint product_name_valid check(char_length(trim(name)) between 1 and 160),
 add constraint product_slug_valid check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug)<=160),
 add constraint product_description_valid check(char_length(description)<=12000);
alter table public.product_variants add constraint variant_fields_valid check(
 char_length(trim(sku)) between 1 and 80 and sku=trim(sku)
 and char_length(trim(size)) between 1 and 60 and char_length(trim(color)) between 1 and 60
 and price_paise<=9007199254740991);
create unique index variant_sku_normalized on public.product_variants(lower(sku));
alter table public.product_images add constraint image_path_valid check(
 object_path ~ ('^'||product_id::text||'/[a-z0-9_-]+[.](webp|png|jpe?g)$')),
 add constraint image_alt_valid check(char_length(trim(alt_text)) between 1 and 200);

-- Deletes are limited to empty records; existing FKs preserve order and inventory history.
grant delete on public.categories,public.products to authenticated;
create policy staff_delete_empty_category on public.categories for delete to authenticated using ((select private.is_admin()));
create policy staff_delete_unpublished_product on public.products for delete to authenticated
 using ((select private.is_admin()) and status in ('draft','archived'));
-- Explicit inventory initialization. The trigger owns only insertion of a zero balance.
create function private.initialize_inventory() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.inventory(variant_id) values(new.id);
 return new;
end $$;
revoke all on function private.initialize_inventory() from public,anon,authenticated;
insert into public.inventory(variant_id)
select id from public.product_variants on conflict(variant_id) do nothing;
create trigger variant_stock after insert on public.product_variants for each row execute function private.initialize_inventory();

grant update(low_stock_threshold) on public.inventory to authenticated;
create policy staff_threshold on public.inventory for update to authenticated
 using ((select private.is_admin())) with check ((select private.is_admin()));

-- Serialize each stock change. Replaying exactly the same request is harmless.
create or replace function private.adjust(v uuid, delta integer, note text, operation uuid)
returns void language plpgsql security definer set search_path='' as $$
declare balance public.inventory%rowtype; previous public.inventory_movements%rowtype;
begin
 if auth.uid() is null or not coalesce(private.is_admin(),false) or delta is null or delta=0
 or operation is null or coalesce(char_length(trim(note)),0) not between 1 and 500
 then raise exception 'Adjustment refused' using errcode='42501'; end if;
 select * into balance from public.inventory where variant_id=v for update;
 if not found then raise exception 'Inventory row missing'; end if;
 select * into previous from public.inventory_movements where operation_key=operation;
 if found then
  if previous.variant_id=v and previous.actor_id=auth.uid() and previous.order_id is null
   and previous.delta_on_hand=delta and previous.delta_reserved=0 and previous.reason=trim(note)
  then return; end if;
  raise exception 'Operation key already used';
 end if;
 if balance.on_hand::bigint+delta not between balance.reserved and 2147483647 then
  raise exception 'Adjustment would violate available stock';
 end if;
 update public.inventory set on_hand=on_hand+delta where id=balance.id;
 insert into public.inventory_movements(variant_id,actor_id,delta_on_hand,delta_reserved,reason,operation_key)
 values(v,auth.uid(),delta,0,trim(note),operation);
end $$;
revoke all on function private.adjust(uuid,integer,text,uuid) from public,anon;
grant execute on function private.adjust(uuid,integer,text,uuid) to authenticated;

-- Lock the relevant category and product while reviewing publication.
-- Require deliberate unpublishing before removing active variants or image links.
create function private.validate_product_publication() returns trigger language plpgsql set search_path='' as $$
declare enabled boolean;
begin
 if new.status='published' then
  select active into enabled from public.categories where id=new.category_id for update;
  if not coalesce(enabled,false) then raise exception 'Choose an active category before publishing'; end if;
  if not exists(select 1 from public.product_variants where product_id=new.id and active)
   then raise exception 'Add an active variant before publishing'; end if;
  if not exists(select 1 from public.product_images i join storage.objects o
    on o.bucket_id='product-images' and o.name=i.object_path where i.product_id=new.id)
   then raise exception 'Upload at least one product image before publishing'; end if;
  if tg_op='INSERT' then new.published_at=now();
  elsif old.status<>'published' then new.published_at=now();
  else new.published_at=old.published_at; end if;
 else new.published_at=null;
 end if;
 return new;
end $$;
revoke all on function private.validate_product_publication() from public,anon,authenticated;
create trigger publish_check before insert or update on public.products for each row execute function private.validate_product_publication();

create function private.prevent_category_disable() returns trigger language plpgsql set search_path='' as $$
begin
 if old.active and not new.active and exists(select 1 from public.products where category_id=old.id and status='published')
 then raise exception 'Unpublish products in this category first'; end if;
 return new;
end $$;
revoke all on function private.prevent_category_disable() from public,anon,authenticated;
create trigger category_visibility before update of active on public.categories for each row execute function private.prevent_category_disable();

create function private.guard_catalog_child() returns trigger language plpgsql set search_path='' as $$
declare parent uuid; parent_status text;
begin
 if tg_op='DELETE' then parent=old.product_id; else parent=new.product_id; end if;
 if tg_op='UPDATE' and new.product_id<>old.product_id then raise exception 'Product association is immutable'; end if;
 select status into parent_status from public.products where id=parent for update;
 if tg_table_name='product_variants' then
  if tg_op='DELETE' and parent_status='published' then raise exception 'Unpublish before removing variants'; end if;
  if tg_op='UPDATE' and parent_status='published' and old.active and not new.active then raise exception 'Unpublish before deactivating a variant'; end if;
 else
  if tg_op='DELETE' and parent_status='published' then raise exception 'Unpublish before removing images'; end if;
  if tg_op='UPDATE' and new.object_path<>old.object_path then raise exception 'Upload replacements under a new path'; end if;
  if tg_op='INSERT' and not exists(select 1 from storage.objects where bucket_id='product-images' and name=new.object_path)
   then raise exception 'Upload the image before attaching its metadata'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function private.guard_catalog_child() from public,anon,authenticated;
create trigger variant_guard before insert or update or delete on public.product_variants for each row execute function private.guard_catalog_child();
create trigger image_guard before insert or update or delete on public.product_images for each row execute function private.guard_catalog_child();
-- Existing staff Storage policies stay in place. Prevent replacing or deleting an attached file.
create policy protect_linked_image_delete on storage.objects as restrictive for delete to authenticated
 using (bucket_id<>'product-images' or not exists(select 1 from public.product_images where object_path=objects.name));
create policy protect_linked_image_update on storage.objects as restrictive for update to authenticated
 using (bucket_id<>'product-images' or not exists(select 1 from public.product_images where object_path=objects.name))
 with check (bucket_id<>'product-images' or not exists(select 1 from public.product_images where object_path=objects.name));

-- One server-side aggregate. RLS applies even if the function is invoked directly.
create function public.store_overview() returns table(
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
 (select count(*) from public.orders where status in ('pending_payment','confirmed','processing')),
 (select coalesce(sum(amount_paise),0)::text from public.payments where status in ('captured','collected')),
 (select coalesce(sum(amount_paise),0)::text from public.refunds where status='succeeded');
end $$;
revoke all on function public.store_overview() from public,anon;
grant execute on function public.store_overview() to authenticated;
commit;
