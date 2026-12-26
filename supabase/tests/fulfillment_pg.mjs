/** Real disposable PostgreSQL 17. No hosted access, provider calls, or hosted fixtures.
 * Pass absolute paths to all eleven migration files in timestamp order.
 */
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cloth-fulfillment-pg-"));
const pg=new EmbeddedPostgres({databaseDir:path.join(dir,"db"),user:"postgres",password:uid(),port:55438,persistent:false,autoRehydrateSymlinks:true,postgresFlags:["-c","listen_addresses=127.0.0.1","-c","unix_socket_directories="],onLog:line=>{if(/FATAL|PANIC/.test(line))console.error(line)},onError:console.error});
const clients=[];
const connect=async()=>{const c=pg.getPgClient();await c.connect();clients.push(c);return c};
const a=uid(),b=uid(),guest=uid(),otherGuest=uid(),staff=uid(),staff2=uid(),category=uid(),product=uid(),variant=uid();
const delivery={recipient:"Local Fixture Recipient",phone:"9876543210",line1:"Isolated fixture lane",line2:null,landmark:null,city:"Fixture City",region:"Fixture State",postal_code:"422001",country:"IN"};
let checks=0;
const ok=(x,msg)=>{assert.ok(x,msg);checks++};
const deny=async(fn,pattern)=>{await assert.rejects(fn,pattern);checks++};
const sql=async(c,s,args=[]) => (await c.query(s,args)).rows;
const call=async(c,n,args=[]) => (await sql(c,`select public.${n}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as r`,args))[0].r;
const identity=async(c,id,anon,aal="aal1")=>{await c.query("reset role;set role authenticated");await c.query("select set_config('test.uid',$1,false),set_config('test.jwt',$2,false)",[id,JSON.stringify({aal,is_anonymous:anon})])};
const waitLock=async(root,pid)=>{for(let i=0;i<100;i++){if((await sql(root,"select wait_event_type from pg_stat_activity where pid=$1",[pid]))[0]?.wait_event_type==="Lock")return;await new Promise(r=>setTimeout(r,20));}throw Error("Expected actual second connection lock wait");};
try {
 await pg.initialise();await pg.start();const root=await connect(),ca=await connect(),cb=await connect(),cg=await connect(),cg2=await connect(),cs=await connect(),cs2=await connect(),svc=await connect(),visitor=await connect();
 console.log("PostgreSQL server version:",(await sql(root,"show server_version"))[0].server_version);
 await root.query(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;grant usage on schema auth to anon,authenticated;
 create table auth.users(id uuid primary key,is_anonymous boolean not null default false,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select nullif(current_setting('test.jwt',true),'')::jsonb$$;
 create schema storage;grant usage on schema storage to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;grant all on storage.objects to anon,authenticated;`);
 const migrations=process.argv.slice(2);assert.equal(migrations.length,11);assert.match(migrations.at(-1),/order_fulfillment[.]sql$/);
 // Apply Day 1–7 then populate through actual checkout/payment routines.
 for(const f of migrations.slice(0,-1))await root.query(fs.readFileSync(f,"utf8"));
 const hostedDefinition="CREATE OR REPLACE FUNCTION private.is_admin()\n RETURNS boolean\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\n select auth.uid() is not null and auth.jwt()->>'aal'='aal2' and auth.jwt()->>'is_anonymous'='false'\n and exists(select 1 from private.admin_memberships where user_id=auth.uid() and active)\n$function$\n";
 ok((await sql(root,"select pg_get_functiondef('private.is_admin()'::regprocedure) as definition"))[0].definition===hostedDefinition,"exact deployed authorization definition");
 for(const [u,anon] of [[a,false],[b,false],[guest,true],[otherGuest,true],[staff,false],[staff2,false]])await root.query("insert into auth.users values($1,$2,$3,case when $2 then null else now() end)",[u,anon,anon?null:u+"@example.test"]);
 await root.query("insert into private.admin_memberships(user_id,active) values($1,true),($2,true)",[staff,staff2]);
 await root.query("insert into categories(id,slug,name,active) values($1,'local','Local fixture',true)",[category]);
 await root.query("insert into products(id,category_id,slug,name,description,status) values($1,$2,'local','Original fixture product','Fixture','draft')",[product,category]);
 await root.query("insert into product_variants(id,product_id,sku,size,color,price_paise,active) values($1,$2,'LOCAL-S','S','Red',10001,true)",[variant,product]);
 await root.query("insert into storage.objects values('product-images',$1)",[product+"/front.webp"]);
 await root.query("insert into product_images(product_id,object_path,alt_text,position) values($1,$2,'Fixture',0)",[product,product+"/front.webp"]);
 await root.query("update products set status='published' where id=$1",[product]);
 await root.query("update inventory set on_hand=20 where variant_id=$1",[variant]);
 await identity(ca,a,false);await identity(cb,b,false);await identity(cg,guest,true);await identity(cg2,otherGuest,true);await identity(cs,staff,false,"aal2");await identity(cs2,staff2,false,"aal2");
 await svc.query("set role service_role");await visitor.query("set role anon");
 const aid=(await call(ca,"change_address",["save",null,delivery,true]))[0].id;
 const bid=(await call(cb,"change_address",["save",null,{...delivery,recipient:"Other Local Recipient"},true]))[0].id;
 const config={online_enabled:true,razorpay_mode:"test",cod_enabled:true,cod_fee_paise:99,cod_min_paise:0,cod_max_paise:200000};
 await root.query("insert into store_settings(setting_key,value) values('checkout_configuration',$1),('payment_configuration',$2)",[{enabled:true,shipping_paise:123,tax_basis_points:750,tax_on_shipping:true,reservation_minutes:15},config]);
 async function make(c,method,addr,guestAddr=null){
   await call(c,"shopping_change",["add",product,variant,1]);
   const q=await call(c,"payment_checkout_quote",[method,addr,guestAddr]);
   const o=await call(c,"create_payment_checkout",[uid(),q.digest,method,addr,guestAddr]);
   return {...o,id:(await sql(root,"select id from orders where order_number=$1",[o.order_number]))[0].id};
 }
 const online=await make(ca,"online",aid); const cod=await make(cb,"cod",bid);
 const guestOrder=await make(cg,"cod",null,delivery);const unpaid=await make(ca,"online",aid);const pendingWithAttempt=await make(cb,"online",bid);
 const gateway=await call(svc,"begin_gateway",[a,false,online.order_number,"test"]);
 await call(svc,"attach_gateway",[a,false,gateway.receipt,"order_Fixture",gateway.amount_paise,"INR","test"]);
 await call(svc,"apply_gateway_event",["wh:local-capture","a".repeat(64),gateway.receipt,"order_Fixture","pay_Fixture",gateway.amount_paise,"INR","captured","test",null]);
 await call(svc,"begin_gateway",[b,false,pendingWithAttempt.order_number,"test"]);
 // Disable fixtures before applying migration. These are existing paid/allocated orders.
 await root.query("delete from store_settings where setting_key='payment_configuration'");
 // Snapshot all existing application function definitions and RLS policy definitions.
 const appFunctions=()=>sql(root,`select n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,
 pg_get_functiondef(p.oid) as definition, p.proacl::text as acl
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname in ('public','private') and p.prokind='f' order by 1`);
 const policies=()=>sql(root,`select schemaname,tablename,policyname,cmd,roles,qual,with_check from pg_policies
 where schemaname in ('public','private','storage') order by 1,2,3`);
 const oldFunctions=await appFunctions(),oldPolicies=await policies();
 const pre=await sql(root,"select id,contact,shipping_address,subtotal_paise,total_paise,status from orders order by id");
 const originalLedger=await sql(root,"select count(*)::int n from order_status_history");
 const payBefore=await sql(root,"select id,status,amount_paise from payments order by id");
 const stockBefore=await sql(root,"select on_hand,reserved from inventory where variant_id=$1",[variant]);
 // Model actual hosted public function default grants at Day 8 deployment.
 await root.query("alter default privileges in schema public grant execute on functions to anon,authenticated,service_role");
 await root.query(fs.readFileSync(migrations.at(-1),"utf8"));
 const currentFunctions=new Map((await appFunctions()).map(x=>[x.name,x]));
 const changes=oldFunctions.filter(x=>JSON.stringify(x)!==JSON.stringify(currentFunctions.get(x.name))).map(x=>x.name);
 ok(JSON.stringify(changes)===JSON.stringify(['private.customer_order(p_number text)','private.customer_orders(p_limit integer, p_offset integer)','public.store_overview()']),"only three legacy functions changed");
 ok(JSON.stringify(oldPolicies.filter(x=>!['staff_progress','staff_ship','staff_track'].includes(x.policyname)))===JSON.stringify(await policies()),"only three obsolete write policies removed");
 const acl=await sql(root,`select n.nspname||'.'||p.proname as name,p.prosecdef as definer,p.proconfig as config,
 has_function_privilege('anon',p.oid,'execute') as anon,has_function_privilege('authenticated',p.oid,'execute') as authenticated,
 has_function_privilege('service_role',p.oid,'execute') as service
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname='public' and p.proname in ('admin_order_metrics','admin_orders','admin_order_detail','admin_fulfillment_update'))
 or (n.nspname='private' and p.proname in ('admin_order_metrics','admin_orders','admin_order_detail','fulfillment_update'))`);
 ok(acl.length===8&&acl.every(x=>!x.anon&&x.authenticated&&!x.service),"explicit ACLs override hosted defaults");
 ok(acl.every(x=>x.config.includes('search_path=""')&&x.definer===x.name.startsWith('private.')),"all new entrypoints use fixed empty paths and only private definers");
 const ledgerACL=await sql(root,`select relrowsecurity as rls, (select count(*) from pg_policy where polrelid=c.oid)::int as policies,
 not exists(select 1 from unnest(array['anon','authenticated','service_role']) r
 where has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) as denied
 from pg_class c where c.oid='private.fulfillment_events'::regclass`);
 ok(ledgerACL[0].rls&&ledgerACL[0].policies===0&&ledgerACL[0].denied,"private event default deny for all API roles");
 ok(JSON.stringify(pre)===JSON.stringify(await sql(root,"select id,contact,shipping_address,subtotal_paise,total_paise,status from orders order by id")),"migration no business changes");
 ok(originalLedger[0].n===(await sql(root,"select count(*)::int n from order_status_history"))[0].n,"history preserved");
 ok(JSON.stringify(payBefore)===JSON.stringify(await sql(root,"select id,status,amount_paise from payments order by id")),"payment rows unchanged");
 ok(JSON.stringify(stockBefore)===JSON.stringify(await sql(root,"select on_hand,reserved from inventory where variant_id=$1",[variant])),"inventory unchanged");
 ok((await call(ca,"payment_methods")).online_enabled===false&&(await call(ca,"payment_methods")).cod_enabled===false,"both methods disabled");
 const detail=(c,id)=>call(c,"admin_order_detail",[id]);
 const request=(d,action,payload={},key=uid())=>[d.id,key,d.version,d.updated_at,action,payload];
 const update=(c,req)=>call(c,"admin_fulfillment_update",req);

 const authMatrixStart=checks;
 const statusBefore=await detail(cs,online.id);
 const names=[['admin_order_metrics',[]],['admin_orders',[{},20,0]],['admin_order_detail',[online.id]],['admin_fulfillment_update',request(statusBefore,'process')]];
 const direct=(c,schema,name,args)=>sql(c,`select ${schema}.${schema==='private'&&name==='admin_fulfillment_update'?'fulfillment_update':name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as r`,args);
 // All requested identities tested against all four RPCs plus their direct checked private counterparts.
 const none=await connect(), guestAal2=await connect(), revoked=await connect(), memberAal2=await connect();
 await none.query("set role authenticated"); // authenticated DB role, but no JWT identity.
 await identity(guestAal2,guest,true,"aal2");
 await identity(memberAal2,a,false,"aal2");
 await identity(revoked,staff2,false,"aal2");
 await root.query("update private.admin_memberships set active=false where user_id=$1",[staff2]);
 // Confirm identity was legitimately established before rejecting revocation later.
 await identity(cs2,staff,false,"aal1");
 const cases=[
 ['unauthenticated',visitor,/permission denied/],
 ['missing JWT identity',none,/FULFILLMENT_STAFF_REQUIRED/],
 ['anonymous AAL1',cg,/FULFILLMENT_STAFF_REQUIRED/],
 ['anonymous AAL2',guestAal2,/FULFILLMENT_STAFF_REQUIRED/],
 ['customer AAL1',ca,/FULFILLMENT_STAFF_REQUIRED/],
 ['customer AAL2',memberAal2,/FULFILLMENT_STAFF_REQUIRED/],
 ['admin AAL1',cs2,/FULFILLMENT_STAFF_REQUIRED/],
 ['revoked admin AAL2',revoked,/FULFILLMENT_STAFF_REQUIRED/],
 ['service role',svc,/permission denied/]
 ];
 for(const [label,c,expected] of cases){
  for(const schema of ['public','private'])for(const [name,args] of names)
   await deny(()=>direct(c,schema,name,args),expected);
  console.log('AUTH MATRIX',label,'DENIED 8/8');
 }
 // Positive AAL2 read and actual valid transition via both endpoints: rollback test-only write.
 for(const schema of ['public','private']){
   for(const [name,args] of names.slice(0,3)){
     const [result]=await direct(cs,schema,name,args);ok(result.r!==null,"AAL2 read "+schema+" "+name);
   }
   await cs.query("begin");
   try {const [result]=await direct(cs,schema,names[3][0],names[3][1]);ok(result.r.status==="processing","AAL2 authorized actual transition "+schema);}
   finally{await cs.query("rollback");}
 }
 console.log('AUTH MATRIX active administrator AAL2 ALLOWED 8/8');
 // No client may write directly to authoritative order, shipment, item, history, inventory, payment or membership tables.
 for(const role of ['anon','authenticated']){
   const result=await sql(root,`select c.relname,not(has_any_column_privilege($1,c.oid,'INSERT') or has_any_column_privilege($1,c.oid,'UPDATE') or has_table_privilege($1,c.oid,'DELETE,TRUNCATE')) as denied
     from pg_class c join pg_namespace n on n.oid=c.relnamespace where (n.nspname='public' and c.relname in ('orders','shipments','order_items','order_status_history','payments','inventory_reservations')) or (n.nspname='private' and c.relname='admin_memberships')`,[role]);
   ok(result.length===7&&result.every(x=>x.denied),"no direct writes by "+role);
 }
 const funcs=await sql(root,`select p.proname,not(has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('service_role',p.oid,'execute')) denied from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname in ('immutable_fulfillment_history','fulfillment_staff','fulfillment_allocated','fulfillment_cancel_allowed','fulfillment_actions','fulfillment_shipment','fulfillment_attention','fulfillment_list_row')`);
 ok(funcs.length===8&&funcs.every(x=>x.denied),"internal helper functions inaccessible to API roles");
 console.log('AUTH MATRIX additional assertions:',checks-authMatrixStart);
 await root.query("update private.admin_memberships set active=true where user_id=$1",[staff2]);
 await identity(cs2,staff2,false,"aal2");

 const step=async(id,action,payload={})=>update(cs,request(await detail(cs,id),action,payload));
 const m=await call(cs,"admin_order_metrics");ok(m.total===5&&m.new===2&&m.confirmed===3&&m.delivered===0,"real dashboard metrics");
 let list=await call(cs,"admin_orders",[{sort:"newest"},2,0]);ok(list.count===5&&list.rows.length===2,"correct pagination");
 let next=await call(cs,"admin_orders",[{sort:"newest"},2,2]);ok(next.rows.every(x=>!list.rows.some(y=>x.id===y.id)),"stable page");
 ok((await call(cs,"admin_orders",[{search:"Other Local",method:"cod",status:"confirmed"},20,0])).count===1,"literal customer search and filters");
 ok((await call(cs,"admin_orders",[{search:online.order_number},20,0])).rows[0].id===online.id,"order search");
 ok((await call(cs,"admin_orders",[{search:"%' OR 1=1 --"},20,0])).count===0,"search literal");
 ok((await call(cs,"admin_orders",[{payment:"paid",sort:"highest"},20,0])).rows[0].id===online.id,"payment filter");
 ok((await call(cs,"admin_orders",[{delivery:"pending"},20,0])).count===5,"delivery filter");
 const today=(await sql(root,"select (now() at time zone 'Asia/Kolkata')::date::text d"))[0].d;
 ok((await call(cs,"admin_orders",[{from:today,to:today},20,0])).count===5,"inclusive IST dates");
 await deny(()=>call(cs,"admin_orders",[{sort:"invalid"},20,0]),/FULFILLMENT_FILTER_INVALID/);
 await deny(()=>call(cs,"admin_orders",[{},51,0]),/FULFILLMENT_FILTER_INVALID/);
 await deny(()=>call(cs,"admin_orders",[{from:"2026-02-01",to:"2026-01-01"},20,0]),/FULFILLMENT_FILTER_INVALID/);
 for(const filters of [{attention:"yes"},{search:123},{status:["confirmed"]},{from:"infinity"},{from:"tomorrow"},{from:"2026-02-31"},{to:"2026-01-99"}])
  await deny(()=>call(cs,"admin_orders",[filters,20,0]),/FULFILLMENT_FILTER_INVALID/);
 await deny(()=>call(svc,"admin_order_metrics"),/permission denied/);
 ok(await detail(cs,uid())===null,"unknown order no detail");
 await deny(()=>call(visitor,"admin_order_metrics"),/permission denied/);
 for(const c of [ca,cg,cg2]){
  await deny(()=>call(c,"admin_order_metrics"),/FULFILLMENT_STAFF_REQUIRED/);
  await deny(()=>detail(c,online.id),/FULFILLMENT_STAFF_REQUIRED/);
 }
 await identity(cs2,staff2,false,"aal1");await deny(()=>detail(cs2,online.id),/FULFILLMENT_STAFF_REQUIRED/);
 await identity(cs2,staff2,false,"aal2");
 let d=await detail(cs,online.id);
 ok(d.lines[0].name==="Original fixture product"&&d.lines[0].unit_price_paise==="10001"&&d.lines[0].image_path===product+"/front.webp","immutable purchase details plus current image");
 await root.query("update product_variants set price_paise=99999 where id=$1",[variant]);
 ok((await detail(cs,online.id)).lines[0].unit_price_paise==="10001","does not replace historical price");
 ok(d.allowed_actions.join(",")==="process","only next processing step");
 await deny(()=>update(cb,request(d,"process")),/FULFILLMENT_STAFF_REQUIRED/);
 await deny(()=>update(cg,request(d,"process")),/FULFILLMENT_STAFF_REQUIRED/);
 await deny(()=>update(cs,request(d,"dispatch",{})),/FULFILLMENT_TRANSITION_INVALID/);
 await deny(()=>cs.query("update orders set status='processing' where id=$1",[online.id]),/permission denied/);
 await deny(()=>cs.query("insert into shipments(order_id,status) values($1,'pending')",[online.id]),/permission denied/);
 await deny(()=>cs.query("update shipments set status='delivered'"),/permission denied/);
 await deny(()=>cs.query("update payments set status='captured'"),/permission denied/);
 await deny(()=>cs.query("select * from private.fulfillment_events"),/permission denied/);
 for(const c of [visitor,ca,cg,cs,svc]){
  await deny(()=>c.query("update private.fulfillment_events set version=99"),/permission denied/);
  await deny(()=>c.query("delete from private.fulfillment_events"),/permission denied/);
 }
 const req=request(d,"process");
 await cs.query("begin");const first=await update(cs,req);ok(first.status==="processing"&&first.version===1,"processing committed logically");
 // Same actor in independent connection: exact replay waits then returns same result.
 await identity(cs2,staff,false,"aal2");
 const replay=update(cs2,req);await waitLock(root,cs2.processID);checks++;
 await cs.query("commit");ok(JSON.stringify(await replay)===JSON.stringify(first),"concurrent replay idempotent");
 await deny(()=>update(cs,request(d,"process")),/FULFILLMENT_STALE/);
 await deny(()=>update(cs,[...req.slice(0,5),{note:"changed"}]),/FULFILLMENT_KEY_CONFLICT/);
 await identity(cs2,staff2,false,"aal2");
 await deny(()=>update(cs2,req),/FULFILLMENT_KEY_CONFLICT/);
 d=await detail(cs,online.id);ok(d.audit.length===1&&d.audit[0].actor_id===staff&&d.history.filter(h=>h.status==="processing").length===1,"one immutable audit/history event");
 // Competing staff actions on same version. Winner commits; loser stale.
 const pack=request(d,"pack"),conflict=request(d,"pack");
 await cs.query("begin");ok((await update(cs,pack)).status==="packed","pack");
 const other=update(cs2,conflict).then(x=>({x}),e=>({e}));await waitLock(root,cs2.processID);checks++;
 await cs.query("commit");ok((await other).e?.message==="FULFILLMENT_STALE","conflicting staff request rejected");
 d=await detail(cs,online.id);ok(d.shipment.status==="ready"&&d.audit.length===2,"pack creates exactly one ready shipment");
 await deny(()=>step(online.id,"dispatch",{courier:"",awb:"",dispatch_date:today}),/FULFILLMENT_TRACKING_REQUIRED/);
 for(const url of ["javascript:alert(1)","http://courier.example.test","https://u:p@courier.example.test/track","https://courier.example.test\\evil","https://courier.example.test/ bad","https:example.test","https:///courier.example.test","https://courier.example.test:65536","https://courier.example.test:0","https://999.999.999.999","https://"+ "x".repeat(64)+".example.test"])await deny(()=>step(online.id,"details",{tracking_url:url}),/FULFILLMENT_INVALID/);
 await deny(()=>step(online.id,"details",{courier:"x".repeat(101)}),/FULFILLMENT_INVALID/);
 await deny(()=>step(online.id,"dispatch",{courier:"Fixture courier",awb:"LOCAL-AWB",dispatch_date:"2999-01-01"}),/FULFILLMENT_INVALID/);
 await deny(()=>step(online.id,"dispatch",{courier:"Fixture courier",awb:"LOCAL-AWB",dispatch_date:today,estimated_delivery_date:"2000-01-01"}),/FULFILLMENT_INVALID/);
 await deny(()=>step(online.id,"details",{status:"delivered"}),/FULFILLMENT_INVALID/);
 ok((await sql(root,"select private.valid_tracking_url('https://courier.example.test:65535/track') as valid"))[0].valid,"valid explicit HTTPS port");
 const tracking={courier:"Fixture courier",awb:"LOCAL-AWB",tracking_url:"https://courier.example.test/track?code=fixture",estimated_delivery_date:today,note:"Ready to send"};
 ok((await step(online.id,"details",tracking)).delivery_status==="ready","save tracking without dispatch");
 ok((await step(online.id,"dispatch",{dispatch_date:today})).delivery_status==="dispatched","dispatch transaction");
 d=await detail(cs,online.id);ok(d.status==="shipped"&&d.shipment.awb==="LOCAL-AWB"&&d.shipment.tracking_url===tracking.tracking_url&&d.audit.at(-1).after_tracking.status==="dispatched","tracking metadata and ledger snapshot");
 const cust=await call(ca,"customer_order",[online.order_number]);ok(cust.shipment.awb==="LOCAL-AWB"&&cust.delivery_history.length===3&&!JSON.stringify(cust).includes(staff),"owner tracking without staff actor");
 ok((await call(ca,"customer_orders",[25,0])).find(o=>o.order_number===online.order_number).delivery_status==="dispatched","owner list delivery status");
 ok(await call(cb,"customer_order",[online.order_number])===null,"cross-member detail denied");
 ok(await call(cg,"customer_order",[online.order_number])===null,"guest cannot read member");
 ok(await call(cg2,"customer_order",[guestOrder.order_number])===null,"cross-guest detail denied");
 ok((await call(cg,"customer_order",[guestOrder.order_number])).shipment===null,"original guest access");
 ok((await sql(cb,"select * from shipments where order_id=$1",[online.id])).length===0,"shipment RLS isolation");
 ok((await step(online.id,"in_transit")).delivery_status==="in_transit","in transit");
 ok((await step(online.id,"out_for_delivery")).delivery_status==="out_for_delivery","out for delivery");
 ok((await step(online.id,"failed",{note:"Delivery attempt failed"})).delivery_status==="failed","delivery failure");
 ok((await call(cs,"admin_order_metrics")).attention===1,"requires attention");
 await deny(()=>step(online.id,"delivered"),/FULFILLMENT_TRANSITION_INVALID/);
 ok((await step(online.id,"out_for_delivery")).delivery_status==="out_for_delivery","retry after failure");
 ok((await step(online.id,"delivered")).status==="delivered","delivery status and order atomic");
 await deny(()=>step(online.id,"returned"),/FULFILLMENT_TRANSITION_INVALID/);
 await deny(()=>step(online.id,"cancel"),/FULFILLMENT_TRANSITION_INVALID/);
 ok((await detail(cs,online.id)).payments[0].status==="captured","no payment mutation");
 ok(JSON.stringify(stockBefore)===JSON.stringify(await sql(root,"select on_hand,reserved from inventory where variant_id=$1",[variant])),"fulfillment does not consume again");
 await deny(()=>root.query("update private.fulfillment_events set version=99"),/FULFILLMENT_HISTORY_IMMUTABLE/);
 await deny(()=>root.query("delete from order_status_history"),/FULFILLMENT_HISTORY_IMMUTABLE/);
 await deny(()=>root.query("update orders set total_paise=1 where id=$1",[online.id]),/ORDER_SNAPSHOT_IMMUTABLE/);
 await deny(()=>root.query("update order_items set name='tamper' where order_id=$1",[online.id]),/ORDER_SNAPSHOT_IMMUTABLE/);

 // COD workflow uses the existing collection RPC, never changes status in fulfillment.
 await deny(()=>call(cs,"collect_cod",[cod.order_number]),/COD_COLLECTION_NOT_ELIGIBLE/);
 await step(cod.id,"process");await step(cod.id,"pack");await step(cod.id,"dispatch",{...tracking,dispatch_date:today});
 await step(cod.id,"delivered");
 ok((await detail(cs,cod.id)).payments[0].status==="pending_collection","COD remains unpaid after delivery");
 await deny(()=>call(cb,"collect_cod",[cod.order_number]),/PAYMENT_STAFF_REQUIRED/);
 await identity(cs2,staff2,false,"aal1");await deny(()=>call(cs2,"collect_cod",[cod.order_number]),/PAYMENT_STAFF_REQUIRED/);
 ok((await call(cs,"collect_cod",[cod.order_number])).status==="collected","existing MFA COD collection");
 ok((await call(cs,"collect_cod",[cod.order_number])).status==="collected","COD retry idempotent");
 // Guest return to sender is terminal without automatic inventory restoration.
 await step(guestOrder.id,"process");await step(guestOrder.id,"pack");await step(guestOrder.id,"dispatch",{...tracking,dispatch_date:today});await step(guestOrder.id,"returned");
 ok((await detail(cs,guestOrder.id)).delivery_status==="returned","returned tracked");
 ok((await call(cg,"customer_order",[guestOrder.order_number])).shipment.status==="returned","guest own tracking");
 await deny(()=>step(guestOrder.id,"delivered"),/FULFILLMENT_TRANSITION_INVALID/);
 // Only an unpaid order without an online attempt can be cancelled by staff.
 await deny(()=>step(pendingWithAttempt.id,"cancel"),/FULFILLMENT_TRANSITION_INVALID/);
 await deny(()=>step(unpaid.id,"process"),/FULFILLMENT_TRANSITION_INVALID/);
 ok((await step(unpaid.id,"cancel")).status==="cancelled","safe unpaid cancellation");
 ok((await sql(root,"select status from inventory_reservations where order_id=$1",[unpaid.id]))[0].status==="released","release exactly once");
 ok((await sql(root,"select reserved from inventory where variant_id=$1",[variant]))[0].reserved===stockBefore[0].reserved-1,"only cancelled hold released");
 await deny(()=>step(unpaid.id,"cancel"),/FULFILLMENT_TRANSITION_INVALID/);
 await deny(()=>step(online.id,"process"),/FULFILLMENT_TRANSITION_INVALID/);
 // Revoked membership and stale JWT fail at call boundary.
 await root.query("update private.admin_memberships set active=false where user_id=$1",[staff]);
 await deny(()=>call(cs,"admin_order_metrics"),/FULFILLMENT_STAFF_REQUIRED/);
 await deny(()=>update(cs,request(d,"in_transit")),/FULFILLMENT_STAFF_REQUIRED/);
 ok((await call(ca,"payment_methods")).online_enabled===false&&(await call(ca,"payment_methods")).cod_enabled===false,"flags still disabled");
 console.log(`PASS ${checks} Day 8 PostgreSQL assertions, including populated upgrade and two observed real multi-connection lock waits.`);
} catch(e){console.error(e);process.exitCode=1} finally{for(const c of clients)await c.end().catch(()=>{});await pg.stop().catch(()=>{});fs.rmSync(dir,{recursive:true,force:true});}
