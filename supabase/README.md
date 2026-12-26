# Shared Supabase infrastructure
Apply migrations only from cust. The functions directory is reserved for later server workflows. Inspect project history and test on an empty local Supabase instance before linking an approved store project. Review the pending migration diff before applying. Never reset a hosted database. This migration assumes Supabase auth.users, auth.uid(), auth.jwt() and built-in platform roles.

For an isolated SQL smoke test, install @electric-sql/pglite@0.6.4 in a disposable directory, copy tests/access.mjs there and run node access.mjs with the absolute migration path as its argument. It simulates Auth functions and roles in memory. Never run the fixture against a hosted database. See [schema](../docs/DATABASE_SCHEMA.md) and [access matrix](../docs/SECURITY.md).
