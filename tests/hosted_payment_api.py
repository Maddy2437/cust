"""Negative hosted checks only, never creates identities, orders or payments.
Run after deploying the migration and all three functions, from cust.
"""
from pathlib import Path
import urllib.request, urllib.error, json

env = dict(l.split("=", 1) for l in Path(".env.local").read_text().splitlines() if "=" in l)
url = env["VITE_SUPABASE_URL"].rstrip("/")
assert url == "https://chnfvvtfvcccleyqvhap.supabase.co"
key = env["VITE_SUPABASE_PUBLISHABLE_KEY"]
assert key.startswith("sb_publishable_")
fixture_id = "00000000-0000-0000-0000-000000000000"
ref = "ORD-" + "0" * 32

def status(path, body, extra=None):
    req = urllib.request.Request(url + path, method="POST", headers={"apikey": key, "Content-Type": "application/json", **(extra or {})}, data=json.dumps(body).encode())
    try:
        res = urllib.request.urlopen(req, timeout=15)
    except urllib.error.HTTPError as exc:
        res = exc
    with res:
        return res.status

for rpc, body in [
    ("payment_methods", {}),
    ("payment_checkout_quote", {"p_method": "online"}),
    ("create_payment_checkout", {"p_key": fixture_id, "p_digest": "a"*64, "p_method": "cod"}),
    ("collect_cod", {"p_number": ref}),
    ("begin_gateway", {"p_uid": fixture_id, "p_guest": True, "p_number": ref, "p_mode": "test"}),
    ("gateway_context", {"p_uid": fixture_id, "p_guest": True, "p_number": ref}),
    ("attach_gateway", {"p_uid": fixture_id, "p_guest": True, "p_receipt": "0"*32, "p_gateway_order": "order_Fixture", "p_amount": 1, "p_currency": "INR", "p_mode": "test"}),
    ("apply_gateway_event", {"p_event": "blocked", "p_hash": "0"*64, "p_receipt": None, "p_gateway_order": None, "p_gateway_payment": None, "p_amount": None, "p_currency": None, "p_status": "ignored", "p_mode": None}),
]:
    code = status("/rest/v1/rpc/" + rpc, body)
    assert code in (401, 403), (rpc, code)
    print(rpc, "denied:", code)

for function in ("razorpay-create", "razorpay-verify"):
    code = status("/functions/v1/" + function, {"order_number": ref})
    assert code in (401, 403), (function, code)
    print(function, "denied:", code)

code = status("/functions/v1/razorpay-webhook", {})
# Missing secret -> 503 fail-closed; configured secret -> invalid/missing signature rejects 401.
assert code in (401, 503), code
print("unsigned webhook denied:", code)
print("PASS actual hosted negative payment boundaries")
