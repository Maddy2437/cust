-- Read-only, actual hosted role privilege checks. No synthetic identities,
-- customers, admin memberships, carts, stock or order records are inserted.
begin;
set local role anon;
do $$
begin
  begin perform public.shopping_state(); raise exception 'FAIL: anonymous shopping read'; exception when insufficient_privilege then null; end;
  begin perform public.shopping_change('clear'); raise exception 'FAIL: anonymous shopping mutation'; exception when insufficient_privilege then null; end;
  begin perform public.prepare_guest_transfer('invalid'); raise exception 'FAIL: anonymous prepare'; exception when insufficient_privilege then null; end;
  begin perform public.claim_guest_transfer(null); raise exception 'FAIL: anonymous claim'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
-- No JWT identity is supplied, deliberately.
do $$
begin
  if auth.uid() is not null then raise exception 'Unexpected identity; stop'; end if;
  begin perform public.shopping_state(); raise exception 'FAIL: identity-free shopping read'; exception when insufficient_privilege then null; end;
  begin perform public.shopping_change('clear'); raise exception 'FAIL: identity-free shopping mutation'; exception when insufficient_privilege then null; end;
  begin perform public.prepare_guest_transfer('invalid'); raise exception 'FAIL: identity-free prepare'; exception when insufficient_privilege then null; end;
  begin perform public.claim_guest_transfer(null); raise exception 'FAIL: identity-free claim'; exception when insufficient_privilege then null; end;
  if has_table_privilege('authenticated','public.cart_items','INSERT,UPDATE,DELETE') then raise exception 'FAIL: raw cart write'; end if;
  if has_table_privilege('authenticated','public.wishlist_items','INSERT,UPDATE,DELETE') then raise exception 'FAIL: raw wishlist write'; end if;
  if has_table_privilege('authenticated','storefront_internal.guest_transfers','SELECT,INSERT,UPDATE,DELETE') then raise exception 'FAIL: raw transfer access'; end if;
end $$;
reset role;
select 'PASS: anonymous and identity-free operations denied; direct item writes and transfer-table access denied' as result;
rollback;
