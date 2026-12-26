import { currency } from "@/features/storefront/filters";
import { supabase } from "@/lib/supabase";
import type { Json } from "@/types/database";

export type Delivery = {
  recipient: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  region: string;
  postal_code: string;
  country: string;
};
export type Address = Delivery & { id: string; is_default: boolean };
export type Selection =
  { p_address_id: string } | { p_guest_address: Delivery };
export type Line = {
  product_id: string;
  variant_id: string;
  name: string;
  sku: string;
  size: string | null;
  color: string | null;
  quantity: number;
  unit_price_paise: string;
  line_subtotal_paise: string;
  tax_paise: string | null;
  added_price_paise?: string | null;
};
export type PaymentMethod = "online" | "cod";
export type Quote = {
  payment_method: PaymentMethod;
  payment_mode?: "test" | "live" | null;
  payment_fee_paise: string | null;
  ready: boolean;
  address: Delivery;
  lines: Line[];
  subtotal_paise: string;
  shipping_paise: string | null;
  tax_paise: string | null;
  total_paise: string | null;
  reservation_minutes: number | null;
  digest: string | null;
};
export type Receipt = {
  order_number: string;
  status: string;
  total_paise: string;
  reservation_expires_at: string | null;
};
export type Order = Receipt & {
  created_at: string;
  payment_status: string;
  delivery_status?: string;
};
export type Shipment = {
  status: string;
  courier: string | null;
  awb: string | null;
  dispatch_at: string | null;
  estimated_delivery_date: string | null;
  delivered_at: string | null;
  tracking_url: string | null;
  note: string | null;
};
export type DeliveryEvent = {
  status: string;
  action: string;
  note: string | null;
  created_at: string;
};
export function safeTrackingURL(raw: string | null | undefined): string | null {
  if (
    !raw ||
    raw.length > 2048 ||
    !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?(?::[0-9]{1,5})?(?:[/?#].*)?$/i.test(raw) ||
    /[\s\\]/.test(raw) ||
    Array.from(raw).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      u.hostname.length <= 253 &&
      u.port !== "0" &&
      u.hostname.includes(".")
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export type Detail = Order & {
  payment_method?: PaymentMethod | null;
  payment_mode?: "test" | "live" | null;
  payment_fee_paise?: string;
  can_pay?: boolean;
  address: Delivery;
  subtotal_paise: string;
  shipping_paise: string;
  tax_paise: string;
  discount_paise: string;
  lines: Line[];
  history: { status: string; created_at: string; note: string | null }[];
  can_cancel: boolean;
  shipment?: Shipment | null;
  delivery_history?: DeliveryEvent[];
};
function client() {
  if (!supabase) throw Error("CHECKOUT_AUTH_REQUIRED");
  return supabase;
}
function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
const str = (x: unknown): x is string => typeof x === "string";
const nullable = (x: unknown): x is string | null => x === null || str(x);
const money = (x: unknown): x is string => str(x) && /^[0-9]{1,19}$/.test(x);
const nullableMoney = (x: unknown): x is string | null =>
  x === null || money(x);
function delivery(x: unknown): x is Delivery {
  return (
    record(x) &&
    [
      "recipient",
      "phone",
      "line1",
      "city",
      "region",
      "postal_code",
      "country",
    ].every((k) => str(x[k])) &&
    nullable(x.line2) &&
    nullable(x.landmark)
  );
}
function address(x: unknown): x is Address {
  return (
    record(x) && str(x.id) && typeof x.is_default === "boolean" && delivery(x)
  );
}
function line(x: unknown): x is Line {
  return (
    record(x) &&
    ["product_id", "variant_id", "name", "sku"].every((k) => str(x[k])) &&
    nullable(x.size) &&
    nullable(x.color) &&
    Number.isInteger(x.quantity) &&
    Number(x.quantity) > 0 &&
    money(x.unit_price_paise) &&
    money(x.line_subtotal_paise) &&
    nullableMoney(x.tax_paise) &&
    (x.added_price_paise === undefined || nullableMoney(x.added_price_paise))
  );
}
function quote(x: unknown): x is Quote {
  return (
    record(x) &&
    typeof x.ready === "boolean" &&
    (x.payment_method === "online" || x.payment_method === "cod") &&
    nullableMoney(x.payment_fee_paise) &&
    (x.payment_mode === undefined ||
      x.payment_mode === null ||
      x.payment_mode === "test" ||
      x.payment_mode === "live") &&
    delivery(x.address) &&
    Array.isArray(x.lines) &&
    x.lines.length > 0 &&
    x.lines.every(line) &&
    money(x.subtotal_paise) &&
    nullableMoney(x.shipping_paise) &&
    nullableMoney(x.tax_paise) &&
    nullableMoney(x.total_paise) &&
    (x.ready
      ? str(x.digest) &&
        /^[a-f0-9]{64}$/.test(x.digest) &&
        Number.isInteger(x.reservation_minutes) &&
        money(x.shipping_paise) &&
        money(x.tax_paise) &&
        money(x.total_paise)
      : x.digest === null &&
        x.total_paise === null &&
        x.shipping_paise === null &&
        x.tax_paise === null &&
        x.reservation_minutes === null)
  );
}
function receipt(x: unknown): x is Receipt {
  return (
    record(x) &&
    str(x.order_number) &&
    str(x.status) &&
    money(x.total_paise) &&
    nullable(x.reservation_expires_at)
  );
}
function order(x: unknown): x is Order {
  return (
    record(x) &&
    str(x.created_at) &&
    str(x.payment_status) &&
    (x.delivery_status === undefined || str(x.delivery_status)) &&
    receipt(x)
  );
}
function shipment(x: unknown): x is Shipment | null {
  return (
    x === null ||
    (record(x) &&
      str(x.status) &&
      [
        "courier",
        "awb",
        "dispatch_at",
        "estimated_delivery_date",
        "delivered_at",
        "tracking_url",
        "note",
      ].every((k) => nullable(x[k])))
  );
}
function detail(x: unknown): x is Detail {
  return (
    record(x) &&
    delivery(x.address) &&
    money(x.subtotal_paise) &&
    money(x.shipping_paise) &&
    money(x.tax_paise) &&
    money(x.discount_paise) &&
    Array.isArray(x.lines) &&
    x.lines.every(line) &&
    Array.isArray(x.history) &&
    x.history.every(
      (y) =>
        record(y) && str(y.status) && str(y.created_at) && nullable(y.note),
    ) &&
    (x.shipment === undefined || shipment(x.shipment)) &&
    (x.delivery_history === undefined ||
      (Array.isArray(x.delivery_history) &&
        x.delivery_history.every(
          (y) =>
            record(y) &&
            str(y.status) &&
            str(y.action) &&
            str(y.created_at) &&
            nullable(y.note),
        ))) &&
    typeof x.can_cancel === "boolean" &&
    (x.can_pay === undefined ||
      x.can_pay === null ||
      typeof x.can_pay === "boolean") &&
    (x.payment_method === undefined ||
      x.payment_method === null ||
      x.payment_method === "online" ||
      x.payment_method === "cod") &&
    (x.payment_fee_paise === undefined || money(x.payment_fee_paise)) &&
    (x.payment_mode === undefined ||
      x.payment_mode === null ||
      x.payment_mode === "test" ||
      x.payment_mode === "live") &&
    order(x)
  );
}
function checked<T>(
  x: { data: Json; error: { message: string } | null },
  predicate: (v: unknown) => v is T,
): T {
  if (x.error) throw Error(x.error.message);
  if (!predicate(x.data)) throw Error("CHECKOUT_INVALID_RESPONSE");
  return x.data;
}
const addresses = (x: unknown): x is Address[] =>
  Array.isArray(x) && x.every(address);
export async function getAddresses() {
  return checked(await client().rpc("customer_addresses"), addresses);
}
export async function changeAddress(
  action: "save" | "delete" | "default",
  id?: string,
  data?: Delivery,
  makeDefault = false,
) {
  return checked(
    await client().rpc("change_address", {
      p_action: action,
      ...(id ? { p_id: id } : {}),
      ...(data ? { p_address: data } : {}),
      p_default: makeDefault,
    }),
    addresses,
  );
}
export async function getPaymentMethods() {
  const response = await client().rpc("payment_methods");
  // During a code-first rollout a missing new RPC must fail closed. Other
  // errors (auth, network, authorization) remain visible and retryable.
  if (response.error?.code === "PGRST202")
    return { online_enabled: false, cod_enabled: false };
  return checked(
    response,
    (x): x is { online_enabled: boolean; cod_enabled: boolean } =>
      record(x) &&
      typeof x.online_enabled === "boolean" &&
      typeof x.cod_enabled === "boolean",
  );
}
export async function getQuote(selection: Selection, method: PaymentMethod) {
  const response = await client().rpc("payment_checkout_quote", {
    ...selection,
    p_method: method,
  });
  if (response.error?.code === "PGRST202") {
    // Preserve read-only address/cart review on the previous Day 6 schema,
    // but never create a legacy order or expose a payable total.
    const prior = await client().rpc("checkout_quote", selection);
    if (prior.error) throw Error(prior.error.message);
    if (!record(prior.data)) throw Error("CHECKOUT_INVALID_RESPONSE");
    const disabled = {
      ...prior.data,
      payment_method: method,
      payment_mode: null,
      payment_fee_paise: null,
      ready: false,
      shipping_paise: null,
      tax_paise: null,
      total_paise: null,
      reservation_minutes: null,
      digest: null,
    };
    if (!quote(disabled)) throw Error("CHECKOUT_INVALID_RESPONSE");
    return disabled;
  }
  return checked(response, quote);
}
export async function createOrder(
  key: string,
  digest: string,
  selection: Selection,
  method: PaymentMethod,
) {
  return checked(
    await client().rpc("create_payment_checkout", {
      p_method: method,
      p_key: key,
      p_digest: digest,
      ...selection,
    }),
    receipt,
  );
}
export async function lookupOrder(key: string) {
  return checked(
    await client().rpc("lookup_checkout", { p_key: key }),
    (x): x is Receipt | null => x === null || receipt(x),
  );
}
export async function getOrders(offset = 0) {
  return checked(
    await client().rpc("customer_orders", { p_limit: 25, p_offset: offset }),
    (x): x is Order[] => Array.isArray(x) && x.every(order),
  );
}
export async function getOrder(number: string) {
  return checked(
    await client().rpc("customer_order", { p_number: number }),
    (x): x is Detail | null => x === null || detail(x),
  );
}
export async function cancelOrder(number: string) {
  return checked(
    await client().rpc("cancel_checkout", { p_number: number }),
    receipt,
  );
}
export function checkoutError(e: unknown) {
  const code = e instanceof Error ? e.message : "";
  const messages: Record<string, string> = {
    COD_AMOUNT_INELIGIBLE:
      "Cash on delivery is unavailable for this order amount. Choose another payment method.",
    PAYMENT_METHOD_INVALID: "Choose a valid payment method.",
    PAYMENT_AMOUNT_INVALID: "This order amount is unavailable for payment.",
    CHECKOUT_AUTH_REQUIRED:
      "Your shopping session is no longer valid. Return to your bag and restore your session.",
    ADDRESS_MEMBER_REQUIRED:
      "Please sign in with a confirmed customer email to save addresses.",
    ADDRESS_PIN_INVALID: "Enter a valid six-digit Indian PIN code.",
    ADDRESS_PHONE_INVALID: "Enter a valid ten-digit Indian mobile number.",
    ADDRESS_COUNTRY_INVALID: "Delivery is currently available only in India.",
    ADDRESS_INVALID: "Check all required address fields and their lengths.",
    ADDRESS_NOT_FOUND: "This address is unavailable. Choose another address.",
    CHECKOUT_EMPTY: "Your bag is empty. Return to your bag.",
    CHECKOUT_CART_CHANGED:
      "Stock or availability has changed. Review your shopping bag before trying again.",
    CHECKOUT_REVIEW_CHANGED:
      "Prices, stock, address or checkout settings have changed. Review the order again before submitting.",
    CHECKOUT_NOT_CONFIGURED:
      "Shipping and tax configuration is not available. Orders cannot be submitted yet.",
    CHECKOUT_KEY_CONFLICT:
      "This checkout attempt may already have completed. Check its status before reviewing again.",
    CHECKOUT_TOO_MANY_ITEMS:
      "Your bag contains too many separate items. Reduce the number of items.",
    ORDER_NOT_FOUND: "This order is not available in your shopping session.",
    ORDER_CANCEL_UNAVAILABLE: "This order cannot be cancelled here.",
  };
  return (
    messages[code] ??
    "The request could not be verified. Please retry. If you submitted an order, check its status first."
  );
}
// Only an opaque idempotency key, scoped to the authenticated identity; no address,
// quote digest, customer details or auth token persists in browser storage.
export function attemptKey(userId: string) {
  return "store-checkout-attempt:" + userId;
}
export function getAttempt(userId: string) {
  const key = localStorage.getItem(attemptKey(userId));
  if (key && !/^[a-f0-9-]{36}$/.test(key))
    throw Error("CHECKOUT_INVALID_RESPONSE");
  return key;
}
export function ensureAttempt(userId: string) {
  const existing = getAttempt(userId);
  if (existing) return existing;
  const key = crypto.randomUUID();
  localStorage.setItem(attemptKey(userId), key);
  return key;
}
export function clearAttempt(userId: string, key: string) {
  if (getAttempt(userId) === key) localStorage.removeItem(attemptKey(userId));
}

export const formatMoney = (p: string | null) =>
  p === null ? "Not configured" : currency(BigInt(p));
