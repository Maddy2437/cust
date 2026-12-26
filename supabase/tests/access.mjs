import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;create schema auth; grant usage on schema auth to authenticated;
create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select current_setting('test.uid',true)::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select current_setting('test.jwt',true)::jsonb$$;
insert into auth.users values ('${a}'),('${b}');`);
await db.exec(fs.readFileSync(process.argv[2], "utf8"));
await db.exec(`insert into private.admin_memberships(user_id,active) values('${b}',true);
insert into profiles(user_id,display_name) values ('${a}','a'),('${b}','b');
insert into categories(slug,name,active) values('a','a',true),('b','b',false);
insert into products(category_id,slug,name,description,status,published_at) select id,'a','a','','published',now() from categories where active;
insert into products(category_id,slug,name,description,status) select id,'b','b','','draft' from categories where active;
insert into orders(user_id,order_number,checkout_key,contact,shipping_address,currency,subtotal_paise,discount_paise,shipping_paise,tax_paise,total_paise,status) select id,id::text,gen_random_uuid(),'{}','{}','INR',100,0,0,0,100,'confirmed' from auth.users;
set role anon;`);
async function count(table, n) {
  assert.equal(
    (await db.query("select count(*) as n from " + table)).rows[0].n,
    n,
  );
}
await count("categories", 1);
await count("products", 1);
await assert.rejects(db.exec("select * from orders"), { code: "42501" });
await db.exec(
  `set role authenticated;set test.uid='${a}';set test.jwt='{"aal":"aal1","is_anonymous":true}'`,
);
await count("orders", 1);
await count("profiles", 1);
await assert.rejects(db.exec("update payments set status='captured'"), {
  code: "42501",
});
await assert.rejects(db.exec(`insert into carts(user_id) values('${b}')`), {
  code: "42501",
});
await db.exec(
  `set test.uid='${b}';set test.jwt='{"aal":"aal1","is_anonymous":false}'`,
);
await count("orders", 1);
await db.exec(`set test.jwt='{"aal":"aal2","is_anonymous":false}'`);
await count("orders", 2);
await count("products", 2);
await db.exec(
  "reset role;update private.admin_memberships set active=false;set role authenticated",
);
await count("orders", 1);
console.log("PASS migration + visitor, guest, member, MFA and revoked admin");
await db.close();
