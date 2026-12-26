"""Populated browser acceptance with SIMULATED Supabase REST/Storage only.
No test products, accounts or objects are created in hosted Supabase.
"""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse,parse_qs,quote
from pathlib import Path
import os, subprocess, json, base64
port=5175
origin=f'http://localhost:{port}'
env=dict(os.environ,VITE_SUPABASE_URL='https://storefront.invalid',VITE_SUPABASE_PUBLISHABLE_KEY='sb_publishable_mock')
server=subprocess.Popen(['node_modules/.bin/vite','--port',str(port),'--strictPort'],env=env)
cats=[dict(id='1',slug='sarees',name='Sarees',active=True),dict(id='2',slug='kurtis',name='Kurtis',active=True)]
now='2026-12-26T00:00:00Z'
products=[]; variants={}; images={}; sign_calls=[]; queries=[]; mode={'empty':False,'fail':False,'missing':False}
for i in range(15):
 slug=f'fixture-style-{i:02}'
 cat=cats[i%2]
 products.append(dict(id=f'p{i}',slug=slug,name=f'Fixture style {i:02}',description='Isolated test fixture, not store merchandise.',featured=i<2,status='published',published_at=f'2026-12-{25-i:02}T00:00:00Z',categories=cat))
 vs=[dict(variant_id=f'v{i}a',sku=f'FIXTURE-{i}-S',size='S',color='Red',price_paise=100000+i*10000,sale_price_paise=80000+i*10000 if i==0 else None,quantity_limit=2)]
 if i==0:vs.extend([dict(variant_id='v0b',sku='FIXTURE-0-M',size='M',color='Blue',price_paise=150000,sale_price_paise=135000,quantity_limit=4),dict(variant_id='v0c',sku='FIXTURE-0-L',size='L',color='Green',price_paise=100000,sale_price_paise=None,quantity_limit=0)])
 variants[slug]=vs
 images[f'p{i}']=[dict(object_path=f'p{i}/front.webp',alt_text='Front fixture',position=0),dict(object_path=f'p{i}/back.webp',alt_text='Back fixture',position=1)]
products.append(dict(id='draft',slug='draft',name='Draft never visible',description='Private',featured=True,status='draft',published_at=now,categories=cats[0]))
variants['draft']=[dict(variant_id='d1',sku='DRAFT',size='S',color='Red',price_paise=10000,sale_price_paise=None,quantity_limit=10)]
products.append(dict(id='soldout',slug='soldout',name='Sold-out fixture',description='Local only',featured=False,status='published',published_at=now,categories=cats[0]))
variants['soldout']=[dict(variant_id='sold1',sku='SOLD',size='S',color='Blue',price_paise=10000,sale_price_paise=None,quantity_limit=0)]
images['soldout']=[dict(object_path='soldout/front.webp',alt_text='Fixture',position=0)]
# Bytes are a neutral test pixel graphic, not a product photo.
fixture=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l7sAAAAASUVORK5CYII=')
def catalog(a):
 cards=[]
 for p in products:
  if mode['empty'] or p['status']!='published':continue
  if a.get('p_search','').lower() not in p['name'].lower():continue
  if a.get('p_category') and p['categories']['slug']!=a['p_category']:continue
  if a.get('p_featured') and not p['featured']:continue
  if a.get('p_exclude_slug')==p['slug']:continue
  eligible=[]
  for v in variants[p['slug']]:
   price=v['sale_price_paise'] or v['price_paise']
   if not v['quantity_limit']:continue
   if a.get('p_size') and a['p_size']!=v['size']:continue
   if a.get('p_color') and a['p_color']!=v['color']:continue
   if a.get('p_min_paise') is not None and price<a['p_min_paise']:continue
   if a.get('p_max_paise') is not None and price>a['p_max_paise']:continue
   eligible.append((price,v))
  if not eligible:continue
  eligible.sort(key=lambda x:x[0])
  price,v=eligible[0]
  cards.append(dict(product_id=p['id'],slug=p['slug'],name=p['name'],category_slug=p['categories']['slug'],category_name=p['categories']['name'],published_at=p['published_at'],featured=p['featured'],effective_price_paise=price,regular_price_paise=v['price_paise'],price_varies=len(set(x[0] for x in eligible))>1,image_path=images[p['id']][0]['object_path'],image_alt='Front fixture'))
 if a.get('p_sort')=='price_asc':cards.sort(key=lambda r:r['effective_price_paise'])
 elif a.get('p_sort')=='price_desc':cards.sort(key=lambda r:r['effective_price_paise'],reverse=True)
 else:cards.sort(key=lambda r:r['published_at'],reverse=True)
 offset=a.get('p_offset',0);return cards[offset:offset+a.get('p_limit',13)]
