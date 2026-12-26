-- Read-only hosted acceptance on verified clothing-store-prod only.
-- No users, orders, credentials, or transactions created.
select private.payment_config() as payment_flags;
select (select count(*) from public.store_settings where setting_key='payment_configuration') as configuration_rows,
       (select count(*) from public.orders) as orders,
       (select count(*) from public.payments) as payments,
       (select count(*) from public.inventory_reservations) as reservations,
       (select count(*) from private.payment_events) as events;
select n.nspname as schema_name,c.relname,c.relrowsecurity as rls_enabled,
       has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') as anon_access,
       has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') as authenticated_access
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where (n.nspname='private' and c.relname='payment_events')
   or (n.nspname='public' and c.relname in ('orders','payments','inventory_reservations','order_items'));
select n.nspname as schema_name,p.proname,pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer,p.proconfig,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','private') and p.proname in
 ('payment_methods','payment_checkout_quote','create_payment_checkout','collect_cod','begin_gateway',
  'gateway_context','attach_gateway','apply_gateway_event','payment_config','payment_checkout_review',
  'payment_holds_valid','finalize_payment_inventory','payment_actor','gateway_receipt')
order by schema_name,proname;
