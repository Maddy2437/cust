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
await db.exec(`create schema storage; grant usage on schema storage to anon,authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;grant all on storage.objects to anon,authenticated;`);
for (const f of process.argv.slice(2))
  await db.exec(fs.readFileSync(f, "utf8"));
await assert.rejects(
  db.exec("insert into inventory(variant_id) values(gen_random_uuid())"),
  { code: "23503" },
);
await assert.rejects(
  db.exec(
    "insert into inventory(variant_id,on_hand) values(gen_random_uuid(),-1)",
  ),
  { code: "23514" },
);

await db.exec(`insert into private.admin_memberships(user_id,active) values('${b}',true);
insert into profiles(user_id,display_name) values ('${a}','a'),('${b}','b');
insert into categories(slug,name,active) values('a','a',true),('b','b',false);
insert into products(category_id,slug,name,description,status,published_at) select id,'a','a','','draft',null from categories where active;
insert into product_variants(product_id,sku,size,color,price_paise,active) select id,'A','M','Red',100,true from products where slug='a';
insert into storage.objects(bucket_id,name) select 'product-images',id::text||'/photo.png' from products where slug='a';
insert into product_images(product_id,object_path,alt_text,position) select id,id::text||'/photo.png','Front',0 from products where slug='a';
update products set status='published' where slug='a';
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
for (const sql of [
  "insert into storage.objects values ('product-images','test/file.png')",
  "insert into private.admin_memberships(user_id,active) values(auth.uid(),true)",
  "update orders set total_paise=0",
  "update inventory set on_hand=12",
  "select public.adjust_stock(gen_random_uuid(),1,'test',gen_random_uuid())",
])
  await assert.rejects(db.exec(sql), (e) =>
    ["42501", "P0001"].includes(e.code),
  );
assert.equal((await db.query("select user_id from orders")).rows[0].user_id, a);
await db.exec(`set test.uid='${b}'`);
assert.equal((await db.query("select user_id from orders")).rows[0].user_id, b);

await assert.rejects(db.exec("update payments set status='captured'"), {
  code: "42501",
});
await assert.rejects(db.exec(`insert into carts(user_id) values('${a}')`), {
  code: "42501",
});
await db.exec(
  `set test.uid='${b}';set test.jwt='{"aal":"aal1","is_anonymous":false}'`,
);
await count("orders", 1);
await db.exec(`set test.jwt='{"aal":"aal2","is_anonymous":false}'`);
await count("orders", 2);
if (process.argv.some(f => f.endsWith("_order_fulfillment.sql"))) {
  await assert.rejects(db.exec("update orders set status='processing'"), {code:"42501"});
  await assert.rejects(db.exec("insert into shipments(order_id,status) select id,'pending' from orders limit 1"), {code:"42501"});
  await db.exec("insert into storage.objects values ('product-images','test/file.png')");
  await count("order_status_history", 0);
} else {
  await db.exec("update orders set status='processing';insert into storage.objects values ('product-images','test/file.png')");
  await count("order_status_history", 2);
}
await count("products", 2);
await db.exec(
  "reset role;update private.admin_memberships set active=false;set role authenticated",
);
await count("orders", 1);
console.log("PASS migration + visitor, guest, member, MFA and revoked admin");
await db.close();
