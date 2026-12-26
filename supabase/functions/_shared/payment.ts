// Edge-only code. No browser import, credentials, raw payload logging or
// provider error bodies. Dependency-free Web Crypto and fetch (Deno/Node tests).
export type Env = (name: string) => string | undefined;
type Obj = Record<string, unknown>;
type Fetcher = typeof fetch;
export type Gateway = {
  action: string;
  receipt: string;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  amount_paise: string;
  currency: "INR";
  mode: string;
  status: string;
  created_at_epoch: number;
  review_required: boolean;
  order_number: string;
};
type ProviderOrder = {
  id: string;
  receipt: string;
  amount: number;
  currency: string;
  amount_paid: number;
  amount_due: number;
  status: string;
};
type ProviderPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: "captured" | "authorized" | "failed";
  captured: boolean;
};
class PaymentError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
const fail = (code: string, status = 400): never => {
  throw new PaymentError(code, status);
};
function obj(x: unknown): Obj {
  if (!x || typeof x !== "object" || Array.isArray(x))
    return fail("PAYMENT_INVALID_BODY");
  return x as Obj;
}
const match = (x: unknown, pattern: RegExp): x is string =>
  typeof x === "string" && pattern.test(x);
const orderID = /^order_[A-Za-z0-9]{1,64}$/;
const paymentID = /^pay_[A-Za-z0-9]{1,64}$/;
const reference = /^ORD-[A-F0-9]{32}$/;
const receiptID = /^[a-f0-9]{32}$/;
const signature = /^[a-fA-F0-9]{64}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const enc = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
export async function hash(data: Uint8Array<ArrayBuffer>) {
  return hex(await crypto.subtle.digest("SHA-256", data));
}
export async function verifyHmac(
  secret: string,
  data: Uint8Array<ArrayBuffer>,
  sig: unknown,
): Promise<boolean> {
  if (!secret || !match(sig, signature)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  // Native cryptographic verification, not ordinary string comparison.
  const bytes = Uint8Array.from(sig.match(/../g)!, (x) => parseInt(x, 16));
  return crypto.subtle.verify("HMAC", key, bytes, data);
}
export function verifyCheckoutSignature(
  secret: string,
  knownOrder: string,
  payment: string,
  sig: unknown,
) {
  if (!match(knownOrder, orderID) || !match(payment, paymentID))
    return Promise.resolve(false);
  return verifyHmac(secret, enc.encode(knownOrder + "|" + payment), sig);
}
async function bounded(
  req: Request,
  limit = 128 * 1024,
): Promise<Uint8Array<ArrayBuffer>> {
  const length = req.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > limit))
    return fail("PAYMENT_BODY_TOO_LARGE", 413);
  const reader = req.body?.getReader();
  if (!reader) return fail("PAYMENT_INVALID_BODY");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.length;
      if (size > limit) {
        await reader.cancel();
        return fail("PAYMENT_BODY_TOO_LARGE", 413);
      }
      chunks.push(item.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.length;
  }
  return bytes;
}
function parse(bytes: Uint8Array): Obj {
  try {
    return obj(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
  } catch {
    return fail("PAYMENT_INVALID_BODY");
  }
}
const exact = (b: Obj, keys: string[]) =>
  Object.keys(b).length === keys.length &&
  keys.every((k) => Object.hasOwn(b, k));
function envValue(env: Env, key: string) {
  const value = env(key);
  if (!value) return fail("PAYMENT_NOT_CONFIGURED", 503);
  return value;
}
export function providerConfig(env: Env) {
  const key = envValue(env, "RAZORPAY_KEY_ID"),
    secret = envValue(env, "RAZORPAY_KEY_SECRET"),
    mode = envValue(env, "RAZORPAY_MODE");
  if (
    !["test", "live"].includes(mode) ||
    !key.startsWith("rzp_" + mode + "_") ||
    secret.length < 8
  )
    return fail("PAYMENT_NOT_CONFIGURED", 503);
  // Explicit independent live switch plus matching DB mode and enabled config.
  if (mode === "live" && env("RAZORPAY_LIVE_APPROVED") !== "true")
    return fail("PAYMENT_NOT_CONFIGURED", 503);
  return { key, secret, mode };
}
function dbEnv(env: Env) {
  return {
    url: envValue(env, "SUPABASE_URL").replace(/\/$/, ""),
    role: envValue(env, "SUPABASE_SERVICE_ROLE_KEY"),
  };
}
async function safeFetch(fetcher: Fetcher, url: string, init: RequestInit) {
  try {
    return await fetcher(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(7500),
    });
  } catch {
    return fail("PAYMENT_NETWORK_UNCERTAIN", 503);
  }
}
async function actor(req: Request, env: Env, fetcher: Fetcher) {
  const auth = req.headers.get("authorization");
  if (
    !auth ||
    !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)
  )
    return fail("PAYMENT_AUTH_REQUIRED", 401);
  const db = dbEnv(env);
  const r = await safeFetch(fetcher, db.url + "/auth/v1/user", {
    headers: { apikey: db.role, Authorization: auth },
  });
  if (!r.ok) return fail("PAYMENT_AUTH_REQUIRED", 401);
  const u = obj(await r.json());
  if (
    !match(u.id, uuid) ||
    (u.is_anonymous !== undefined && typeof u.is_anonymous !== "boolean")
  )
    return fail("PAYMENT_AUTH_REQUIRED", 401);
  return { p_uid: u.id, p_guest: u.is_anonymous === true };
}
async function rpc(
  env: Env,
  fetcher: Fetcher,
  name: string,
  args: Obj,
): Promise<Obj> {
  const db = dbEnv(env);
  const r = await safeFetch(fetcher, db.url + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: db.role,
      Authorization: "Bearer " + db.role,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!r.ok) {
    // Only bounded known DB error labels; never expose database details or provider payload.
    let code = "PAYMENT_BACKEND_UNAVAILABLE";
    try {
      const x = obj(await r.json());
      if (
        match(
          x.message,
          /^(PAYMENT_(ORDER_NOT_FOUND|AUTH_REQUIRED|DISABLED|RESERVATION_INVALID|NOT_ELIGIBLE|GATEWAY_NOT_READY|GATEWAY_MISMATCH|EVENT_CONFLICT))$/,
        )
      )
        code = x.message;
    } catch {
      /* no debug output */
    }
    return fail(
      code,
      code === "PAYMENT_ORDER_NOT_FOUND"
        ? 404
        : code === "PAYMENT_AUTH_REQUIRED"
          ? 401
          : code === "PAYMENT_BACKEND_UNAVAILABLE"
            ? 503
            : 409,
    );
  }
  return obj(await r.json());
}
function gateway(x: Obj): Gateway {
  if (
    !match(x.receipt, receiptID) ||
    typeof x.action !== "string" ||
    typeof x.status !== "string" ||
    !match(x.order_number, reference) ||
    !match(x.amount_paise, /^[1-9][0-9]{0,15}$/) ||
    x.currency !== "INR" ||
    !["test", "live"].includes(String(x.mode)) ||
    typeof x.review_required !== "boolean" ||
    !Number.isSafeInteger(x.created_at_epoch) ||
    !(x.gateway_order_id === null || match(x.gateway_order_id, orderID)) ||
    !(x.gateway_payment_id === null || match(x.gateway_payment_id, paymentID))
  )
    return fail("PAYMENT_BACKEND_UNAVAILABLE", 503);
  return x as unknown as Gateway;
}
const integer = (x: unknown): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
function providerOrder(x: unknown): ProviderOrder {
  const o = obj(x);
  if (
    !match(o.id, orderID) ||
    !match(o.receipt, receiptID) ||
    !integer(o.amount) ||
    !integer(o.amount_paid) ||
    !integer(o.amount_due) ||
    typeof o.currency !== "string" ||
    !["created", "attempted", "paid"].includes(String(o.status))
  )
    return fail("PAYMENT_PROVIDER_MISMATCH", 502);
  return o as unknown as ProviderOrder;
}
export function validateProviderPayment(
  x: unknown,
  order: ProviderOrder,
  expected?: Gateway,
): ProviderPayment {
  const p = obj(x);
  if (
    !match(p.id, paymentID) ||
    p.order_id !== order.id ||
    !integer(p.amount) ||
    p.amount !== order.amount ||
    p.currency !== "INR" ||
    order.currency !== "INR" ||
    !["captured", "authorized", "failed"].includes(String(p.status)) ||
    typeof p.captured !== "boolean" ||
    (p.status === "captured" &&
      (p.captured !== true ||
        order.status !== "paid" ||
        order.amount_paid !== p.amount ||
        order.amount_due !== 0)) ||
    (p.status !== "captured" && p.captured)
  )
    return fail("PAYMENT_PROVIDER_MISMATCH", 502);
  if (
    expected &&
    (order.receipt !== expected.receipt ||
      order.id !== expected.gateway_order_id ||
      String(order.amount) !== expected.amount_paise ||
      expected.currency !== order.currency)
  )
    return fail("PAYMENT_PROVIDER_MISMATCH", 502);
  return p as unknown as ProviderPayment;
}
function client(env: Env, fetcher: Fetcher) {
  const cfg = providerConfig(env);
  async function request(path: string, body?: Obj): Promise<Obj> {
    const r = await safeFetch(fetcher, "https://api.razorpay.com/v1" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Basic " + btoa(cfg.key + ":" + cfg.secret),
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!r.ok) return fail("PAYMENT_PROVIDER_UNAVAILABLE", 503);
    return obj(await r.json());
  }
  return { ...cfg, request };
}
async function process(
  env: Env,
  fetcher: Fetcher,
  order: ProviderOrder,
  p: ProviderPayment,
  mode: string,
  event: string,
  digest: string,
  uid?: string,
) {
  return rpc(env, fetcher, "apply_gateway_event", {
    p_event: event,
    p_hash: digest,
    p_receipt: order.receipt,
    p_gateway_order: order.id,
    p_gateway_payment: p.id,
    p_amount: p.amount,
    p_currency: p.currency,
    p_status: p.status,
    p_mode: mode,
    ...(uid ? { p_uid: uid } : {}),
  });
}
async function reconcileBound(
  env: Env,
  fetcher: Fetcher,
  r: ReturnType<typeof client>,
  o: ProviderOrder,
  ctx: Gateway,
  uid: string,
) {
  if (o.status === "created") return null;
  const result = await r.request("/orders/" + o.id + "/payments");
  if (!Array.isArray(result.items))
    return fail("PAYMENT_PROVIDER_MISMATCH", 502);
  const candidates = result.items
    .map(obj)
    .filter((p) => p.status === "captured" || p.status === "authorized");
  let candidate =
    candidates.find((p) => p.status === "captured") ??
    candidates.find((p) => p.status === "authorized");
  if (!candidate && ctx.status === "authorized" && ctx.gateway_payment_id)
    candidate = await r.request("/payments/" + ctx.gateway_payment_id);
  if (!candidate) {
    if (o.status === "paid") return fail("PAYMENT_PROVIDER_MISMATCH", 502);
    return null;
  }
  const p = validateProviderPayment(candidate, o, ctx);
  // Same provider entity/status leads to same event key and digest.
  const event = "reconcile:" + p.id + ":" + p.status;
  return process(
    env,
    fetcher,
    o,
    p,
    r.mode,
    event,
    await hash(enc.encode(event + ":" + o.id + ":" + p.amount)),
    uid,
  );
}
export async function createPayment(
  req: Request,
  env: Env,
  fetcher: Fetcher,
): Promise<Obj> {
  const who = await actor(req, env, fetcher),
    body = parse(await bounded(req, 4096));
  if (!exact(body, ["order_number"]) || !match(body.order_number, reference))
    return fail("PAYMENT_INVALID_BODY");
  const r = client(env, fetcher);
  let ctx = gateway(
    await rpc(env, fetcher, "begin_gateway", {
      ...who,
      p_number: body.order_number,
      p_mode: r.mode,
    }),
  );
  if (ctx.mode !== r.mode) return fail("PAYMENT_DISABLED", 409);

  let remote: ProviderOrder;
  if (ctx.action === "create") {
    // POST once only. A timeout/HTTP error is ambiguous; never a blind retry.
    remote = providerOrder(
      await r.request("/orders", {
        amount: Number(ctx.amount_paise),
        currency: "INR",
        receipt: ctx.receipt,
        partial_payment: false,
      }),
    );
  } else if (ctx.action === "recover") {
    // Documented time and pagination parameters. Exact receipt match only;
    // no second POST even if bounded lookup misses or the request never arrived.
    let found: ProviderOrder | undefined;
    for (let page = 0; page < 3 && !found; page++) {
      const list = await r.request(
        "/orders?from=" +
          Math.max(0, ctx.created_at_epoch - 120) +
          "&count=100&skip=" +
          page * 100,
      );
      if (!Array.isArray(list.items))
        return fail("PAYMENT_PROVIDER_MISMATCH", 502);
      const matches = list.items
        .map(obj)
        .filter((x) => x.receipt === ctx.receipt);
      if (matches.length > 1) return fail("PAYMENT_CREATION_UNCERTAIN", 409);
      if (matches.length === 1) found = providerOrder(matches[0]);
      if (list.items.length < 100) break;
    }
    if (!found) return fail("PAYMENT_CREATION_UNCERTAIN", 409);
    remote = found;
  } else if (
    (ctx.action === "ready" || ctx.action === "processing") &&
    ctx.gateway_order_id
  ) {
    remote = providerOrder(await r.request("/orders/" + ctx.gateway_order_id));
  } else return fail("PAYMENT_BACKEND_UNAVAILABLE", 503);
  if (
    remote.receipt !== ctx.receipt ||
    String(remote.amount) !== ctx.amount_paise ||
    remote.currency !== "INR" ||
    (ctx.gateway_order_id && remote.id !== ctx.gateway_order_id)
  )
    return fail("PAYMENT_PROVIDER_MISMATCH", 502);
  ctx = gateway(
    await rpc(env, fetcher, "attach_gateway", {
      ...who,
      p_receipt: remote.receipt,
      p_gateway_order: remote.id,
      p_amount: remote.amount,
      p_currency: remote.currency,
      p_mode: r.mode,
    }),
  );
  const reconciliation = await reconcileBound(
    env,
    fetcher,
    r,
    remote,
    ctx,
    who.p_uid,
  );
  if (reconciliation) return { status: "processing" };
  if (ctx.action !== "ready" || remote.status === "paid")
    return { status: "processing" };
  return {
    status: "ready",
    key_id: r.key,
    gateway_order_id: remote.id,
    amount_paise: String(remote.amount),
    currency: "INR",
    mode: r.mode,
  };
}
export async function verifyPayment(
  req: Request,
  env: Env,
  fetcher: Fetcher,
): Promise<Obj> {
  const who = await actor(req, env, fetcher),
    b = parse(await bounded(req, 4096));
  if (
    !exact(b, [
      "order_number",
      "razorpay_order_id",
      "razorpay_payment_id",
      "razorpay_signature",
    ]) ||
    !match(b.order_number, reference) ||
    !match(b.razorpay_order_id, orderID) ||
    !match(b.razorpay_payment_id, paymentID) ||
    !match(b.razorpay_signature, signature)
  )
    return fail("PAYMENT_INVALID_BODY");
  const r = client(env, fetcher);
  const ctx = gateway(
    await rpc(env, fetcher, "gateway_context", {
      ...who,
      p_number: b.order_number,
    }),
  );
  if (
    ctx.mode !== r.mode ||
    ctx.gateway_order_id !== b.razorpay_order_id ||
    !ctx.gateway_order_id ||
    !(await verifyCheckoutSignature(
      r.secret,
      ctx.gateway_order_id,
      b.razorpay_payment_id,
      b.razorpay_signature,
    ))
  )
    return fail("PAYMENT_SIGNATURE_INVALID", 401);
  const payment = await r.request("/payments/" + b.razorpay_payment_id);
  if (payment.id !== b.razorpay_payment_id)
    return fail("PAYMENT_PROVIDER_MISMATCH", 502);
  const order = providerOrder(
    await r.request("/orders/" + ctx.gateway_order_id),
  );
  const p = validateProviderPayment(payment, order, ctx);
  const event = "verify:" + p.id + ":" + p.status;
  await process(
    env,
    fetcher,
    order,
    p,
    r.mode,
    event,
    await hash(enc.encode(event + ":" + order.id + ":" + p.amount)),
    who.p_uid,
  );
  // UI must reload the owned database order after this acknowledgement.
  return { status: "verified" };
}
export async function webhook(
  req: Request,
  env: Env,
  fetcher: Fetcher,
): Promise<Obj> {
  const secret = envValue(env, "RAZORPAY_WEBHOOK_SECRET"),
    raw = await bounded(req);
  const sig = req.headers.get("x-razorpay-signature");
  if (!(await verifyHmac(secret, raw, sig)))
    return fail("PAYMENT_SIGNATURE_INVALID", 401);
  const id = req.headers.get("x-razorpay-event-id");
  if (!match(id, /^[A-Za-z0-9_-]{1,140}$/))
    return fail("PAYMENT_EVENT_INVALID");
  const b = parse(raw),
    event = "wh:" + id,
    digest = await hash(raw);
  if (
    !["payment.captured", "payment.authorized", "payment.failed"].includes(
      String(b.event),
    )
  ) {
    await rpc(env, fetcher, "apply_gateway_event", {
      p_event: event,
      p_hash: digest,
      p_receipt: null,
      p_gateway_order: null,
      p_gateway_payment: null,
      p_amount: null,
      p_currency: null,
      p_status: "ignored",
      p_mode: null,
    });
    return { status: "acknowledged" };
  }
  const entity = obj(obj(obj(b.payload).payment).entity);
  if (!match(entity.id, paymentID) || !match(entity.order_id, orderID))
    return fail("PAYMENT_EVENT_INVALID");
  const r = client(env, fetcher),
    payment = await r.request("/payments/" + entity.id);
  if (payment.id !== entity.id || payment.order_id !== entity.order_id)
    return fail("PAYMENT_PROVIDER_MISMATCH", 502);
  const orderRaw = await r.request("/orders/" + entity.order_id);
  // Merchant-wide unrelated orders need not use our generated receipt format.
  // A local payment row always precedes provider POST; ignore unrelated receipt.
  if (!match(orderRaw.receipt, receiptID)) {
    await rpc(env, fetcher, "apply_gateway_event", {
      p_event: event,
      p_hash: digest,
      p_receipt: null,
      p_gateway_order: null,
      p_gateway_payment: null,
      p_amount: null,
      p_currency: null,
      p_status: "ignored",
      p_mode: null,
    });
    return { status: "acknowledged" };
  }
  const order = providerOrder(orderRaw);
  const p = validateProviderPayment(payment, order);
  // Process fresh provider status rather than trusting delayed event status.
  await process(env, fetcher, order, p, r.mode, event, digest);
  return { status: "acknowledged" };
}
export function handler(
  kind: "create" | "verify" | "webhook",
  env: Env,
  fetcher: Fetcher = fetch,
) {
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get("origin");
    const allow = (env("PAYMENT_ALLOWED_ORIGINS") ?? "http://localhost:5173")
      .split(",")
      .map((x) => x.trim());
    const cors: Record<string, string> = {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      Vary: "Origin",
      "Access-Control-Allow-Headers":
        "authorization,apikey,content-type,x-client-info",
      "Access-Control-Allow-Methods": "POST,OPTIONS",
    };
    if (origin && allow.includes(origin))
      cors["Access-Control-Allow-Origin"] = origin;
    const reply = (body: Obj, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: cors });
    if (kind !== "webhook" && origin && !allow.includes(origin))
      return reply({ code: "PAYMENT_ORIGIN_DENIED" }, 403);
    if (req.method === "OPTIONS" && kind !== "webhook")
      return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST")
      return reply({ code: "PAYMENT_METHOD_NOT_ALLOWED" }, 405);
    try {
      return reply(
        await (
          kind === "create"
            ? createPayment
            : kind === "verify"
              ? verifyPayment
              : webhook
        )(req, env, fetcher),
      );
    } catch (e) {
      const code =
        e instanceof PaymentError ? e.code : "PAYMENT_BACKEND_UNAVAILABLE";
      const status = e instanceof PaymentError ? e.status : 503;
      // A valid signed delivery that cannot commit must remain retryable.
      return reply(
        { code },
        kind === "webhook" && status !== 400 && status !== 401 && status !== 413
          ? 503
          : status,
      );
    }
  };
}
