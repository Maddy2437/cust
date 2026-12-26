-- Read-only/rollback role tests. No identity or business records created.
begin;
set local role anon;
do $$ begin
 if has_function_privilege(current_user,'public.checkout_quote(uuid,jsonb)','EXECUTE')
 or has_function_privilege(current_user,'public.create_checkout(uuid,text,uuid,jsonb)','EXECUTE')
 or has_function_privilege(current_user,'public.customer_order(text)','EXECUTE')
 or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='expire_checkout_reservations' and has_function_privilege(current_user,p.oid,'EXECUTE'))
 then raise exception 'Anonymous API privilege regression'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
 if has_table_privilege(current_user,'public.addresses','INSERT,UPDATE,DELETE')
 or has_table_privilege(current_user,'public.orders','INSERT,DELETE')
 or has_table_privilege(current_user,'public.order_items','INSERT,UPDATE,DELETE')
 or has_table_privilege(current_user,'public.inventory_reservations','INSERT,UPDATE,DELETE')
 or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='expire_checkout_reservations' and has_function_privilege(current_user,p.oid,'EXECUTE'))
 then raise exception 'Browser write privilege regression'; end if;
 begin perform public.customer_addresses(); raise exception 'Missing address auth check'; exception when insufficient_privilege then null; end;
 begin perform public.customer_orders(); raise exception 'Missing order auth check'; exception when insufficient_privilege then null; end;
 begin perform public.checkout_quote(); raise exception 'Missing checkout auth check'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'PASS anonymous and authenticated-without-JWT boundaries' result;
rollback;
