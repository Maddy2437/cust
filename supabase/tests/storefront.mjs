import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const admin="11111111-1111-4111-8111-111111111111", guest="22222222-2222-4222-8222-222222222222",customer="33333333-3333-4333-8333-333333333333";
const c="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", p="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", v="cccccccc-cccc-4ccc-8ccc-cccccccccccc", op="dddddddd-dddd-4ddd-8ddd-dddddddddddd", img=p+"/front.png";
const run=sql=>db.exec(sql);
const row=async sql=>(await db.query(sql)).rows[0];
const identity=(uid,aal,anon)=>run(`set role authenticated;set test.uid='${uid}';set test.jwt='{"aal":"${aal}","is_anonymous":${anon}}'`);
const deny=async sql=>assert.rejects(run(sql));
await run(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;grant usage on schema auth to anon,authenticated;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select nullif(current_setting('test.jwt',true),'')::jsonb$$;
insert into auth.users values('${admin}'),('${guest}'),('${customer}');
create schema storage;grant usage on schema storage to anon,authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;grant all on storage.objects to anon,authenticated;`);
for(const f of process.argv.slice(2))await run(fs.readFileSync(f,"utf8"));

// Synthetic data is used only inside this disposable local database.
await run(`insert into private.admin_memberships(user_id,active) values('${admin}',true)`);
await identity(admin,'aal2',false);
await run(`
insert into categories(id,slug,name,active) values('${c}','sarees','Sarees',true);
insert into categories(slug,name,active) values('kurtis','Kurtis',true),('hidden','Hidden',false);
insert into products(id,category_id,slug,name,description,status,featured) values('${p}','${c}','cotton-saree','Cotton saree','Description','draft',true);
insert into products(category_id,slug,name,description,status) select id,'silk-kurti','Silk kurti','Description','draft' from categories where slug='kurtis';
insert into products(category_id,slug,name,description,status) values('${c}','draft-saree','Draft saree','Description','draft');
insert into product_variants(product_id,sku,size,color,price_paise,sale_price_paise,active)
select id,'S-R','S','Red',100000,80000,true from products where slug='cotton-saree';
insert into product_variants(product_id,sku,size,color,price_paise,active)
select id,'M-B','M','Blue',120000,true from products where slug='cotton-saree';
insert into product_variants(product_id,sku,size,color,price_paise,active)
select id,'L-G','L','Green',50000,true from products where slug='cotton-saree';
insert into product_variants(product_id,sku,size,color,price_paise,active)
select id,'X-G','XL','Green',100,true from products where slug='cotton-saree';
insert into product_variants(product_id,sku,size,color,price_paise,active)
select id,'K-M','M','Blue',150000,true from products where slug='silk-kurti';
insert into product_variants(product_id,sku,size,color,price_paise,active)
select id,'D-S','S','Red',100,true from products where slug='draft-saree';
insert into storage.objects select 'product-images',id::text||'/front.webp' from products;
insert into product_images(product_id,object_path,alt_text,position)
select id,id::text||'/front.webp','Front',0 from products;
update products set status='published' where slug in ('cotton-saree','silk-kurti');
select adjust_stock(id,case sku when 'S-R' then 15 when 'M-B' then 2 when 'K-M' then 1 when 'D-S' then 10 else 1 end,'Synthetic test',gen_random_uuid()) from product_variants where sku<>'L-G';
`);
await run(`reset role;update inventory set reserved=2 where variant_id=(select id from product_variants where sku='M-B');update product_variants set active=false where sku='X-G' and false;`);
// Retire the fourth variant before publishing again to exercise inactive handling.
await identity(admin,'aal2',false);
await run("update products set status='draft' where slug='cotton-saree';update product_variants set active=false where sku='X-G';update products set status='published' where slug='cotton-saree';");
const query=async sql=>(await db.query(sql)).rows;
await run("reset role;set role anon");
assert.equal((await query("select * from public.storefront_catalog()")).length,2);
assert.deepEqual((await query("select slug from public.storefront_catalog(p_sort=>'price_asc')")).map(x=>x.slug),['cotton-saree','silk-kurti']);
assert.deepEqual((await query("select slug from public.storefront_catalog(p_sort=>'price_desc')")).map(x=>x.slug),['silk-kurti','cotton-saree']);
assert.equal((await query("select * from public.storefront_catalog(p_search=>'COTTON',p_category=>'sarees',p_min_paise=>80000,p_max_paise=>80000,p_size=>'S',p_color=>'Red')"))[0].effective_price_paise,80000);
assert.equal((await query("select * from public.storefront_catalog(p_size=>'M',p_color=>'Red')")).length,0);
assert.equal((await query("select * from public.storefront_catalog(p_category=>'sarees',p_size=>'M')")).length,0);
assert.equal((await query("select * from public.storefront_catalog(p_max_paise=>70000)")).length,0);
assert.equal((await query("select * from public.storefront_catalog(p_featured=>true)")).length,1);
assert.equal((await query("select * from public.storefront_catalog(p_exclude_slug=>'cotton-saree')")).length,1);
assert.equal((await query("select * from public.storefront_catalog(p_limit=>1,p_offset=>1)")).length,1);
assert.equal((await query("select * from public.storefront_catalog(p_search=>'draft')")).length,0);
await deny("select * from public.storefront_catalog(p_limit=>100)");
await deny("select * from public.storefront_catalog(p_min_paise=>5,p_max_paise=>1)");
const vs=await query("select * from public.storefront_variants('cotton-saree')");
assert.equal(vs.length,3);
assert.equal(vs.find(v=>v.sku==='S-R').quantity_limit,10);
assert.equal(vs.find(v=>v.sku==='M-B').quantity_limit,0);
assert.equal(vs.find(v=>v.sku==='L-G').quantity_limit,0);
assert.equal((await query("select * from public.storefront_variants('draft-saree')")).length,0);
assert.deepEqual((await query("select * from public.storefront_options('sarees')")).map(x=>x.value),['Red','S']);
assert.equal((await query("select * from public.categories")).length,2);
assert.equal((await query("select * from storage.objects")).length,2);
assert.equal((await query("select * from public.products")).length,2);
await deny("select * from public.inventory");await deny("select * from public.orders");await deny("select * from public.profiles");
await deny("update public.inventory set on_hand=100");await deny("insert into storage.objects values('product-images','blocked.png')");
await identity(customer,'aal2',false);assert.equal((await query("select * from public.storefront_catalog()")).length,2);
assert.equal((await query("select * from public.inventory")).length,0);
await deny("select public.adjust_stock(gen_random_uuid(),1,'Blocked',gen_random_uuid())");
await identity(admin,'aal2',false);
// Even staff using storefront RPCs cannot receive draft variants.
assert.equal((await query("select * from public.storefront_variants('draft-saree')")).length,0);
await run("update products set status='draft' where slug='cotton-saree'");
await run("reset role;set role anon");
assert.equal((await query("select * from public.storefront_catalog()")).length,1);
assert.equal((await query("select * from storage.objects")).length,1);
console.log("PASS storefront catalog: same-variant filters, sorting, pagination, price, facets, stock limits, draft/inactive/sold-out exclusion, Storage and permission boundaries");
await db.close();
