-- READ ONLY. Run only after explicit approval and deployment of Day 8.
-- No fixtures, writes, user creation, or payment/provider operations.
select (select count(*) from supabase_migrations.schema_migrations) as migration_count,
       (select count(*) from public.orders) as orders,
       (select count(*) from public.payments) as payments,
       (select count(*) from public.store_settings where setting_key='payment_configuration') as payment_config_records,
       private.payment_config() as payment_flags;
select n.nspname,c.relname,c.relrowsecurity,
       has_table_privilege('authenticated',c.oid,'SELECT') as auth_select,
       has_any_column_privilege('authenticated',c.oid,'UPDATE') as auth_update,
       has_any_column_privilege('authenticated',c.oid,'INSERT') as auth_insert
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where (n.nspname='private' and c.relname='fulfillment_events')
   or (n.nspname='public' and c.relname in ('orders','shipments','order_status_history','order_items','payments','inventory_reservations'));
select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.prosecdef,p.proconfig,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','private') and p.proname in ('admin_order_metrics','admin_orders','admin_order_detail',
 'admin_fulfillment_update','fulfillment_update','fulfillment_actions','fulfillment_allocated','fulfillment_staff',
 'fulfillment_cancel_allowed','fulfillment_shipment','fulfillment_attention','fulfillment_list_row','valid_tracking_url',
 'immutable_fulfillment_history','customer_order','customer_orders','collect_cod','store_overview');
select conrelid::regclass,conname,pg_get_constraintdef(oid) from pg_constraint
where conrelid in ('public.orders'::regclass,'public.shipments'::regclass,'private.fulfillment_events'::regclass) order by conrelid,conname;
select schemaname,tablename,policyname,cmd from pg_policies
where (schemaname='public' and tablename in ('orders','shipments','order_status_history')) or (schemaname='private' and tablename='fulfillment_events');

-- Verify complete fulfillment index and trigger definitions; scheduler is unchanged.
select schemaname,tablename,indexname,indexdef from pg_indexes
where (schemaname='public' and tablename in ('orders','shipments','order_status_history'))
   or (schemaname='private' and tablename='fulfillment_events') order by schemaname,tablename,indexname;
select tgrelid::regclass as relation,tgname,pg_get_triggerdef(oid) as definition
from pg_trigger where not tgisinternal and tgrelid in ('public.orders'::regclass,
 'public.shipments'::regclass,'public.order_status_history'::regclass,'private.fulfillment_events'::regclass)
order by tgrelid,tgname;
select version,name from supabase_migrations.schema_migrations order by version;
select jobname,active,schedule from cron.job where jobname='clothing-checkout-expire';
