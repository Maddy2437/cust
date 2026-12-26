"""Clothing-store-prod read-only/negative REST smoke, after Day 8 deployment.
No account, order, payment or Storage object is created. Never log keys.
A nonexistent UUID is used only in rejected admin requests; no real order is targeted.
"""
from pathlib import Path
import urllib.request, urllib.error, json

config = dict(l.split("=", 1) for l in Path(".env.local").read_text().splitlines() if "=" in l)
url = config["VITE_SUPABASE_URL"].rstrip("/")
key = config["VITE_SUPABASE_PUBLISHABLE_KEY"]
assert url == "https://chnfvvtfvcccleyqvhap.supabase.co" and key.startswith("sb_publishable_")

def request(path, body=None, extra=None):
    req = urllib.request.Request(url + path, method="POST" if body is not None else "GET",
        headers={"apikey": key, "Content-Type": "application/json", **(extra or {})},
        data=json.dumps(body).encode() if body is not None else None)
    try:
        res = urllib.request.urlopen(req, timeout=15)
    except urllib.error.HTTPError as exc:
        res = exc
    with res:
        try:
            value = json.loads(res.read())
        except ValueError:
            value = None
        return res.status, value

zero = "00000000-0000-0000-0000-000000000000"
for name, args in [
    ("admin_order_metrics", {}),
    ("admin_orders", {"p_filters": {}}),
    ("admin_order_detail", {"p_order": zero}),
    ("admin_fulfillment_update", {"p_order": zero, "p_operation": zero, "p_version": 0,
        "p_updated_at": "2026-12-26T00:00:00Z", "p_action": "process", "p_payload": {}}),
    ("customer_orders", {}),
    ("customer_order", {"p_number": "ORD-UNKNOWN"}),
    ("collect_cod", {"p_number": "ORD-UNKNOWN"}),
]:
    code, _ = request("/rest/v1/rpc/" + name, args)
    assert code in (401, 403), (name, code)
    print(name, code, "DENIED", flush=True)

for table in ("orders", "shipments", "order_items", "order_status_history", "payments", "inventory_reservations"):
    code, _ = request("/rest/v1/" + table + "?select=id&limit=1")
    assert code in (401, 403), (table, code)
    print(table, code, "DENIED", flush=True)

code, _ = request("/rest/v1/rpc/admin_order_metrics", {}, {"Authorization": "Bearer invalid-token"})
assert code in (401, 403), code
print("invalid token:", code, "DENIED", flush=True)
code, _ = request("/rest/v1/fulfillment_events?select=operation_id&limit=1", extra={"Accept-Profile": "private"})
assert code in (400, 401, 403, 404, 406), code
print("private audit:", code, "DENIED", flush=True)
code, settings = request("/auth/v1/settings")
assert code == 200 and isinstance(settings, dict), code
assert settings.get("mailer_autoconfirm") is False and settings.get("disable_signup") is False
assert settings.get("external", {}).get("anonymous_users") is True
print("Auth: email confirmation required, signup and anonymous enabled", flush=True)
print("PASS hosted Day 8 negative API boundaries (15 requests rejected; Auth settings read)", flush=True)
