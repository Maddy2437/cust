"""Browser acceptance against simulated Supabase Auth/REST/Storage.
No hosted account, object, product or purchase is created. Fixture images are
the existing Day 4 editorial asset, not real inventory.
"""
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlparse, parse_qs
from pathlib import Path
import os, subprocess, base64, json, time, uuid
port=5176
origin=f'http://localhost:{port}'
env=dict(os.environ,VITE_SUPABASE_URL='https://shopping.invalid',VITE_SUPABASE_PUBLISHABLE_KEY='sb_publishable_mock')
server=subprocess.Popen(['node_modules/.bin/vite','--port',str(port),'--strictPort'],env=env)
now='2026-12-26T00:00:00Z'
member='33333333-3333-4333-8333-333333333333'
email='fixture@example.test'
registered='44444444-4444-4444-8444-444444444444'
registration_email='registration@example.test'
cat=dict(id='cat1',slug='sarees',name='Sarees',active=True)
products=[dict(id='p1',slug='sample-saree',name='Sample handloom saree',description='Browser test fixture — not available for purchase.',categories=cat,featured=True,status='published',published_at=now),
          dict(id='p2',slug='sample-kurti',name='Sample embroidered kurti',description='Browser test fixture — not available for purchase.',categories=cat,featured=True,status='published',published_at=now)]
