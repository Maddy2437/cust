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
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cloth-payment-pg-"));
const pg=new EmbeddedPostgres({databaseDir:path.join(dir,"db"),user:"postgres",password:randomUUID(),
 port:55437,persistent:false,autoRehydrateSymlinks:true,postgresFlags:["-c","listen_addresses=127.0.0.1","-c","unix_socket_directories="],onLog:line=>{if(/FATAL|PANIC/.test(line))console.error(line)},onError:console.error});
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
 const svc=await connect(),svc2=await connect();await svc.query("set role service_role");await svc2.query("set role service_role");
 const aid=(await call(ca,"change_address",["save",null,delivery,true]))[0].id;
 const bid=(await call(cb,"change_address",["save",null,delivery,true]))[0].id;
 const payquote=(c,method,id,addr=null)=>call(c,"payment_checkout_quote",[method,id,addr]);
 const create=(c,key,q,method,id,addr=null)=>call(c,"create_payment_checkout",[key,q.digest,method,id,addr]);
 const begin=(c,user,anon,ref,mode="test")=>call(c,"begin_gateway",[user,anon,ref,mode]);
 const attach=(c,user,anon,p,gateway)=>call(c,"attach_gateway",[user,anon,p.receipt,gateway,p.amount_paise,"INR","test"]);
 const event=(c,key,p,po,pay,status,amount=p.amount_paise,currency="INR",user=null,hash="a".repeat(64))=>call(c,"apply_gateway_event",[key,hash,p.receipt,po,pay,amount,currency,status,"test",user]);
 const count=async(sql,args=[])=>Number((await root.query(sql,args)).rows[0].n);
 await root.query("insert into store_settings(setting_key,value) values('checkout_configuration',$1)",[{enabled:true,shipping_paise:123,tax_basis_points:750,tax_on_shipping:true,reservation_minutes:15}]);
 ok((await call(ca,"payment_methods")).online_enabled===false,"default disabled");
 ok((await call(ca,"payment_methods")).cod_enabled===false,"COD flag absent");
 await change(ca,product,v1);
 ok((await payquote(ca,"online",aid)).ready===false,"unconfigured online disabled");
 ok((await payquote(ca,"cod",aid)).ready===false,"unconfigured COD disabled");
 const cfg={online_enabled:true,razorpay_mode:"test",cod_enabled:true,cod_fee_paise:99,cod_min_paise:0,cod_max_paise:200000};
 await root.query("insert into store_settings(setting_key,value) values('payment_configuration',$1)",[cfg]);
 let q=await payquote(ca,"online",aid);
 ok(q.ready&&q.payment_method==="online"&&q.payment_mode==="test"&&q.total_paise==="10883","online exact reviewed amount");
 await reject(()=>create(ca,uid(),{...q,digest:"f".repeat(64)},"online",aid),/CHECKOUT_REVIEW_CHANGED/);
 await reject(()=>create(ca,uid(),q,"cod",aid),/CHECKOUT_REVIEW_CHANGED/);
 const order=await create(ca,uid(),q,"online",aid);
 ok(order.status==="pending_payment","online starts reserved, unpaid");
 await reject(()=>begin(ca,a,false,order.order_number),/permission denied/);
 await reject(()=>begin(svc,b,false,order.order_number),/PAYMENT_ORDER_NOT_FOUND/);
 await reject(()=>begin(svc,guest,true,order.order_number),/PAYMENT_ORDER_NOT_FOUND/);
 await reject(()=>begin(svc,a,true,order.order_number),/PAYMENT_AUTH_REQUIRED/);
 await reject(()=>begin(svc,a,false,order.order_number,"live"),/PAYMENT_DISABLED/);
 await svc.query("begin");const pay=await begin(svc,a,false,order.order_number);ok(pay.action==="create","first creation lease");
 const waiting=begin(svc2,a,false,order.order_number);await waitLock(root,svc2.processID);checks++;
 await svc.query("commit");const retry=await waiting;ok(retry.action==="recover"&&pay.receipt===retry.receipt,"concurrent begin never creates second provider order");
 const po="order_LocalA";await reject(()=>call(svc,"attach_gateway",[a,false,pay.receipt,po,"1","INR","test"]),/PAYMENT_GATEWAY_MISMATCH/);
 ok((await attach(svc,a,false,pay,po)).action==="ready","provider order bound");
 ok((await begin(svc,a,false,order.order_number)).gateway_order_id===po,"duplicate ready same id");
 await reject(()=>call(svc,"gateway_context",[b,false,order.order_number]),/PAYMENT_ORDER_NOT_FOUND/);
 await reject(()=>event(svc,"wh:wrong-amount",pay,po,"pay_Bad","captured","1"),/PAYMENT_GATEWAY_MISMATCH/);
 await reject(()=>event(svc,"wh:wrong-currency",pay,po,"pay_Bad","captured",pay.amount_paise,"USD"),/PAYMENT_GATEWAY_MISMATCH/);
 await reject(()=>event(svc,"wh:wrong-order",pay,"order_Wrong","pay_Bad","captured"),/PAYMENT_GATEWAY_MISMATCH/);
 await reject(()=>event(svc,"wh:wrong-owner",pay,po,"pay_Bad","captured",pay.amount_paise,"INR",b),/PAYMENT_ORDER_NOT_FOUND/);
 await reject(()=>event(ca,"wh:fake",pay,po,"pay_Bad","captured"),/permission denied/);
 ok((await event(svc,"wh:failed",pay,po,"pay_Failed","failed")).status==="failed","failure recorded");
 ok(await json(root,"select private.expire_checkout_reservations(100) as result")===0,"failed attempt keeps live reservation");
 ok((await begin(svc,a,false,order.order_number)).gateway_order_id===po,"retry reuses provider order");
 ok((await event(svc,"wh:oldauth",pay,po,"pay_Failed","authorized")).status==="failed","older authorization does not erase failed attempt");
 ok((await event(svc,"wh:auth",pay,po,"pay_Good","authorized")).status==="authorized","authorized processing");
 ok((await begin(svc,a,false,order.order_number)).action==="processing","cannot reopen checkout during authorization");
 // Force finalization error after payment transition but before commit.
 await root.query("create function private.test_fail_payment() returns trigger language plpgsql as $$begin raise exception 'LOCAL_PAYMENT_ROLLBACK';end$$;create trigger test_fail before insert on inventory_movements for each row execute function private.test_fail_payment()");
 await reject(()=>event(svc,"wh:capture",pay,po,"pay_Good","captured"),/LOCAL_PAYMENT_ROLLBACK/);
 ok(await count("select count(*) n from private.payment_events where event_key='wh:capture'")===0,"failed delivery not acknowledged");
 ok(await count("select count(*) n from payments where gateway_receipt=$1 and status='authorized'",[pay.receipt])===1,"payment rollback");
 await root.query("drop trigger test_fail on inventory_movements;drop function private.test_fail_payment()");
 await svc.query("begin");const cap=await event(svc,"wh:capture",pay,po,"pay_Good","captured");ok(cap.order_status==="confirmed"&&!cap.review_required,"capture confirms");
 const parallel=event(svc2,"wh:duplicateCapture",pay,po,"pay_Good","captured");await waitLock(root,svc2.processID);checks++;await svc.query("commit");ok((await parallel).order_status==="confirmed","concurrent capture idempotent");
 ok((await event(svc,"wh:capture",pay,po,"pay_Good","captured")).result==="duplicate","event ID replay");
 await reject(()=>event(svc,"wh:capture",pay,po,"pay_Good","captured",pay.amount_paise,"INR",null,"b".repeat(64)),/PAYMENT_EVENT_CONFLICT/);
 ok((await event(svc,"wh:failureLate",pay,po,"pay_Failed","failed")).status==="captured","late failure cannot downgrade");
 ok(await count("select count(*) n from inventory_movements m join orders o on o.id=m.order_id where o.order_number=$1 and m.delta_on_hand<0",[order.order_number])===1,"one consumption");
 ok((await call(ca,"customer_order",[order.order_number])).payment_status==="paid","paid visible only after capture");
 await reject(()=>begin(svc,a,false,order.order_number),/PAYMENT_RESERVATION_INVALID/);
 // COD: invalid limits, exact delivery surcharge, and atomic idempotent allocation.
 await change(cb,product,v1);await root.query("update store_settings set value=$1 where setting_key='payment_configuration'",[{...cfg,cod_max_paise:1}]);
 await reject(()=>payquote(cb,"cod",bid),/COD_AMOUNT_INELIGIBLE/);
 await root.query("update store_settings set value=$1 where setting_key='payment_configuration'",[cfg]);const cq=await payquote(cb,"cod",bid);
 ok(cq.ready&&cq.payment_fee_paise==="99"&&cq.total_paise==="10990","exact COD fee and delivery tax");
 const ck=uid(),cod=await create(cb,ck,cq,"cod",bid);
 ok(cod.status==="confirmed","COD confirmed and allocated");
 ok((await create(cb,ck,cq,"cod",bid)).order_number===cod.order_number,"COD replay same order");
 const cd=await call(cb,"customer_order",[cod.order_number]);ok(cd.payment_status==="pending"&&cd.payment_fee_paise==="99"&&cd.shipping_paise==="123","COD unpaid and separate fee");
 ok(await count("select count(*) n from payments p join orders o on o.id=p.order_id where o.order_number=$1 and p.status='pending_collection'",[cod.order_number])===1,"one unpaid COD record");
 await reject(()=>call(cb,"collect_cod",[cod.order_number]),/PAYMENT_STAFF_REQUIRED/);
 await root.query("insert into private.admin_memberships(user_id,active) values($1,true)",[a]);
 await ca.query("select set_config('test.jwt',$1,false)",[JSON.stringify({aal:"aal2",is_anonymous:false})]);
 await reject(()=>call(ca,"collect_cod",[cod.order_number]),/COD_COLLECTION_NOT_ELIGIBLE/);
 const codid=(await root.query("select id from orders where order_number=$1",[cod.order_number])).rows[0].id;
 await root.query("insert into shipments(order_id,status,dispatch_at,delivered_at) values($1,'delivered',now(),now())",[codid]);
 await root.query("update orders set status='delivered' where id=$1",[codid]);
 ok((await call(ca,"collect_cod",[cod.order_number])).status==="collected","MFA staff only after delivery");
 ok((await call(ca,"collect_cod",[cod.order_number])).status==="collected","collection idempotent");
 ok((await call(cb,"customer_order",[cod.order_number])).payment_status==="paid","collected shown paid");
 // Expired orders use historical fixture timestamps in disposable DB; one has
 // provider order attached, another is still in ambiguous create state.
 const lateid=uid(),lateRef="LOCAL-LATE-"+uid(),payid=uid(),receipt=payid.replaceAll("-","");
 const historical="2020-01-01T00:00:00Z",expired="2020-01-01T00:15:00Z";
 await root.query("insert into orders(id,user_id,order_number,checkout_key,contact,shipping_address,currency,subtotal_paise,discount_paise,shipping_paise,tax_paise,total_paise,status,checkout_digest,reservation_expires_at,created_at,payment_method,payment_mode) values($1,$2,$3,$4,'{}',$5,'INR',15000,0,0,0,15000,'pending_payment',$6,$7,$8,'online','test')",[lateid,guest,lateRef,uid(),delivery,"c".repeat(64),expired,historical]);
 await root.query("insert into order_items(order_id,product_id,variant_id,sku,name,size,color,quantity,unit_price_paise,discount_paise,tax_paise) values($1,$2,$3,'LOCAL-EXTRA','Fixture','L','Green',1,15000,0,0)",[lateid,product,extra]);
 await root.query("insert into inventory_reservations(order_id,variant_id,quantity,expires_at,created_at,status) values($1,$2,1,$3,$4,'held')",[lateid,extra,expired,historical]);
 await root.query("update inventory set reserved=reserved+1 where variant_id=$1",[extra]);
 await root.query("insert into payments(id,order_id,attempt_no,method,amount_paise,currency,status,gateway_receipt,gateway_mode,provider_order_id) values($1,$2,1,'online',15000,'INR','pending',$3,'test','order_Late')",[payid,lateid,receipt]);
 await reject(()=>begin(svc,guest,true,lateRef),/PAYMENT_RESERVATION_INVALID/);
 ok(await json(root,"select private.expire_checkout_reservations(100) as result")===1,"abandoned pending gateway expires");
 await root.query("update inventory set on_hand=0 where variant_id=$1",[extra]);
 const late=await event(svc,"wh:late",{receipt,amount_paise:"15000"},"order_Late","pay_Late","captured");
 ok(late.review_required&&late.order_status==="cancelled"&&late.status==="captured","late capture with zero stock flagged, never confirmed");
 ok((await call(cg,"customer_order",[lateRef])).payment_status==="review_required","customer sees review required");
 ok(await call(cg2,"customer_order",[lateRef])===null,"cross guest order hidden");
 ok(await count("select count(*) n from inventory_reservations where order_id=$1 and status='released'",[lateid])===1,"no resurrection");
 ok(await json(root,"select private.expire_checkout_reservations(100) as result")===0,"expiry replay no change");
 // A capture itself can race ahead of the expiry worker. Even if there is
 // fresh stock, it may not resurrect an expired allocation.
 const late2=uid(),lateRef2="LOCAL-LATE-"+uid(),pay2=uid(),receipt2=pay2.replaceAll("-","");
 await root.query("update inventory set on_hand=5 where variant_id=$1",[extra]);
 await root.query("insert into orders(id,user_id,order_number,checkout_key,contact,shipping_address,currency,subtotal_paise,discount_paise,shipping_paise,tax_paise,total_paise,status,checkout_digest,reservation_expires_at,created_at,payment_method,payment_mode) values($1,$2,$3,$4,'{}',$5,'INR',15000,0,0,0,15000,'pending_payment',$6,$7,$8,'online','test')",[late2,guest2,lateRef2,uid(),delivery,"d".repeat(64),expired,historical]);
 await root.query("insert into order_items(order_id,product_id,variant_id,sku,name,size,color,quantity,unit_price_paise,discount_paise,tax_paise) values($1,$2,$3,'LOCAL-EXTRA','Fixture','L','Green',1,15000,0,0)",[late2,product,extra]);
 await root.query("insert into inventory_reservations(order_id,variant_id,quantity,expires_at,created_at,status) values($1,$2,1,$3,$4,'held')",[late2,extra,expired,historical]);
 await root.query("update inventory set reserved=reserved+1 where variant_id=$1",[extra]);
 await root.query("insert into payments(id,order_id,attempt_no,method,amount_paise,currency,status,gateway_receipt,gateway_mode,provider_order_id) values($1,$2,1,'online',15000,'INR','failed',$3,'test','order_Late2')",[pay2,late2,receipt2]);
 const lateBeforeWorker=await event(svc,"wh:late-before-worker",{receipt:receipt2,amount_paise:"15000"},"order_Late2","pay_Late2","captured");
 ok(lateBeforeWorker.review_required&&lateBeforeWorker.order_status==="cancelled","late capture before worker flagged even with stock");
 ok(await count("select count(*) n from inventory_reservations where order_id=$1 and status='released'",[late2])===1,"capture safely released expired hold");
 ok(await count("select count(*) n from inventory where variant_id=$1 and on_hand=5 and reserved=0",[extra])===1,"late capture never consumes fresh stock");
 ok((await event(svc,"wh:unrelated",{receipt:"f".repeat(32),amount_paise:"15000"},"order_Unrelated","pay_Unrelated","captured")).result==="ignored","unknown provider receipt ignored durably");
 ok(await count("select count(*) n from private.payment_events where event_key='wh:unrelated' and event_status='ignored'")===1,"unrelated event recorded once");

 ok(await count("select count(*) n from inventory where on_hand<0 or reserved<0 or reserved>on_hand")===0,"all inventory bounds");
 await reject(()=>ca.query("update payments set status='captured'"),/permission denied/);
 await reject(()=>root.query("set role anon;select public.payment_methods()"),/permission denied/);
 await root.query("reset role");
 console.log(`PASS ${checks} Day 7 PostgreSQL assertions, including observed concurrent creation and confirmation lock waits.`);
}catch(e){console.error(e??"Local PostgreSQL failure");process.exitCode=1;}finally{
 for(const c of clients)await c.end().catch(()=>{});
 await pg.stop().catch(()=>{});
 fs.rmSync(dir,{recursive:true,force:true});
}
