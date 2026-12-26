begin;
set local role anon;
do $$ begin
 perform id from public.categories limit 1;
 begin perform id from public.orders;raise exception 'unexpected order read';exception when insufficient_privilege then null;end;
 begin insert into storage.objects(bucket_id,name) values('product-images','tests/blocked.png');raise exception 'unexpected upload';exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","aal":"aal1","is_anonymous":true,"role":"authenticated"}';
do $$ begin
 if public.admin_access() or exists(select 1 from public.orders) then raise exception 'unexpected access';end if;
 begin update public.payments set status='captured' where false;raise exception 'unexpected payment grant';exception when insufficient_privilege then null;end;
 begin insert into private.admin_memberships(user_id,active) values(auth.uid(),true);raise exception 'unexpected membership grant';exception when insufficient_privilege then null;end;
 begin insert into storage.objects(bucket_id,name) values('product-images','tests/blocked.png');raise exception 'unexpected guest upload';exception when insufficient_privilege then null;end;
end $$;
select 'passed' as permission_checks;
rollback;
