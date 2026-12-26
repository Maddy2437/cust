begin;
-- In production Supabase provides pg_cron. Disposable test engines may not.
-- The business configuration is not seeded; enabling checkout requires verified scheduler.
do $$
begin
 if exists(select 1 from pg_available_extensions where name='pg_cron') then
   execute 'create extension if not exists pg_cron with schema pg_catalog';
   perform cron.schedule('clothing-checkout-expire','* * * * *','select private.expire_checkout_reservations(100);');
 else
   raise notice 'pg_cron unavailable: schedule checkout expiry before enabling production checkout';
 end if;
end $$;
commit;
