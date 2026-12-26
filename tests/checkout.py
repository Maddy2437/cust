"""Browser acceptance with isolated mock REST/Auth; no real users or business data."""
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlparse
import subprocess,os,json,time,uuid,base64
from pathlib import Path
port=5177
origin=f'http://localhost:{port}'
env=dict(os.environ,VITE_SUPABASE_URL='https://checkout.invalid',VITE_SUPABASE_PUBLISHABLE_KEY='sb_publishable_mock')
server=subprocess.Popen(['node_modules/.bin/vite','--port',str(port),'--strictPort'],env=env)
member,guest,other=[str(uuid.uuid4()) for _ in range(3)]
now='2026-12-26T00:00:00Z'
addresses={member:[]}
carts={u:[dict(variantId='v1',productId='p1',quantity=2,name='Local fixture saree',slug='fixture',size='M',color='Blue',imagePath=None,pricePaise='10001',addedPricePaise='9999',limit=4)] for u in [member,guest,other]}
# Day 5 allowed legacy cart rows with a null added-price snapshot.
carts[guest][0]["addedPricePaise"]=None
orders={u:{} for u in carts}
flags=dict(ready=False,stale=False,lose=False)
errors=[];submissions=[]
def enc(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
def session(uid):
 user=dict(id=uid,email=None if uid!=member else 'fixture@example.test',is_anonymous=uid!=member,app_metadata={},user_metadata={},aud='authenticated',role='authenticated',created_at=now)
 access=enc({'alg':'HS256'})+'.'+enc({'sub':uid,'exp':int(time.time())+3600,'aal':'aal1','role':'authenticated','is_anonymous':uid!=member})+'.AAAA'
 return dict(access_token=access,refresh_token='fixture-'+uid,token_type='bearer',expires_at=int(time.time())+3600,expires_in=3600,user=user)
def identity(req):
 try:
  raw=req.headers['authorization'].split(' ')[-1].split('.')[1];return json.loads(base64.urlsafe_b64decode(raw+'='*(-len(raw)%4)))['sub']
 except Exception:return None
def respond(route):
 req=route.request;key=urlparse(req.url).path.split('/')[-1];uid=identity(req);status=200;a=req.post_data_json if req.method=='POST' and req.post_data else {}
 headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Expose-Headers':'Content-Range'}
 if req.method=='OPTIONS':data={}
 elif key=='store_settings':data=[]
 elif key=='shopping_state':data={'cart':carts[uid],'wishlist':[]}
 elif key=='customer_addresses':assert uid==member;data=sorted(addresses[member],key=lambda x:not x['is_default'])
 elif key=='change_address':
  assert uid==member
  rows=addresses[member];action=a['p_action'];aid=a.get('p_id')
  if action=='delete':rows[:]=[x for x in rows if x['id']!=aid]
  elif action=='default':
   for x in rows:x['is_default']=x['id']==aid
  else:
   row={**a['p_address'],'id':aid or str(uuid.uuid4()),'is_default':a['p_default'] or not rows or any(x['id']==aid and x['is_default'] for x in rows)}
   if row['is_default']:
    for x in rows:x['is_default']=False
   rows[:]=[x for x in rows if x['id']!=row['id']];rows.append(row)
  if rows and not any(x['is_default'] for x in rows):rows[0]['is_default']=True
  data=sorted(rows,key=lambda x:not x['is_default'])
 elif key in ('checkout_quote','create_checkout'):
  assert uid in carts
  delivery=a.get('p_guest_address') if uid!=member else next(x for x in addresses[member] if x['id']==a['p_address_id'])
  assert (uid!=member)==('p_guest_address' in a)
  lines=[dict(product_id=x['productId'],variant_id=x['variantId'],name=x['name'],sku='FIXTURE-M',size=x['size'],color=x['color'],quantity=x['quantity'],unit_price_paise=x['pricePaise'],added_price_paise=x['addedPricePaise'],line_subtotal_paise=str(x['quantity']*int(x['pricePaise'])),tax_paise='1500' if flags['ready'] else None) for x in carts[uid]]
  q=dict(ready=flags['ready'],address=delivery,lines=lines,subtotal_paise='20002',shipping_paise='123' if flags['ready'] else None,tax_paise='1509' if flags['ready'] else None,total_paise='21634' if flags['ready'] else None,reservation_minutes=15 if flags['ready'] else None,digest='a'*64 if flags['ready'] else None)
  if key=='checkout_quote':data=q
  else:
   assert set(a) <= {'p_address_id','p_guest_address','p_key','p_digest'} and a['p_digest']=='a'*64
   submissions.append((uid,a['p_key']))
   if flags['stale']:status=400;data={'message':'CHECKOUT_REVIEW_CHANGED'};flags['stale']=False
   else:
    existing=orders[uid].get(a['p_key'])
    if existing: data=existing
    else:
     data=dict(order_number='ORD-'+uuid.uuid4().hex.upper(),status='pending_payment',total_paise=q['total_paise'],reservation_expires_at='2026-12-26T01:00:00Z',created_at=now,payment_status='pending',address=delivery,subtotal_paise=q['subtotal_paise'],shipping_paise=q['shipping_paise'],tax_paise=q['tax_paise'],discount_paise='0',lines=lines,history=[dict(status='pending_payment',created_at=now,note='Order created; payment has not been processed.')],can_cancel=True)
     orders[uid][a['p_key']]=data;carts[uid]=[]
    if flags['lose']:flags['lose']=False;route.abort();return
 elif key=='lookup_checkout':data=orders[uid].get(a['p_key'])
 elif key=='customer_orders':data=list(orders[uid].values())
 elif key=='customer_order':data=next((x for x in orders[uid].values() if x['order_number']==a['p_number']),None)
 elif key=='cancel_checkout':
  data=next(x for x in orders[uid].values() if x['order_number']==a['p_number'])
  data.update(status='cancelled',payment_status='cancelled',can_cancel=False);data['history'].append(dict(status='cancelled',created_at=now,note='Order cancelled by customer.'))
 else: raise AssertionError('Unexpected simulated API '+req.method+' '+key)
 route.fulfill(status=status,json=data,headers=headers)
def browser_page(browser,uid,width=1440):
 ctx=browser.new_context(viewport={'width':width,'height':900})
 ctx.add_init_script("if(!localStorage.getItem('store-cust-session'))localStorage.setItem('store-cust-session',"+json.dumps(json.dumps(session(uid)))+");")
 p=ctx.new_page();p.route('https://checkout.invalid/**',respond);p.set_default_timeout(12000);p.on('pageerror',lambda e:errors.append(str(e)));return ctx,p
def button(p,n):return p.get_by_role('button',name=n,exact=True)
def text(p,n):return p.get_by_text(n,exact=False).first
def fill(p,street='Fixture lane'):
 for k,v in dict(recipient='Local fixture person',phone='9876543210',line1=street,city='Fixture City',region='Fixture State',postal_code='422001').items():p.locator('[name='+k+']').fill(v)
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
  ctx,p=browser_page(browser,member)
  p.goto(origin+'/addresses');button(p,'Add address').click();fill(p);p.locator('[name=postal_code]').fill('000001');button(p,'Save address').click();assert not addresses[member]
  p.locator('[name=postal_code]').fill('422001');button(p,'Save address').click();text(p,'Default address').wait_for();assert len(addresses[member])==1
  button(p,'Add address').click();fill(p,'Second fixture lane');p.locator('[name=default]').check();button(p,'Save address').click();expect(p.locator('.address-grid article')).to_have_count(2)
  p.locator('.address-grid article').first.get_by_role('button',name='Edit').click();p.locator('[name=landmark]').fill('Fixture landmark');button(p,'Save address').click();text(p,'Fixture landmark').wait_for()
  button(p,'Make default').click();expect(p.locator('.address-grid article').first).to_contain_text('Fixture lane')
  p.locator('.address-grid article').first.get_by_role('button',name='Delete').click();button(p,'Confirm removal').click();expect(p.locator('.address-grid article')).to_have_count(1)
  p.goto(origin+'/checkout');button(p,'Review order').click();text(p,'Final payable amount cannot be calculated').wait_for();assert button(p,'Place order').count()==0
  text(p,'Price changed since adding to bag').wait_for()
  flags['ready']=True;button(p,'Change delivery address').click();button(p,'Review order').click();button(p,'Place order').wait_for()
  flags['stale']=True;button(p,'Place order').click();text(p,'Check whether your previous submission completed').wait_for();button(p,'Try again').click();button(p,'Review order').click();button(p,'Place order').wait_for()
  # Response lost after server commit: reloading must recover by persisted key.
  flags['lose']=True;button(p,'Place order').click();text(p,'Check whether your previous submission completed').wait_for();p.reload();p.wait_for_url('**/orders/ORD-*');p.get_by_role('heading',name='Order placed').wait_for();assert len(orders[member])==1 and submissions[0][1]==submissions[1][1]
  text(p,'No payment has been collected').wait_for();text(p,'Fixture landmark').wait_for()
  p.goto(origin+'/orders');p.get_by_role('link',name='View order').click();text(p,'Awaiting payment').wait_for()
  button(p,'Cancel unpaid order').click();button(p,'Confirm cancellation').click();text(p,'Payment: Cancelled').wait_for()
  ctx.close()
  # Guest form, checkout and original-session order retrieval.
  gctx,g=browser_page(browser,guest,390);g.goto(origin+'/checkout');fill(g)
  button(g,'Review order').click();button(g,'Place order').wait_for();assert g.get_by_text('Price changed since adding to bag').count()==0
  for w in (320,390,768,1024,1440):
   g.set_viewport_size({'width':w,'height':844});assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
  shot=os.getenv('DAY6_SCREENSHOTS')
  if shot:
   Path(shot).mkdir(parents=True,exist_ok=True);g.screenshot(path=shot+'/checkout-desktop.png',full_page=True);g.set_viewport_size({'width':390,'height':844});g.screenshot(path=shot+'/checkout-mobile.png',full_page=True)
  button(g,'Place order').click();g.wait_for_url('**/orders/ORD-*');g.get_by_role('heading',name='Order placed').wait_for();detail_url=g.url
  g.reload();text(g,'Local fixture person').wait_for();g.goto(origin+'/orders');g.get_by_role('link',name='View order').wait_for()
  assert not g.evaluate("Object.keys(localStorage).filter(x=>x.startsWith('store-checkout-attempt')).length")
  gctx.close()
  octx,o=browser_page(browser,other,390);o.goto(detail_url);text(o,'Order unavailable').wait_for();assert o.get_by_text('Local fixture person').count()==0
  o.goto(origin+'/addresses');text(o,'Sign in to save addresses').wait_for();octx.close()
  assert not errors,errors
  print('PASS simulated checkout browser: address add/edit/default/delete + invalid PIN, guest/member checkout, disabled configuration, price change, stale retry, lost response recovery, pending order, history, cancellation, cross-guest denial, mobile/desktop widths.')
  browser.close()
finally:server.terminate();server.wait()
