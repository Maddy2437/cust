"""Test the adjacent Day 3 admin image recovery workflow with mock API responses.
No actual staff session, account, Storage write or hosted metadata insert.
Run from cust with admin cloned beside it and its npm dependencies installed.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import os, subprocess, json, time, base64
admin_dir=Path('../admin').resolve()
port=5174;origin=f'http://localhost:{port}'
env=dict(os.environ,VITE_SUPABASE_URL='https://recovery.invalid',VITE_SUPABASE_PUBLISHABLE_KEY='sb_publishable_mock')
server=subprocess.Popen(['node_modules/.bin/vite','--port',str(port),'--strictPort'],cwd=admin_dir,env=env)
uid='11111111-1111-4111-8111-111111111111'
pid='22222222-2222-4222-8222-222222222222';cid='33333333-3333-4333-8333-333333333333'
now='2026-12-26T00:00:00Z'
user=dict(id=uid,email='staff@example.invalid',app_metadata={},user_metadata={},aud='authenticated',role='authenticated',created_at=now)
def enc(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
def session():return dict(access_token=enc({'alg':'HS256'})+'.'+enc({'sub':uid,'exp':int(time.time())+3600,'aal':'aal2'})+'.AAAA',refresh_token='mock',token_type='bearer',expires_in=3600,user=user)
objects=set();mode={'kind':'confirmed_absent'};cleanup=[]
def respond(route):
 req=route.request;u=urlparse(req.url);path=u.path;key=path.split('/')[-1];q=parse_qs(u.query)
 status=200;headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS'}
 if req.method=='OPTIONS':data={}
 elif key=='token':data=session()
 elif key=='admin_access':data=True
 elif key=='store_overview':data=[dict(products_total=1,published_products=0,active_categories=1,active_variants=0,low_stock_variants=0,available_units=0,total_orders=0,pending_orders=0,gross_collected_paise='0',refunded_paise='0')]
 elif key=='products':data=dict(id=pid,category_id=cid,slug='fixture',name='Recovery fixture',description='Local only',status='draft',featured=False,published_at=None,created_at=now,updated_at=now)
 elif key=='categories':data=[dict(id=cid,name='Fixture',slug='fixture',active=True)]
 elif key=='product_variants':data=[]
 elif key=='product_images':
  if req.method=='POST':status=400;data=dict(code='23514',message='Metadata rejected in isolated test')
  elif 'object_path' in q and mode['kind']=='uncertain':status=503;data=dict(code='PGRST000',message='Metadata lookup unavailable')
  elif 'object_path' in q:data=[]
  else:data=[]
 elif path.startswith('/storage/v1/object/product-images/') and req.method=='POST':
  objects.add(path.split('/product-images/',1)[1]);data=dict(Key=path,Id='fake')
 elif path=='/storage/v1/object/product-images' and req.method=='DELETE':
  cleanup.extend(req.post_data_json['prefixes'])
  data=[dict(name=p) for p in req.post_data_json['prefixes']]
  objects.difference_update(req.post_data_json['prefixes'])
 else:route.abort();return
 route.fulfill(status=status,json=data,headers=headers)
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
  page=browser.new_page();page.route('https://recovery.invalid/**',respond);page.set_default_timeout(10000)
  page.goto(origin+'/login')
  page.locator('[name=email]').fill(user['email']);page.locator('[name=password]').fill('isolated-test')
  page.get_by_role('button',name='Sign in').click()
  page.get_by_role('heading',name='Store overview').wait_for()
  page.goto(origin+'/admin/products/'+pid);page.get_by_role('heading',name='Recovery fixture').wait_for()
  png=page.evaluate("()=>{const c=document.createElement('canvas');c.width=16;c.height=16;c.getContext('2d').fillRect(0,0,16,16);return c.toDataURL('image/png').split(',')[1]}")
  def upload():
   page.locator('[name=file]').set_input_files({'name':'fixture.png','mimeType':'image/png','buffer':base64.b64decode(png)})
   page.locator('form').filter(has=page.get_by_role('button',name='Upload image')).locator('[name=alt]').fill('Fixture image')
   page.get_by_role('button',name='Upload image').click()
  upload();page.get_by_text('Metadata rejected in isolated test',exact=True).wait_for()
  assert not objects and len(cleanup)==1
  mode['kind']='uncertain'
  upload();page.get_by_text('Image attachment could not be confirmed.',exact=False).wait_for()
  assert len(objects)==1 and len(cleanup)==1
  print('PASS simulated image recovery: confirmed absence compensates upload; uncertain metadata preserves file for reconciliation')
  browser.close()
finally:server.terminate();server.wait()
