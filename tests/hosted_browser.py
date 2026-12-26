"""Read-only browser smoke test against the configured clothing-store-prod.
No logins, signups, product creates, or Storage writes. Optionally capture screenshots.
"""
import os, subprocess, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse
port=5173
origin=f'http://localhost:{port}'
config=dict(l.split('=',1) for l in Path('.env.local').read_text().splitlines() if '=' in l)
assert config['VITE_SUPABASE_URL'].rstrip('/')=='https://chnfvvtfvcccleyqvhap.supabase.co'
server=subprocess.Popen(['node_modules/.bin/vite','--port',str(port),'--strictPort'])
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
  screenshot_dir=os.getenv('SCREENSHOTS_DIR')
  for width,height,label in [(1440,1000,'desktop'),(1024,768,'laptop'),(768,1024,'tablet'),(390,844,'mobile')]:
   page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1)
   errors=[]; requests=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
   page.on('response',lambda r:requests.append((r.request.method,r.url.split('?')[0].rsplit('/',1)[-1],r.status)) if 'chnfvvtfvcccleyqvhap.supabase.co' in r.url else None)
   page.set_default_timeout(30000)
   # Chromium in a managed sandbox cannot connect directly to the internet.
   # Forward only the public read requests through the authorized host HTTP
   # transport. The response bytes/status come from real Supabase, not fixtures.
   if os.getenv('HOSTED_HTTP_RELAY')=='1':
    def forward(route):
     req=route.request
     u=urlparse(req.url)
     allowed=u.path in ['/rest/v1/categories','/rest/v1/products','/rest/v1/store_settings','/rest/v1/product_images','/rest/v1/rpc/storefront_catalog','/rest/v1/rpc/storefront_options','/rest/v1/rpc/storefront_variants']
     assert u.hostname=='chnfvvtfvcccleyqvhap.supabase.co' and allowed
     cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, HEAD, POST, OPTIONS','Access-Control-Expose-Headers':'Content-Range'}
     if req.method=='OPTIONS':
      route.fulfill(status=204,headers=cors);return
     assert req.method in ['GET','HEAD'] or (req.method=='POST' and '/rpc/storefront_' in u.path)
     headers={k:v for k,v in req.headers.items() if k.lower() in ['apikey','authorization','content-type','accept','prefer','range','range-unit','x-client-info']}
     # No credentials are printed or saved in evidence.
     try:
      r=urllib.request.urlopen(urllib.request.Request(req.url,data=req.post_data_buffer,headers=headers,method=req.method),timeout=15)
     except urllib.error.HTTPError as e:r=e
     with r:
      response_headers=dict(cors)
      for k in ['Content-Type','Content-Range']:
       if r.headers.get(k):response_headers[k]=r.headers[k]
      route.fulfill(status=r.status,headers=response_headers,body=r.read())
    page.route('https://chnfvvtfvcccleyqvhap.supabase.co/**',forward)
   page.goto(origin,wait_until='domcontentloaded')
   page.get_by_role('heading',name='Everyday elegance. Indian at heart.').wait_for()
   page.get_by_role('heading',name='Collections coming soon').wait_for()
   page.get_by_role('heading',name='Nothing to display yet').last.wait_for()
   page.wait_for_function("Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)")
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),label
   if screenshot_dir and label in ['desktop','mobile']:
    page.screenshot(path=str(Path(screenshot_dir)/f'Day4-{label}.png'),full_page=True, animations='disabled')
   page.get_by_role('link',name='Shop now',exact=True).click()
   page.get_by_role('heading',name='The collection is coming soon').wait_for()
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),label+' shop'
   if label=='mobile':
    page.get_by_role('button',name='Filters & search').click()
    page.get_by_role('dialog',name='Filters and search').wait_for()
    page.keyboard.press('Escape')
    assert not page.get_by_role('dialog',name='Filters and search').is_visible()
   page.goto(origin+'/products/not-a-real-product')
   page.get_by_role('heading',name='Product not found').wait_for()
   assert not errors, errors
   assert any(name=='storefront_catalog' and status==200 for _,name,status in requests), requests
   assert all(not (method=='POST' and name in ['signup','token','recover']) for method,name,status in requests)
   print('PASS live empty storefront browser via '+('authorized HTTP relay' if os.getenv('HOSTED_HTTP_RELAY')=='1' else 'direct connection'),label,'HTTP requests',len(requests),'console errors',len(errors))
   page.close()
  browser.close()
finally:server.terminate();server.wait()
