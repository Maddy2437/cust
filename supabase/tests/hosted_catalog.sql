-- Run only against the verified clothing-store-prod project. No accounts or rows are created.
begin;
set local role anon;
do $$ begin
 begin perform * from public.store_overview();raise exception 'unexpected overview access';exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","aal":"aal1","is_anonymous":true,"role":"authenticated"}';
do $$ begin
 if public.admin_access() then raise exception 'unexpected guest staff access'; end if;
 begin perform * from public.store_overview();raise exception 'unexpected overview access';exception when insufficient_privilege then null;end;
 begin perform public.adjust_stock('22222222-2222-4222-8222-222222222222',1,'Denied','33333333-3333-4333-8333-333333333333');raise exception 'unexpected stock access';exception when insufficient_privilege then null;end;
 begin insert into public.categories(name,slug) values('Denied','denied');raise exception 'unexpected category access';exception when insufficient_privilege then null;end;
 begin update public.inventory set on_hand=1 where false;raise exception 'unexpected direct stock grant';exception when insufficient_privilege then null;end;
 begin insert into storage.objects(bucket_id,name) values('product-images','tests/blocked.webp');raise exception 'unexpected storage access';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","aal":"aal2","is_anonymous":false,"role":"authenticated"}';
do $$ begin
 if public.admin_access() then raise exception 'unexpected unprovisioned staff access';end if;
 begin perform * from public.store_overview();raise exception 'unexpected overview access';exception when insufficient_privilege then null;end;
 begin perform public.adjust_stock('22222222-2222-4222-8222-222222222222',1,'Denied','33333333-3333-4333-8333-333333333333');raise exception 'unexpected stock access';exception when insufficient_privilege then null;end;
end $$;
select 'PASS: anon, guest, unprovisioned AAL2 access and direct stock write denied' as day3_hosted;
rollback;
