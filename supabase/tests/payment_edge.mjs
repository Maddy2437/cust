// Synthetic provider and Auth transport only; never contacts Razorpay or hosted Supabase.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { handler, verifyHmac } from "../functions/_shared/payment.ts";
const secret = "local fixture checkout secret", webhookSecret = "local fixture webhook secret";
const receipt = "a".repeat(32), number = "ORD-" + receipt.toUpperCase();
const oid = "order_Fixture123", pid = "pay_Fixture123";
const uid = "10000000-0000-4000-8000-000000000001";
const values = { SUPABASE_URL:"https://local-fixture.invalid", SUPABASE_SERVICE_ROLE_KEY:"local fixture server role", RAZORPAY_KEY_ID:"rzp_test_fixture", RAZORPAY_KEY_SECRET:secret, RAZORPAY_WEBHOOK_SECRET:webhookSecret, RAZORPAY_MODE:"test" };
const env = k => values[k];
const sig = (key, body) => createHmac("sha256", key).update(body).digest("hex");
const base = { action:"ready", receipt, gateway_order_id:oid, gateway_payment_id:null, amount_paise:"10883", currency:"INR", mode:"test", status:"pending", created_at_epoch:1760000000, review_required:false, order_number:number };
let context, order, payment, calls, events, dbFail, wrongOwner, guest, posts, count=0;
const reset = () => {
 context={...base,action:"create",gateway_order_id:null}; order={id:oid,receipt,amount:10883,currency:"INR",amount_paid:0,amount_due:10883,status:"created"};
 payment={id:pid,order_id:oid,amount:10883,currency:"INR",status:"authorized",captured:false};
 calls=[]; events=new Map(); dbFail=false;wrongOwner=false;guest=false;posts=0;
};
const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const fetcher = async (url, opt={}) => {
 const u=new URL(url), k=u.pathname.split("/").at(-1), b=opt.body?JSON.parse(opt.body):null;
 calls.push({k,b,path:u.pathname});
 if(u.pathname==="/auth/v1/user") return json({id:uid,is_anonymous:guest});
 if(u.pathname.startsWith("/rest/v1/rpc/")){
  assert.equal(opt.headers.Authorization,"Bearer "+values.SUPABASE_SERVICE_ROLE_KEY);
  if(wrongOwner && ["begin_gateway","gateway_context"].includes(k)) return json({message:"PAYMENT_ORDER_NOT_FOUND"},400);
  if(k==="begin_gateway"){assert.equal(b.p_uid,uid);assert.equal(b.p_guest,guest);return json(context)}
  if(k==="gateway_context") return json({...base});
  if(k==="attach_gateway"){context={...base};return json(context)}
  if(k==="apply_gateway_event"){
   if(dbFail)return json({message:"unexpected local test rollback"},500);
   if(events.has(b.p_event)) {assert.equal(events.get(b.p_event).p_hash,b.p_hash);return json({status:"duplicate"})}
   events.set(b.p_event,b);return json({status:"processed"});
  }
 }
 if(u.origin==="https://api.razorpay.com"){
  if(u.pathname==="/v1/orders"){if(opt.method==="POST"){posts++;assert.deepEqual(b,{amount:10883,currency:"INR",receipt,partial_payment:false});return json(order)}return json({items:[order]})}
  if(u.pathname==="/v1/orders/"+oid)return json(order);
  if(u.pathname==="/v1/orders/"+oid+"/payments")return json({items:[payment]});
  if(u.pathname==="/v1/payments/"+pid)return json(payment);
 }
 throw Error("Unexpected transport fixture: "+u.pathname);
};
const check = async(kind,body,status,headers={},e=env) => {
 const res=await handler(kind,e,fetcher)(new Request("https://local-fixture.invalid/"+kind,{method:"POST",headers:{"Content-Type":"application/json",...(kind!=="webhook"?{Authorization:"Bearer fixture.token.value"}:{}),...headers},body:typeof body==="string"?body:JSON.stringify(body)}));
 const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));count++;return data;
};
const createBody={order_number:number};
const verifyBody={order_number:number,razorpay_order_id:oid,razorpay_payment_id:pid,razorpay_signature:sig(secret,oid+"|"+pid)};
const webhookEvent=(event="payment.captured")=>JSON.stringify({event,payload:{payment:{entity:{id:pid,order_id:oid}}}});
const wh=(body,id="evt_fixture")=>({"x-razorpay-signature":sig(webhookSecret,body),"x-razorpay-event-id":id});
reset();
assert.equal((await check("create",createBody,200)).amount_paise,"10883");assert.equal(posts,1);
await check("create",createBody,200);assert.equal(posts,1);
context={...base,action:"recover",gateway_order_id:null};await check("create",createBody,200);assert.equal(posts,1);
await check("create",{...createBody,amount:1},400);
await check("create",{order_number:"invalid"},400);
wrongOwner=true;await check("create",createBody,404);guest=true;await check("create",createBody,404);wrongOwner=false;
await check("create",createBody,200);assert.equal(posts,1);
await check("create",createBody,401,{Authorization:"Bearer invalid"});
await check("create",createBody,403,{Origin:"https://unapproved.invalid"});
await check("create",createBody,503,{},k=>k==="RAZORPAY_KEY_SECRET"?undefined:env(k));
await check("create",createBody,503,{},k=>k==="RAZORPAY_MODE"?"live":k==="RAZORPAY_KEY_ID"?"rzp_live_fixture":env(k));
assert.equal(await verifyHmac(secret,new TextEncoder().encode("sample"),sig(secret,"sample")),true);count++;
await check("verify",verifyBody,200);assert.equal([...events.values()].at(-1).p_status,"authorized");
await check("verify",verifyBody,200);assert.equal(events.size,1);
await check("verify",{...verifyBody,razorpay_signature:"0".repeat(64)},401);
await check("verify",{...verifyBody,razorpay_signature:"bad"},400);
await check("verify",{...verifyBody,razorpay_order_id:"order_Different"},401);
await check("verify",{...verifyBody,razorpay_payment_id:"pay_Different"},401);
payment.amount=1;await check("verify",verifyBody,502);payment.amount=10883;
payment.currency="USD";await check("verify",verifyBody,502);payment.currency="INR";
payment.status="captured";payment.captured=true;order.status="paid";order.amount_paid=10883;order.amount_due=0;
await check("verify",verifyBody,200);assert.equal([...events.values()].at(-1).p_status,"captured");
let raw=webhookEvent();await check("webhook",raw,200,wh(raw));const size=events.size;
await check("webhook",raw,200,wh(raw));assert.equal(events.size,size);
await check("webhook",raw+" ",401,wh(raw));
await check("webhook",raw,401,{"x-razorpay-signature":"x","x-razorpay-event-id":"evt"});
raw=webhookEvent("payment.failed");await check("webhook",raw,200,wh(raw,"evt_delayed"));assert.equal(events.get("wh:evt_delayed").p_status,"captured");
raw=webhookEvent("refund.created");await check("webhook",raw,200,wh(raw,"evt_unknown"));assert.equal(events.get("wh:evt_unknown").p_status,"ignored");
raw=webhookEvent();dbFail=true;await check("webhook",raw,503,wh(raw,"evt_retry"));assert.equal(events.has("wh:evt_retry"),false);
dbFail=false;await check("webhook",raw,200,wh(raw,"evt_retry"));assert.equal(events.has("wh:evt_retry"),true);
await check("webhook",raw,503,wh(raw),k=>k==="RAZORPAY_WEBHOOK_SECRET"?undefined:env(k));
order.receipt="external-merchant-order";await check("webhook",raw,200,wh(raw,"evt_external"));assert.equal(events.get("wh:evt_external").p_status,"ignored");
console.log("PASS "+count+" Edge handler scenarios, with mocked Auth/REST/provider transport and actual Web Crypto.");