variants={'p1':[dict(variant_id='v1',sku='TEST-S',size='S',color='Red',price_paise=179900,sale_price_paise=None,quantity_limit=5),dict(variant_id='v2',sku='TEST-M',size='M',color='Blue',price_paise=189900,sale_price_paise=None,quantity_limit=4)],'p2':[dict(variant_id='v3',sku='TEST-K',size='M',color='Ivory',price_paise=129900,sale_price_paise=None,quantity_limit=3)]}
carts={member:{'v1':{'quantity':2,'price':'179900'}}}
wishes={member:set()}
tickets={}; guests=[]; errors=[]; actions=[]; fail={'state':False}
photo=Path('public/images/editorial.webp').read_bytes()
def enc(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
def session(uid,anonymous):
 user=dict(id=uid,email=None if anonymous else (registration_email if uid==registered else email),is_anonymous=anonymous,app_metadata={},user_metadata={},aud='authenticated',role='authenticated',created_at=now)
 token=enc({'alg':'HS256'})+'.'+enc({'sub':uid,'exp':int(time.time())+3600,'aal':'aal1','role':'authenticated','is_anonymous':anonymous})+'.AAAA'
 return dict(access_token=token,refresh_token='fixture-'+uid,token_type='bearer',expires_in=3600,user=user)
def identity(req):
 tok=req.headers.get('authorization','').split(' ')[-1]
 try:
  raw=tok.split('.')[1];return json.loads(base64.urlsafe_b64decode(raw+'='*(-len(raw)%4)))['sub']
 except Exception:return None
def p_by_id(pid):return next(p for p in products if p['id']==pid)
def variant(vid):return next((p,v) for p in products for v in variants[p['id']] if v['variant_id']==vid)
def effective(v):return str(v['sale_price_paise'] or v['price_paise'])
def snapshot(uid):
 cart=[]
 for vid,line in carts.setdefault(uid,{}).items():
  p,v=variant(vid)
  cart.append(dict(variantId=vid,productId=p['id'],quantity=line['quantity'],name=p['name'],slug=p['slug'],size=v['size'],color=v['color'],imagePath=p['id']+'/front.webp',pricePaise=effective(v),addedPricePaise=line['price'],limit=v['quantity_limit']))
 wishlist=[]
 for pid in sorted(wishes.setdefault(uid,set())):
  p=p_by_id(pid);vs=variants[pid];wishlist.append(dict(productId=pid,name=p['name'],slug=p['slug'],imagePath=pid+'/front.webp',pricePaise=effective(vs[0]),available=any(v['quantity_limit']>0 for v in vs)))
 return dict(cart=cart,wishlist=wishlist)
def respond(route):
 req=route.request; u=urlparse(req.url); path=u.path; key=path.split('/')[-1]; q=parse_qs(u.query); uid=identity(req); status=200
 headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS, PUT','Access-Control-Expose-Headers':'Content-Range'}
 a=req.post_data_json if req.method=='POST' and req.post_data else {}
 if req.method=='OPTIONS':data={}
 elif path=='/auth/v1/signup':
  if a.get('email'):
   assert a['email']==registration_email;data=session(registered,False)['user'] # confirmation pending, no session
  else:uid=str(uuid.uuid4());guests.append(uid);data=session(uid,True)
 elif path=='/auth/v1/token':data=session(registered if a.get('email')==registration_email else member,False)
 elif path=='/auth/v1/logout':data={}
 elif key=='store_settings':data=[]
 elif key=='payment_methods':data={'online_enabled':False,'cod_enabled':False}
 elif key=='categories':data=[cat]
 elif key=='storefront_catalog':
  data=[dict(product_id=p['id'],slug=p['slug'],name=p['name'],category_slug=cat['slug'],category_name=cat['name'],published_at=now,featured=True,effective_price_paise=int(effective(variants[p['id']][0])),regular_price_paise=variants[p['id']][0]['price_paise'],price_varies=len(variants[p['id']])>1,image_path=p['id']+'/front.webp',image_alt='Editorial fixture') for p in products if p['slug']!=a.get('p_exclude_slug')]
 elif key=='storefront_options':data=[]
 elif key=='products':
  slug=q.get('slug',['eq.'])[0][3:];data=[p for p in products if p['slug']==slug]
 elif key=='product_images':data=[dict(object_path=q['product_id'][0][3:]+'/front.webp',alt_text='Editorial fixture',position=0)]
 elif key=='storefront_variants':data=variants[next(p['id'] for p in products if p['slug']==a['p_slug'])]
 elif key=='shopping_state':
  assert uid
  if fail['state']:status=503;data={'message':'SHOP_NETWORK_FAILURE'}
  else:data=snapshot(uid)
 elif key=='shopping_change':
  assert uid
  action=a['p_action'];pid=a.get('p_product');vid=a.get('p_variant');qty=a.get('p_quantity',0)
  actions.append((uid,action,pid,vid,qty))
  cart=carts.setdefault(uid,{});wish=wishes.setdefault(uid,set());data=None
  if action=='clear':cart.clear()
  elif action=='remove':cart.pop(vid,None)
  elif action=='wish_add':wish.add(pid)
  elif action=='wish_remove':wish.discard(pid)
  else:
   p,v=variant(vid);added=qty if action=='set' else qty+cart.get(vid,{'quantity':0})['quantity']
   if p['id']!=pid or not 1<=added<=v['quantity_limit']:status=400;data={'message':'SHOP_STOCK_CHANGED','code':'22023'}
   elif action=='wish_move' and pid not in wish:status=400;data={'message':'SHOP_NOT_SAVED','code':'22023'}
   else:
    cart[vid]={'quantity':added,'price':cart.get(vid,{'price':effective(v)})['price']}
    if action=='wish_move':wish.discard(pid)
 elif key=='prepare_guest_transfer':
  assert uid in guests and a['p_email'] in (email,registration_email)
  token=str(uuid.uuid4());tickets[token]=(uid,a['p_email']);data=token
 elif key=='claim_guest_transfer':
  assert uid in (member,registered)
  saved=tickets.pop(a['p_token'],None)
  if saved:assert saved[1]==(registration_email if uid==registered else email)
  source=saved[0] if saved else None
  dropped=adjusted=0
  if source:
   dest=carts.setdefault(uid,{})
   for vid,line in carts.get(source,{}).items():
    p,v=variant(vid);q=line['quantity']+dest.get(vid,{'quantity':0})['quantity'];n=min(q,v['quantity_limit'])
    adjusted+=int(q>n)
    if n:dest[vid]={'quantity':n,'price':line['price']}
    else:dropped+=1
   carts[source].clear();wishes.setdefault(uid,set()).update(wishes.get(source,set()));wishes[source].clear()
  data=dict(alreadyMerged=not source,adjusted=adjusted,dropped=dropped)
 elif path=='/storage/v1/object/sign/product-images':
  data=[dict(path=p,signedURL='/object/sign/product-images/'+p+'?token=fixture') for p in a['paths']]
 elif '/storage/v1/object/sign/product-images/' in path:
  route.fulfill(status=200,body=photo,content_type='image/webp',headers=headers);return
 else:raise AssertionError('Unexpected simulated API '+req.method+' '+path)
 route.fulfill(status=status,json=data,headers=headers)
def open_page(browser,width=1440,height=1000):
 ctx=browser.new_context(viewport={'width':width,'height':height})
 page=ctx.new_page();page.route('https://shopping.invalid/**',respond);page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(10000);return ctx,page
def wait_text(page,text):page.get_by_text(text,exact=False).first.wait_for()
def button(page,label):return page.get_by_role('button',name=label,exact=True).first
def snap(page,name):
 folder=Path(os.getenv('DAY5_SCREENSHOTS','/tmp/day5-screenshots'));folder.mkdir(parents=True,exist_ok=True)
 page.locator('.bag-thumb, .wishlist-photo').last.scroll_into_view_if_needed()
 page.wait_for_function("Array.from(document.querySelectorAll('.bag-thumb, .wishlist-photo')).every(x=>x.querySelector('img')?.naturalWidth>0)")
 page.evaluate('window.scrollTo(0,0)')
 page.screenshot(path=str(folder/name),full_page=True,animations='disabled')
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
  ctx,page=open_page(browser)
  page.goto(origin+'/products/sample-saree')
  page.get_by_role('heading',name='Sample handloom saree').wait_for()
  assert not guests,"anonymous account must not be created while browsing"
  button(page,'Add to bag').click();wait_text(page,'Added to your bag.')
  first=guests[0]
  button(page,'Add to bag').click();page.wait_for_function("document.querySelector('.shopping-count')?.textContent==='2'")
  button(page,'M').click();button(page,'Add to bag').click()
  page.get_by_role('link',name='Shopping bag, 3 items').click()
  expect(page.locator('.bag-line')).to_have_count(2)
  assert carts[first]['v1']['quantity']==2 and carts[first]['v2']['quantity']==1
  button(page,'Increase quantity').click()
  expect(page.locator('.bag-line').first.locator('output')).to_have_text('3')
  button(page,'Decrease quantity').click();expect(page.locator('.bag-line').first.locator('output')).to_have_text('2')
  page.reload();expect(page.locator('.bag-line')).to_have_count(2)
  assert len(guests)==1
  assert '₹5,497' in page.locator('.summary-row').inner_text()
  # Price and stock changes are reflected by the next read; no reservations.
  variants['p1'][0]['price_paise']=180001;variants['p1'][0]['quantity_limit']=1
  page.get_by_role('button',name='Refresh',exact=True).click()
  wait_text(page,'Price changed from ₹1,799. Current price shown.')
  assert button(page,'Proceed to checkout').is_disabled()
  button(page,'Update quantity').click();expect(page.locator('.bag-line').first.locator('output')).to_have_text('1')
  variants['p1'][0]['quantity_limit']=5
  page.get_by_role('button',name='Refresh',exact=True).click()
  page.get_by_role('link',name='Proceed to checkout').click();wait_text(page,'Checkout')
  page.goto(origin+'/shop');page.locator('.product-card').first.wait_for()
  page.locator('.product-card').first.get_by_role('button',name='Save to wishlist').click()
  wait_text(page,'Saved to your wishlist.')
  page.locator('.product-card').nth(1).get_by_role('button',name='Save to wishlist').click()
  page.wait_for_function("document.querySelector('.wishlist-nav .shopping-count')?.textContent==='2'")
  page.goto(origin+'/wishlist');expect(page.locator('.wishlist-card')).to_have_count(2)
  snap(page,'Day5-wishlist-desktop.png');page.set_viewport_size({'width':390,'height':844});snap(page,'Day5-wishlist-mobile.png')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.set_viewport_size({'width':1440,'height':1000})
  page.locator('.wishlist-card').nth(1).get_by_role('link',name='Move to bag').click()
  expect(button(page,'Remove from wishlist')).to_have_attribute('aria-pressed','true')
  button(page,'Move to bag').click();page.wait_for_url(origin+'/bag')
  expect(page.locator('.bag-line')).to_have_count(3)
  assert 'p2' not in wishes[first]
  snap(page,'Day5-cart-desktop.png');page.set_viewport_size({'width':390,'height':844});snap(page,'Day5-cart-mobile.png')
  for w in [320,390,768,1024,1440]:
   page.set_viewport_size({'width':w,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
  # Independent browser context does not inherit guest shopping state.
  otherctx,other=open_page(browser,390,844);other.goto(origin+'/bag');wait_text(other,'Your bag is empty')
  other.goto(origin+'/products/sample-kurti');button(other,'Add to bag').click();wait_text(other,'Added to your bag.')
  assert len(guests)==2 and carts[guests[1]]['v3']['quantity']==1 and carts[first]['v3']['quantity']==1
  otherctx.close()
  page.goto(origin+'/login');page.locator('[name=email]').fill(email);page.locator('[name=password]').fill('fixture-password');button(page,'Sign in').click()
  page.wait_for_url(origin+'/account');page.get_by_text('Your guest bag and wishlist have been saved to your account.').wait_for()
  page.goto(origin+'/bag');expect(page.locator('.bag-line')).to_have_count(3)
  assert carts[member]['v1']['quantity']==3 and carts[member]['v2']['quantity']==1 and not carts[first]
  page.reload();expect(page.locator('.bag-line')).to_have_count(3)
  assert carts[member]['v1']['quantity']==3
  page.goto(origin+'/wishlist');expect(page.locator('.wishlist-card')).to_have_count(1)
  page.locator('.wishlist-card').get_by_role('button',name='Remove',exact=True).click();wait_text(page,'Your wishlist is empty')
  page.goto(origin+'/bag');page.locator('.bag-line').first.get_by_role('button',name='Remove').click();expect(page.locator('.bag-line')).to_have_count(2)
  button(page,'Clear bag').click();button(page,'Clear all').click();wait_text(page,'Your bag is empty')
  fail['state']=True;page.reload();page.get_by_text('The store could not complete this request.',exact=False).wait_for()
  fail['state']=False;page.get_by_role('button',name='Try again',exact=False).click();wait_text(page,'Your bag is empty')
  # New guest registration with simulated confirmation-pending response.
  # The email link itself and delivery are deliberately NOT tested.
  regctx,reg=open_page(browser,390,844);reg.goto(origin+'/products/sample-kurti')
  button(reg,'Add to bag').click();wait_text(reg,'Added to your bag.')
  source=guests[-1]
  reg.goto(origin+'/register');reg.locator('[name=email]').fill(registration_email);reg.locator('[name=password]').fill('fixture-password')
  button(reg,'Create account').click();wait_text(reg,'Check your inbox')
  assert reg.evaluate("Boolean(localStorage.getItem('storefront-guest-transfer-v1'))")
  assert carts[source]['v3']['quantity']==1
  reg.goto(origin+'/login');reg.locator('[name=email]').fill(registration_email);reg.locator('[name=password]').fill('fixture-password')
  button(reg,'Sign in').click();reg.wait_for_url(origin+'/account')
  reg.get_by_text('Your guest bag and wishlist have been saved to your account.').wait_for()
  reg.goto(origin+'/bag');expect(reg.locator('.bag-line')).to_have_count(1)
  assert carts[registered]['v3']['quantity']==1 and not carts[source]
  regctx.close()
  assert not errors,errors
  print(f'PASS simulated shopping browser: add/duplicate/variant/quantity, price + stock warnings, refresh, guest isolation, wishlist card/detail/move, guest login and registration-intent transfer, retry/persistence, remove/clear, API recovery, checkout navigation, 5 responsive widths; {len(actions)} mutations')
  browser.close()
except Exception:
 print('DEBUG guests',guests,'actions',actions,'errors',errors)
 try: print('Visible status',page.locator('.shopping-feedback').all_text_contents())
 except Exception:pass
 raise
finally:server.terminate();server.wait()
