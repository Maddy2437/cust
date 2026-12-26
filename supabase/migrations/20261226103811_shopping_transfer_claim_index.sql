begin;
-- Index the destination-account foreign key for auth-user lifecycle cleanup.
create index guest_transfers_claimed_by_idx on storefront_internal.guest_transfers(claimed_by);
commit;
