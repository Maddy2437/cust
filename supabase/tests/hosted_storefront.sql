begin;
set local role anon;
do $$ begin
 perform * from public.storefront_catalog();
 perform * from public.storefront_options();
 if exists(select 1 from public.storefront_variants('day4-nonexistent')) then raise exception 'unexpected variant';end if;
 perform id from public.categories;
 perform id from public.products;
 begin perform id from public.orders;raise exception 'unexpected order grant';exception when insufficient_privilege then null;end;
 begin perform id from public.profiles;raise exception 'unexpected profile grant';exception when insufficient_privilege then null;end;
 begin perform id from public.inventory;raise exception 'unexpected raw inventory grant';exception when insufficient_privilege then null;end;
 begin update public.inventory set on_hand=1 where false;raise exception 'unexpected stock write grant';exception when insufficient_privilege then null;end;
 begin insert into storage.objects(bucket_id,name) values('product-images','day4/blocked.webp');raise exception 'unexpected upload grant';exception when insufficient_privilege then null;end;
 begin perform * from public.storefront_catalog(p_limit=>26);raise exception 'unexpected limit';exception when invalid_parameter_value then null;end;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","aal":"aal2","is_anonymous":false,"role":"authenticated"}';
do $$ begin
 if public.admin_access() then raise exception 'unexpected admin';end if;
 if exists(select 1 from public.inventory) or exists(select 1 from public.orders) or exists(select 1 from public.profiles) then raise exception 'unexpected private rows';end if;
 begin perform public.adjust_stock('22222222-2222-4222-8222-222222222222',1,'Denied','33333333-3333-4333-8333-333333333333');raise exception 'unexpected adjustment';exception when insufficient_privilege then null;end;
 begin insert into storage.objects(bucket_id,name) values('product-images','day4/blocked.webp');raise exception 'unexpected upload grant';exception when insufficient_privilege then null;end;
end $$;
select 'PASS anon browsing RPC, private grants, input bounds and unprovisioned AAL2' as storefront;
rollback;
