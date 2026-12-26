"""Actual hosted negative checks. No new identity or data; no secrets logged."""
from pathlib import Path
import urllib.request,urllib.error,json
env=dict(l.split('=',1) for l in Path('.env.local').read_text().splitlines() if '=' in l)
url=env['VITE_SUPABASE_URL'].rstrip('/')
assert url=='https://chnfvvtfvcccleyqvhap.supabase.co'
key=env['VITE_SUPABASE_PUBLISHABLE_KEY']
assert key.startswith('sb_publishable_')
def status(path,body=None,extra=None):
 req=urllib.request.Request(url+path,method='POST' if body is not None else 'GET',headers={'apikey':key,'Content-Type':'application/json',**(extra or {})},data=json.dumps(body).encode() if body is not None else None)
 try:r=urllib.request.urlopen(req,timeout=15)
 except urllib.error.HTTPError as e:r=e
 with r:return r.status
for rpc,body in [('customer_addresses',{}),('change_address',{'p_action':'default'}),('checkout_quote',{}),('create_checkout',{'p_key':'00000000-0000-0000-0000-000000000000','p_digest':'a'*64}),('lookup_checkout',{'p_key':'00000000-0000-0000-0000-000000000000'}),('customer_orders',{}),('customer_order',{'p_number':'ORD-UNKNOWN'}),('cancel_checkout',{'p_number':'ORD-UNKNOWN'})]:
 code=status('/rest/v1/rpc/'+rpc,body);assert code in (401,403),(rpc,code);print(rpc,'denied:',code)
for table in ('addresses','orders','order_items','order_status_history','inventory_reservations','payments'):
 code=status('/rest/v1/'+table+'?select=id');assert code in (401,403),(table,code);print(table,'denied:',code)
code=status('/rest/v1/rpc/customer_orders',{}, {'Authorization':'Bearer invalid-token'});assert code in (401,403),code;print('invalid token denied:',code)
code=status('/rest/v1/rpc/expire_checkout_reservations',{'p_limit':100},{'Content-Profile':'private'});assert code in (400,401,403,404,406),code;print('private worker denied:',code)
print('PASS actual hosted unauthenticated/invalid-token boundaries')