def respond(route):
 req=route.request; url=urlparse(req.url); path=url.path;key=path.split('/')[-1];q=parse_qs(url.query)
 headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Expose-Headers':'Content-Range'}
 status=200
 if req.method=='OPTIONS':data={}
 elif key=='store_settings':data=[]
 elif key=='categories':data=[] if mode['empty'] else cats
 elif key=='storefront_catalog':
  a=req.post_data_json;queries.append(a)
  if mode['fail']:status=503;data=dict(message='Simulated service unavailable',code='PGRST000')
  else:data=catalog(a)
 elif key=='storefront_options':
  a=req.post_data_json;data=[] if mode['empty'] else [dict(kind='size',value=x) for x in ['S','M']]+[dict(kind='color',value=x) for x in ['Red','Blue']]
 elif key=='products':
  slug=q.get('slug',['eq.'])[0][3:]
  data=[p for p in products if p['slug']==slug and p['status']=='published' and not mode['empty']]
 elif key=='product_images':data=images.get(q.get('product_id',['eq.'])[0][3:],[])
 elif key=='storefront_variants':data=variants.get(req.post_data_json['p_slug'],[])
 elif path=='/storage/v1/object/sign/product-images':
  paths=req.post_data_json['paths'];sign_calls.append(paths)
  assert req.post_data_json['expiresIn']==120
  data=[dict(path=p,error='Missing' if mode['missing'] else None,signedURL=None if mode['missing'] else '/object/sign/product-images/'+quote(p)+'?token=simulated') for p in paths]
 elif '/storage/v1/object/sign/product-images/' in path:
  route.fulfill(status=200,body=fixture,content_type='image/png',headers=headers);return
 else:raise AssertionError('Unexpected API call '+req.method+' '+path)
 route.fulfill(status=status,json=data,headers=headers)
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
  page=browser.new_page(viewport={'width':1440,'height':1000})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.route('https://storefront.invalid/**',respond)
  page.set_default_timeout(10000)
  page.goto(origin)
  page.get_by_role('heading',name='Featured styles').wait_for()
  page.get_by_role('link',name='Sarees',exact=True).wait_for()
  page.locator('.product-card').first.wait_for()
  assert page.locator('.product-card').count()>=2
  page.get_by_role('link',name='Shop now',exact=True).click()
  page.get_by_role('button',name='Next',exact=True).wait_for()
  page.wait_for_function("document.querySelectorAll('.product-card').length===12")
  assert page.locator('.product-card').count()==12
  page.get_by_role('button',name='Next',exact=True).click()
  page.wait_for_function("document.querySelectorAll('.product-card').length===3")
  assert page.url.endswith('page=2')
  page.get_by_role('button',name='Previous',exact=True).click()
  page.wait_for_function("document.querySelectorAll('.product-card').length===12")
  page.get_by_label('Sort products').select_option('price_desc')
  page.get_by_role('link',name='Fixture style 14',exact=True).wait_for()
  assert page.locator('.product-name').first.inner_text()=='Fixture style 14'
  page.get_by_label('Sort products').select_option('price_asc')
  page.wait_for_function("document.querySelector('.product-name')?.textContent==='Fixture style 00'")
  page.locator('[name=q]').fill('Fixture style 00')
  page.locator('select[name=category]').select_option('sarees')
  page.locator('[name=min]').fill('700');page.locator('[name=max]').fill('900')
  page.locator('select[name=size]').select_option('S')
  page.locator('select[name=color]').select_option('Red')
  page.get_by_role('button',name='Apply filters').click()
  page.wait_for_function("document.querySelectorAll('.product-card').length===1")
  assert 'category=sarees' in page.url and 'min=700' in page.url
  assert queries[-1]['p_min_paise']==70000 and queries[-1]['p_max_paise']==90000
  page.reload();page.wait_for_function("document.querySelectorAll('.product-card').length===1")
  page.get_by_role('link',name='Fixture style 00',exact=True).click()
  page.get_by_role('heading',name='Fixture style 00',exact=True).wait_for()
  page.get_by_role('button',name='View image 2: Back fixture').click()
  page.locator('.gallery-main img[alt="Back fixture"]').wait_for()
  page.wait_for_function("document.querySelector('.gallery-main img')?.naturalWidth>0")
  assert page.get_by_role('button',name='L',exact=True).is_disabled()
  assert page.get_by_role('button',name='Blue',exact=True).is_disabled()
  page.get_by_role('button',name='M',exact=True).click()
  page.get_by_text('FIXTURE-0-M',exact=False).wait_for()
  assert page.locator('.variant-selector .price-line strong').inner_text()=='₹1,350'
  for _ in range(3):page.get_by_role('button',name='Increase quantity').click()
  assert page.get_by_role('button',name='Increase quantity').is_disabled()
  assert page.locator('output').inner_text()=='4'
  page.get_by_role('button',name='Add to bag').click()
  page.get_by_text('Nothing has been added.',exact=False).wait_for()
  page.get_by_role('button',name='Wishlist',exact=True).click()
  page.get_by_text('Nothing has been saved.',exact=False).wait_for()
  for width in [1024,768,390,320]:
   page.set_viewport_size({'width':width,'height':850})
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
  page.goto(origin+'/products/draft');page.get_by_role('heading',name='Product not found').wait_for()
  page.goto(origin+'/products/missing');page.get_by_role('heading',name='Product not found').wait_for()
  page.goto(origin+'/products/soldout');page.get_by_text('Sold out',exact=True).wait_for()
  assert page.get_by_role('button',name='Add to bag').is_disabled()
  assert page.locator('output').inner_text()=='0'
  page.goto(origin+'/shop');page.get_by_role('button',name='Filters & search').click()
  page.get_by_role('dialog').wait_for()
  page.locator('[name=min]').fill('200');page.locator('[name=max]').fill('100')
  page.get_by_role('button',name='Apply filters').click()
  page.get_by_text('Minimum price must not exceed maximum price.').wait_for()
  page.keyboard.press('Escape');assert not page.get_by_role('dialog').is_visible()
  mode['fail']=True;page.goto(origin+'/shop')
  page.get_by_text("We couldn't load this part of the store.",exact=False).wait_for()
  mode['fail']=False;page.get_by_role('button',name='Try again',exact=False).click()
  page.wait_for_function("document.querySelectorAll('.product-card').length===12")
  mode['empty']=True;page.goto(origin);page.get_by_role('heading',name='Collections coming soon').wait_for()
  # New browser page means no signed URL cache. Simulate missing signing result
  # and explicit recovery. No broken <img> rendered when signing is denied.
  mode['empty']=False;mode['missing']=True
  other=browser.new_page(viewport={'width':390,'height':844})
  other.route('https://storefront.invalid/**',respond)
  other.goto(origin+'/products/fixture-style-00')
  other.locator('.gallery-main').get_by_text('Image unavailable').wait_for()
  assert other.locator('.gallery-main img').count()==0
  mode['missing']=False
  other.locator('.gallery-main').get_by_role('button',name='Retry image').click()
  other.wait_for_function("document.querySelector('.gallery-main img')?.naturalWidth>0")
  other.close()
  assert not errors,errors
  print('PASS simulated storefront: dynamic categories/featured, combined filters, both sorts, pagination, URL persistence, gallery, variant price/stock, quantity cap, unavailable/invalid routes, drawer/validation, retry, empty state, sold-out product, missing image recovery, no cart writes, mobile sizes')
  print('Batched signed URL requests:',len(sign_calls),'largest batch:',max(map(len,sign_calls)))
  browser.close()
finally:server.terminate();server.wait()
