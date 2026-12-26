"""Run with Python Playwright and Chromium from the app root. All Supabase responses are simulated."""
from playwright.sync_api import sync_playwright
import os,base64,time,json,subprocess,sys,urllib.request
admin=os.path.basename(os.getcwd())=='admin'
port=5174 if admin else 5173
origin=f'http://localhost:{port}'
env=dict(os.environ,VITE_SUPABASE_URL='https://auth.invalid',VITE_SUPABASE_PUBLISHABLE_KEY='sb_publishable_mock')
server=subprocess.Popen(['node_modules/.bin/vite','--port',str(port),'--strictPort'],env=env)
user=dict(id='11111111-1111-4111-8111-111111111111',email='test@example.invalid',app_metadata={},user_metadata={},aud='authenticated',role='authenticated',created_at='2026-01-01T00:00:00Z')
def enc(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
def session():
 token=enc({'alg':'HS256'})+'.'+enc({'sub':user['id'],'exp':int(time.time())+3600,'aal':'aal1'})+'.AAAA'
 return dict(access_token=token,refresh_token='mock',token_type='bearer',expires_in=3600,user=user)
def respond(route):
 req=route.request
 path=req.url.split('?')[0].split('/')[-1]
 status=200
 if req.method=='OPTIONS': data={}
 elif path=='token':
  if req.post_data_json.get('password')=='incorrect-password':status=400;data={'error_code':'invalid_credentials','msg':'Invalid credentials'}
  else:data=session()
 elif path=='admin_access':data=False
 elif path in ('signup','user'):data=user
 elif path in ('recover','logout'):data={}
 elif path=='shopping_state':data={'cart':[],'wishlist':[]}
 elif path=='store_settings':data=[]
 else:route.abort();return
 route.fulfill(status=status,json=data,headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS'})
try:
 # Wait for Vite to actually accept a local request before launching Chromium.
 # Slow or concurrent local processes must not cause spurious auth failures.
 deadline=time.monotonic()+20
 while True:
  assert server.poll() is None, "Vite exited before becoming ready"
  try:
   with urllib.request.urlopen(origin+"/",timeout=1) as response:
    if response.status==200:break
  except OSError:
   if time.monotonic()>=deadline:raise
  time.sleep(0.2)
  if time.monotonic()>=deadline:raise TimeoutError("Vite startup timed out")
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
  page=browser.new_page(viewport={'width':360,'height':800})
  page.set_default_timeout(6000)
  page.route('https://auth.invalid/**',respond)
  dest='/admin' if admin else '/account'
  page.goto(origin+dest)
  page.wait_for_url(origin+'/login')
  def submit(password=None):
   page.locator('[name=email]').fill(user['email'])
   if password:page.locator('[name=password]').fill(password)
   page.locator('form button').click()
  if not admin:
   for path in ['/register','/forgot']:
    page.goto(origin+path)
    submit('mock-password' if path=='/register' else None)
    page.get_by_text('Check your inbox',exact=False).wait_for()
   page.goto(origin+'/login')
  submit('incorrect-password')
  page.get_by_text('Sign-in failed' if admin else 'Check your email',exact=False).wait_for()
  submit('mock-password')
  for n in range(2):
   page.wait_for_url(origin+dest)
   page.get_by_text('Access denied' if admin else user['email'],exact=False).wait_for()
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   if n==0:page.reload()
  page.get_by_text('Sign out',exact=True).click()
  page.wait_for_url(origin+'/login')
  print('PASS simulated auth',dest)
  browser.close()
finally:server.terminate();server.wait()
