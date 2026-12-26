/** REAL PostgreSQL 17 process + independent connections. Local disposable fixtures only.
 * Copy to a temp directory with pinned embedded-postgres and pg installed;
 * pass absolute migration paths. Never accepts a remote connection string.
 */
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cloth-checkout-pg-"));
const pg=new EmbeddedPostgres({databaseDir:path.join(dir,"db"),user:"postgres",password:randomUUID(),
 port:55436,persistent:false,autoRehydrateSymlinks:true,postgresFlags:["-c","listen_addresses=127.0.0.1","-c","unix_socket_directories="],onLog:line=>{if(/FATAL|PANIC/.test(line))console.error(line)},onError:console.error});
const clients=[];
const connect=async()=>{const c=pg.getPgClient();await c.connect();clients.push(c);return c;};
const uid=()=>randomUUID();
const a=uid(),b=uid(),guest=uid(),guest2=uid(),category=uid(),product=uid(),v1=uid(),last=uid(),extra=uid(),draft=uid(),dv=uid();
const delivery={recipient:"Local Test Recipient",phone:"9876543210",line1:"Isolated fixture lane",line2:null,landmark:null,city:"Fixture City",region:"Fixture State",postal_code:"422001",country:"IN"};
let checks=0;
const ok=(result,msg)=>{assert.ok(result,msg);checks++};
const reject=async(fn,match)=>{await assert.rejects(fn,match);checks++};
const json=async(c,sql,args=[]) => (await c.query(sql,args)).rows[0]?.result;
const call=(c,name,args=[])=>json(c,`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as result`,args);
const identity=async(c,id,anonymous)=>{await c.query("reset role");await c.query("set role authenticated");await c.query("select set_config('test.uid',$1,false),set_config('test.jwt',$2,false)",[id,JSON.stringify({aal:"aal1",is_anonymous:anonymous})]);};
const change=(c,id,variant,q=1)=>call(c,"shopping_change",["add",id,variant,q]);
const quote=(c,id,addr=null)=>call(c,"checkout_quote",[id,addr]);
const submit=(c,key,digest,id,addr=null)=>call(c,"create_checkout",[key,digest,id,addr]);
const waitLock=async(root,pid)=>{
 for(let i=0;i<100;i++){const x=(await root.query("select wait_event_type from pg_stat_activity where pid=$1",[pid])).rows[0];if(x?.wait_event_type==="Lock")return;await new Promise(r=>setTimeout(r,20));}
 throw Error("Expected second real connection to block on a database lock");
};
try{
 await pg.initialise();await pg.start();const root=await connect(),ca=await connect(),cb=await connect(),cg=await connect(),cg2=await connect();
 const ver=(await root.query("show server_version")).rows[0].server_version;console.log("PostgreSQL server version:",ver);
 await root.query(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;grant usage on schema auth to anon,authenticated;
 create table auth.users(id uuid primary key,is_anonymous boolean not null default false,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select nullif(current_setting('test.jwt',true),'')::jsonb$$;
 create schema storage;grant usage on schema storage to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;grant all on storage.objects to anon,authenticated;`);
 for(const f of process.argv.slice(2)){await root.query(fs.readFileSync(f,"utf8"));}
 await root.query("insert into auth.users values ($1,false,'a@example.test',now()),($2,false,'b@example.test',now()),($3,true,null,null),($4,true,null,null)",[a,b,guest,guest2]);
 await root.query("insert into categories(id,slug,name,active) values($1,'local-fixture','Local fixture',true)",[category]);
 await root.query("insert into products(id,category_id,slug,name,description,status) values($1,$2,'local-product','Local test product','Fixture','draft'),($3,$2,'local-draft','Draft fixture','Fixture','draft')",[product,category,draft]);
 await root.query("insert into product_variants(id,product_id,sku,size,color,price_paise,active) values($1,$2,'LOCAL-A','S','Red',10001,true),($3,$2,'LOCAL-LAST','M','Blue',20000,true),($4,$2,'LOCAL-EXTRA','L','Green',15000,true),($5,$6,'LOCAL-DRAFT','S','Red',13000,true)",[v1,product,last,extra,dv,draft]);
 await root.query("insert into storage.objects values('product-images',$1)",[product+"/front.webp"]);
 await root.query("insert into product_images(product_id,object_path,alt_text,position) values($1,$2,'Local fixture',0)",[product,product+"/front.webp"]);
 await root.query("update products set status='published' where id=$1",[product]);
 await root.query("update inventory set on_hand=case when variant_id=$1 then 1 else 20 end",[last]);
 await identity(ca,a,false);await identity(cb,b,false);await identity(cg,guest,true);await identity(cg2,guest2,true);
 // Address CRUD, ownership, guest restrictions, default invariants.
 let list=await call(ca,"change_address",["save",null,delivery,false]);const aid=list[0].id;ok(list[0].is_default,"first address auto default");
 list=await call(ca,"change_address",["save",null,{...delivery,line1:"Second fixture lane"},true]);const second=list[0].id;ok(list.length===2&&list.filter(x=>x.is_default).length===1&&second!==aid,"default switches");
 list=await call(ca,"change_address",["save",second,{...delivery,landmark:"Local marker"},false]);ok(list[0].landmark==="Local marker"&&list[0].is_default,"edit preserves default");
 list=await call(ca,"change_address",["default",aid,null,false]);ok(list[0].id===aid&&list[0].is_default,"make default");
 list=await call(ca,"change_address",["delete",aid,null,false]);ok(list.length===1&&list[0].id===second&&list[0].is_default,"delete default promotes remaining");
 await reject(()=>call(ca,"change_address",["save",null,{...delivery,postal_code:"000001"},false]),/ADDRESS_PIN_INVALID/);
 await reject(()=>call(ca,"change_address",["save",null,{...delivery,phone:"123"},false]),/ADDRESS_PHONE_INVALID/);
 await reject(()=>call(ca,"change_address",["save",null,{...delivery,line1:" "},false]),/ADDRESS_INVALID/);
 await reject(()=>call(ca,"change_address",["save",null,{...delivery,country:"US"},false]),/ADDRESS_COUNTRY_INVALID/);
 const bid=(await call(cb,"change_address",["save",null,delivery,true]))[0].id;
 ok((await call(cb,"customer_addresses")).length===1,"member B only");
 await reject(()=>call(cb,"change_address",["delete",second,null,false]),/ADDRESS_NOT_FOUND/);
 ok((await cb.query("select * from addresses where id=$1",[second])).rowCount===0,"RLS cross address deny");
 await reject(()=>cb.query("update addresses set line1='changed' where id=$1",[second]),/permission denied/);
 await reject(()=>call(cg,"change_address",["save",null,delivery,false]),/ADDRESS_MEMBER_REQUIRED/);
 await reject(()=>call(cg,"customer_addresses"),/ADDRESS_MEMBER_REQUIRED/);
 await reject(()=>quote(ca,second),/CHECKOUT_EMPTY/);
 await change(ca,product,v1,2);
 await reject(()=>quote(ca,bid),/ADDRESS_NOT_FOUND/);
 let q=await quote(ca,second);ok(q.ready===false&&q.total_paise===null&&q.shipping_paise===null,"unconfigured fail closed");
 await reject(()=>submit(ca,uid(),"a".repeat(64),second),/CHECKOUT_NOT_CONFIGURED/);
 await root.query("insert into store_settings(setting_key,value) values('checkout_configuration',$1)",[{enabled:true,shipping_paise:123,tax_basis_points:750,tax_on_shipping:true,reservation_minutes:15}]);
 q=await quote(ca,second);ok(q.ready&&q.subtotal_paise==="20002"&&q.shipping_paise==="123"&&q.tax_paise==="1509"&&q.total_paise==="21634","exact paise, per-line tax and shipping tax");
 await reject(()=>submit(ca,uid(),"a".repeat(64),second),/CHECKOUT_REVIEW_CHANGED/);
 await reject(()=>ca.query("select create_checkout(p_key=>$1,p_digest=>$2,p_address_id=>$3,p_total=>1)",[uid(),q.digest,second]),/does not exist/);
 await root.query("update product_variants set price_paise=10002 where id=$1",[v1]);
 await reject(()=>submit(ca,uid(),q.digest,second),/CHECKOUT_REVIEW_CHANGED/);
 await root.query("update products set status='draft' where id=$1",[product]);
 await reject(()=>quote(ca,second),/CHECKOUT_CART_CHANGED/);
 await root.query("update products set status='published' where id=$1",[product]);
 await root.query("update cart_items set quantity=11 where variant_id=$1",[v1]);await reject(()=>quote(ca,second),/CHECKOUT_CART_CHANGED/);
 await root.query("update cart_items set quantity=2 where variant_id=$1",[v1]);
 await reject(()=>root.query("delete from product_variants where id=$1",[v1]),/foreign key|Unpublish/);
 await root.query("update inventory set on_hand=1 where variant_id=$1",[v1]);await reject(()=>quote(ca,second),/CHECKOUT_CART_CHANGED/);
 await root.query("update inventory set on_hand=20 where variant_id=$1",[v1]);q=await quote(ca,second);
 // Deliberately inject failure late in a local-only transaction.
 await root.query("create function private.test_abort_movement() returns trigger language plpgsql as $$begin raise exception 'LOCAL_FORCED_ROLLBACK';end$$;create trigger test_abort before insert on inventory_movements for each row execute function private.test_abort_movement()");
 await reject(()=>submit(ca,uid(),q.digest,second),/LOCAL_FORCED_ROLLBACK/);
 const empty=(await root.query("select (select count(*) from orders)::int orders,(select count(*) from inventory_reservations)::int reservations,(select sum(reserved) from inventory)::int reserved,(select count(*) from cart_items)::int cart")).rows[0];
 ok(empty.orders===0&&empty.reservations===0&&empty.reserved===0&&empty.cart===1,"late error rolls back all state");
 await root.query("drop trigger test_abort on inventory_movements;drop function private.test_abort_movement()");
 // Concurrent duplicate submission: first transaction remains open until
 // second independent connection is observed blocked by PostgreSQL.
 const duplicate=await connect();await identity(duplicate,a,false);const key=uid();await ca.query("begin");
 const one=await submit(ca,key,q.digest,second);
 const pending=submit(duplicate,key,q.digest,second);
 await waitLock(root,duplicate.processID);checks++;
 await ca.query("commit");const two=await pending;ok(one.order_number===two.order_number,"actual concurrent replay same receipt");
 ok((await root.query("select count(*)::int n from orders")).rows[0].n===1,"only one order");
 ok((await root.query("select count(*)::int n from inventory_reservations")).rows[0].n===1,"only one hold");
 ok((await root.query("select reserved,on_hand from inventory where variant_id=$1",[v1])).rows[0].reserved===2,"reserved, not consumed");
 ok((await call(ca,"lookup_checkout",[key])).order_number===one.order_number,"recovery by own key");
 ok(await call(cb,"lookup_checkout",[key])===null,"cross replay hidden");
 await reject(()=>submit(ca,key,"b".repeat(64),second),/CHECKOUT_KEY_CONFLICT/);
 const details=await call(ca,"customer_order",[one.order_number]);
 ok(details.status==="pending_payment"&&details.payment_status==="pending"&&details.lines[0].product_id===product&&details.lines[0].unit_price_paise==="10002"&&details.lines[0].size==="S"&&details.history.length===1,"snapshots/status");
 ok((await call(ca,"customer_orders",[25,0])).length===1,"order list");
 ok(await call(cb,"customer_order",[one.order_number])===null,"cross order denied");
 ok((await cb.query("select * from orders where order_number=$1",[one.order_number])).rowCount===0,"RLS raw order deny");
 await root.query("update products set name='Changed catalog name' where id=$1",[product]);
 ok((await call(ca,"customer_order",[one.order_number])).lines[0].name==="Local test product","historical name frozen");
 await reject(()=>root.query("update order_items set name='tampered'"),/ORDER_SNAPSHOT_IMMUTABLE/);
 await reject(()=>root.query("update orders set shipping_paise=0,total_paise=subtotal_paise+tax_paise"),/ORDER_SNAPSHOT_IMMUTABLE/);
 await reject(()=>root.query("update inventory_reservations set status='consumed'"),/PAYMENT_CONSUMPTION_NOT_ENABLED/);
 await reject(()=>call(cb,"cancel_checkout",[one.order_number]),/ORDER_NOT_FOUND/);
 const cancelled=await call(ca,"cancel_checkout",[one.order_number]);ok(cancelled.status==="cancelled","owner cancel");
 await call(ca,"cancel_checkout",[one.order_number]);ok((await root.query("select count(*)::int n from inventory_movements where delta_reserved=-2")).rows[0].n===1,"release once");
 ok((await root.query("select reserved from inventory where variant_id=$1",[v1])).rows[0].reserved===0,"release balance");
 await reject(()=>root.query("update inventory_reservations set status='held' where status='released'"),/RESERVATION_TERMINAL/);
 // Two real customers competing for one unit, both quote before any hold.
 await change(ca,product,last);await change(cb,product,last);
 const qa=await quote(ca,second),qb=await quote(cb,bid);
 await ca.query("begin");const first=await submit(ca,uid(),qa.digest,second);
 const competing=submit(cb,uid(),qb.digest,bid).then(value=>({value}),error=>({error}));
 await waitLock(root,cb.processID);checks++;
 await ca.query("commit");const loser=await competing;
 ok(loser.error?.message.includes("CHECKOUT_CART_CHANGED"),"second customer rejected after row lock");
 const balance=(await root.query("select on_hand,reserved from inventory where variant_id=$1",[last])).rows[0];
 ok(balance.on_hand===1&&balance.reserved===1,"no oversell");
 ok((await root.query("select count(*)::int n from inventory_reservations where variant_id=$1 and status='held'",[last])).rows[0].n===1,"one held last-unit reservation");
 await call(ca,"cancel_checkout",[first.order_number]);
 // Guest checkout uses inline validated address and does not persist a saved address.
 await change(cg,product,extra);await reject(()=>quote(cg,second,delivery),/ADDRESS_INVALID/);
 const gq=await quote(cg,null,delivery);
 const go=await submit(cg,uid(),gq.digest,null,delivery);
 ok((await call(cg,"customer_order",[go.order_number])).address.recipient===delivery.recipient,"guest order recovered in own session");
 ok(await call(cg2,"customer_order",[go.order_number])===null,"cross guest denial");
 ok((await root.query("select count(*)::int n from addresses where user_id=$1",[guest])).rows[0].n===0,"guest PII not saved in addresses");
 ok((await call(cg,"customer_orders",[25,0])).length===1,"guest order history");
 await call(cg,"cancel_checkout",[go.order_number]);
 // Time-expired fixture uses historical timestamps, not tampering with real orders.
 const expired=uid(),ref="LOCAL-EXPIRED-"+uid(),created="2020-01-01T00:00:00Z",end="2020-01-01T00:10:00Z";
 await root.query("insert into orders(id,user_id,order_number,checkout_key,contact,shipping_address,currency,subtotal_paise,discount_paise,shipping_paise,tax_paise,total_paise,status,checkout_digest,reservation_expires_at,created_at) values($1,$2,$3,$4,'{}',$5,'INR',15000,0,0,0,15000,'pending_payment',$6,$7,$8)",[expired,a,ref,uid(),delivery,"c".repeat(64),end,created]);
 await root.query("insert into order_items(order_id,product_id,variant_id,sku,name,size,color,quantity,unit_price_paise,discount_paise,tax_paise) values($1,$2,$3,'LOCAL-EXTRA','Historical local fixture','L','Green',1,15000,0,0)",[expired,product,extra]);
 await root.query("insert into inventory_reservations(order_id,variant_id,quantity,expires_at,created_at,status) values($1,$2,1,$3,$4,'held')",[expired,extra,end,created]);
 await root.query("update inventory set reserved=reserved+1 where variant_id=$1",[extra]);
 await reject(()=>root.query("update inventory_reservations set status='consumed' where order_id=$1",[expired]),/RESERVATION_EXPIRED/);
 ok(await json(root,"select private.expire_checkout_reservations(100) as result")===1,"expire releases");
 ok(await json(root,"select private.expire_checkout_reservations(100) as result")===0,"repeat expiry is no-op");
 ok((await root.query("select status from orders where id=$1",[expired])).rows[0].status==="cancelled","expired order cancelled");
 ok((await root.query("select status from inventory_reservations where order_id=$1",[expired])).rows[0].status==="released","hold released");
 await reject(()=>root.query("update inventory_reservations set status='consumed' where order_id=$1",[expired]),/RESERVATION_TERMINAL/);
 ok((await root.query("select count(*)::int n from payments")).rows[0].n===0,"no payment row");
 // Synthetic future-payment state only in the disposable cluster: a pending
 // attempt must not free stock; a definitive failed attempt should be released.
 await change(cg,product,extra);
 const fq=await quote(cg,null,delivery),fo=await submit(cg,uid(),fq.digest,null,delivery);
 const orderId=(await root.query("select id from orders where order_number=$1",[fo.order_number])).rows[0].id;
 const payment=(await root.query("insert into payments(order_id,attempt_no,method,amount_paise,currency,status) values($1,1,'online',$2,'INR','pending') returning id",[orderId,fo.total_paise])).rows[0].id;
 await reject(()=>call(cg,"cancel_checkout",[fo.order_number]),/ORDER_CANCEL_UNAVAILABLE/);
 ok(await json(root,"select private.expire_checkout_reservations(100) as result")===0,"pending attempt protected");
 await root.query("update payments set status='failed' where id=$1",[payment]);
 ok(await json(root,"select private.expire_checkout_reservations(100) as result")===1,"known failed attempt released");
 ok((await call(cg,"customer_order",[fo.order_number])).payment_status==="failed","failed payment status distinct from cancelled order");
 ok(await json(root,"select private.expire_checkout_reservations(100) as result")===0,"failed attempt release idempotent");
 await identity(cg2,guest2,false);
 await reject(()=>call(cg2,"customer_orders",[]),/CHECKOUT_AUTH_REQUIRED/);
 await identity(cg2,guest2,true);
 ok((await cg2.query("select * from orders where order_number=$1",[go.order_number])).rowCount===0,"cross-guest raw order RLS");

 ok((await root.query("select count(*)::int n from inventory where reserved<0 or reserved>on_hand")).rows[0].n===0,"all inventory bounds");
 await reject(()=>ca.query("select private.expire_checkout_reservations(100)"),/permission denied/);
 await root.query("set role anon");await reject(()=>root.query("select public.customer_order('guess')"),/permission denied/);
 await root.query("reset role");await root.query("set role authenticated");await reject(()=>root.query("select public.customer_orders()"),/CHECKOUT_AUTH_REQUIRED/);
 console.log(`PASS ${checks} assertions, including two observed real PostgreSQL multi-connection lock waits (duplicate checkout and last-unit race).`);
}catch(e){console.error(e??"Local PostgreSQL startup or test failed");process.exitCode=1;}finally{
 for(const c of clients)await c.end().catch(()=>{});
 await pg.stop().catch(()=>{});
 // The embedded package already removes persistent:false cluster; never remove anything else.
 fs.rmSync(dir,{recursive:true,force:true});
}
