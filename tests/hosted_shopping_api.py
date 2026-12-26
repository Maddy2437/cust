"""Read-only public Data API access checks; no authenticated account required."""
import urllib.request, urllib.error, json
from pathlib import Path
config=dict(l.split('=',1) for l in Path('.env.local').read_text().splitlines() if '=' in l)
url=config['VITE_SUPABASE_URL'].rstrip('/')
assert url=='https://chnfvvtfvcccleyqvhap.supabase.co'
key=config['VITE_SUPABASE_PUBLISHABLE_KEY']
assert key.startswith('sb_publishable_')
def request(path,body=None,extra=None):
    req=urllib.request.Request(url+path,method='POST' if body is not None else 'GET',
        headers={'apikey':key,'Content-Type':'application/json',**(extra or {})},
        data=json.dumps(body).encode() if body is not None else None)
    try:r=urllib.request.urlopen(req,timeout=15)
    except urllib.error.HTTPError as e:r=e
    with r:return r.status
for name,args in [('shopping_state',{}),('shopping_change',{'p_action':'clear'}),('prepare_guest_transfer',{'p_email':'invalid'}),('claim_guest_transfer',{'p_token':'00000000-0000-0000-0000-000000000000'})]:
    code=request('/rest/v1/rpc/'+name,args);assert code in (401,403),f'{name}: {code}';print(name,'denied:',code)
for table in ['carts','cart_items','wishlists','wishlist_items']:
    code=request('/rest/v1/'+table+'?select=id');assert code in (401,403);print(table,'denied:',code)
code=request('/rest/v1/guest_transfers?select=source_id',extra={'Accept-Profile':'storefront_internal'})
assert code in (400,401,403,404,406);print('private schema denied:',code)
print('PASS actual unauthenticated Data API boundaries')
