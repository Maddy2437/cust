"""Read-only real hosted REST tests (no account or object creation)."""
import urllib.request, urllib.error, json
from pathlib import Path
config=dict(l.split('=',1) for l in Path('.env.local').read_text().splitlines() if '=' in l)
url=config['VITE_SUPABASE_URL'].rstrip('/')
assert url=='https://chnfvvtfvcccleyqvhap.supabase.co'
key=config['VITE_SUPABASE_PUBLISHABLE_KEY']
def request(path,body=None,extra=None):
 headers={'apikey':key,'Content-Type':'application/json',**(extra or {})}
 req=urllib.request.Request(url+path,method='POST' if body is not None else 'GET',headers=headers,data=json.dumps(body).encode() if body is not None else None)
 try:r=urllib.request.urlopen(req,timeout=15)
 except urllib.error.HTTPError as e:r=e
 with r:
  try:data=json.load(r)
  except Exception:data=None
  return r.status,data
for path in ['/rest/v1/categories?select=id,name,slug','/rest/v1/products?select=id,slug&status=eq.published']:
 code,data=request(path);assert code==200 and isinstance(data,list);print(path.split('?')[0],code,'rows',len(data))
for name,args in [('storefront_catalog',{'p_limit':1}),('storefront_options',{}),('storefront_variants',{'p_slug':'day4-not-real'})]:
 code,data=request('/rest/v1/rpc/'+name,args);assert code==200 and isinstance(data,list);print(name,code,'rows',len(data))
for name in ['inventory','orders','profiles']:
 code,_=request('/rest/v1/'+name+'?select=id');assert code in (401,403);print('Denied raw',name,code)
code,_=request('/rest/v1/rpc/visible_stock',{}, {'Content-Profile':'storefront_internal'});assert code in (400,401,403,404,406);print('Internal schema cannot be exposed through public REST:',code)
code,_=request('/storage/v1/object/sign/product-images/day4-nonexistent/never.webp',{'expiresIn':120})
assert code in (400,401,403,404);print('Nonexistent private object signing rejected:',code)
print('PASS actual public REST queries and negative access')
