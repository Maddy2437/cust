import { supabase } from "@/lib/supabase";
import type { Json } from "@/types/database";
export type CartLine = {
  variantId: string;
  productId: string;
  quantity: number;
  name: string | null;
  slug: string | null;
  size: string | null;
  color: string | null;
  imagePath: string | null;
  pricePaise: string | null;
  addedPricePaise: string | null;
  limit: number;
};
export type SavedProduct = {
  productId: string;
  name: string | null;
  slug: string | null;
  imagePath: string | null;
  pricePaise: string | null;
  available: boolean;
};
export type ShoppingState = { cart: CartLine[]; wishlist: SavedProduct[] };
export const emptyShopping: ShoppingState = { cart: [], wishlist: [] };
export type Change = {
  action:
    | "add"
    | "set"
    | "remove"
    | "clear"
    | "wish_add"
    | "wish_remove"
    | "wish_move";
  productId?: string;
  variantId?: string;
  quantity?: number;
};
function client() {
  if (!supabase) throw Error("Store connection is not configured.");
  return supabase;
}
function record(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}
function nullable(x: unknown): x is string | null {
  return x === null || typeof x === "string";
}
function money(x: unknown): x is string | null {
  return x === null || (typeof x === "string" && /^[1-9][0-9]{0,18}$/.test(x));
}
function isCart(x: unknown): x is CartLine {
  return (
    record(x) &&
    typeof x.variantId === "string" &&
    typeof x.productId === "string" &&
    typeof x.quantity === "number" &&
    Number.isSafeInteger(x.quantity) &&
    x.quantity > 0 &&
    typeof x.limit === "number" &&
    Number.isInteger(x.limit) &&
    x.limit >= 0 &&
    x.limit <= 10 &&
    nullable(x.name) &&
    nullable(x.slug) &&
    nullable(x.size) &&
    nullable(x.color) &&
    nullable(x.imagePath) &&
    money(x.pricePaise) &&
    money(x.addedPricePaise)
  );
}
function isSaved(x: unknown): x is SavedProduct {
  return (
    record(x) &&
    typeof x.productId === "string" &&
    nullable(x.name) &&
    nullable(x.slug) &&
    nullable(x.imagePath) &&
    money(x.pricePaise) &&
    typeof x.available === "boolean"
  );
}
export function decodeShopping(x: Json): ShoppingState {
  if (
    !record(x) ||
    !Array.isArray(x.cart) ||
    !x.cart.every(isCart) ||
    !Array.isArray(x.wishlist) ||
    !x.wishlist.every(isSaved)
  )
    throw Error("SHOP_INVALID_RESPONSE");
  return { cart: x.cart, wishlist: x.wishlist };
}
export async function getShopping() {
  const r = await client().rpc("shopping_state");
  if (r.error) throw Error(r.error.message);
  return decodeShopping(r.data);
}
export async function changeShopping(c: Change) {
  const r = await client().rpc("shopping_change", {
    p_action: c.action,
    ...(c.productId ? { p_product: c.productId } : {}),
    ...(c.variantId ? { p_variant: c.variantId } : {}),
    ...(c.quantity !== undefined ? { p_quantity: c.quantity } : {}),
  });
  if (r.error) throw Error(r.error.message);
}
const ticketKey = "storefront-guest-transfer-v1";
type Ticket = { token: string; expires: number };
export function clearTransfer() {
  try {
    localStorage.removeItem(ticketKey);
  } catch {
    /* unavailable browser storage */
  }
}
function getTransfer(): Ticket | null {
  try {
    const raw = localStorage.getItem(ticketKey);
    if (!raw) return null;
    const x = JSON.parse(raw);
    if (
      !record(x) ||
      typeof x.token !== "string" ||
      typeof x.expires !== "number" ||
      x.expires <= Date.now()
    ) {
      clearTransfer();
      return null;
    }
    return { token: x.token, expires: x.expires };
  } catch {
    return null;
  }
}
// Called only from explicit login/registration. The server authenticates the
// guest and binds the capability to the intended, subsequently verified email.
export async function prepareTransfer(email: string) {
  const db = client();
  const current = await db.auth.getSession();
  if (current.error) throw Error("SHOP_AUTH_REQUIRED");
  if (!current.data.session?.user.is_anonymous) return;
  const r = await db.rpc("prepare_guest_transfer", { p_email: email });
  if (r.error) throw Error(r.error.message);
  if (!r.data) {
    clearTransfer();
    return;
  }
  // If persistence fails, do not replace the guest session and lose the bag.
  localStorage.setItem(
    ticketKey,
    JSON.stringify({
      token: r.data,
      expires: Date.now() + 24 * 60 * 60 * 1000,
    }),
  );
}
export async function claimTransfer() {
  const ticket = getTransfer();
  if (!ticket) return "";
  const r = await client().rpc("claim_guest_transfer", {
    p_token: ticket.token,
  });
  if (r.error) throw Error(r.error.message);
  const x = r.data;
  if (
    !record(x) ||
    typeof x.dropped !== "number" ||
    typeof x.adjusted !== "number"
  )
    throw Error("SHOP_INVALID_RESPONSE");
  // Another tab might prepare a newer transfer while this request was pending.
  if (getTransfer()?.token === ticket.token) clearTransfer();
  return x.dropped || x.adjusted
    ? "Guest shopping bag merged. Unavailable items were removed and quantities adjusted to current stock."
    : "Your guest bag and wishlist have been saved to your account.";
}
export function shoppingError(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m.includes("SHOP_STOCK_CHANGED"))
    return "Not enough stock for that quantity. Your bag has been refreshed.";
  if (m.includes("SHOP_UNAVAILABLE"))
    return "This selection is no longer available.";
  if (m.includes("SHOP_NOT_SAVED") || m.includes("SHOP_NOT_IN_CART"))
    return "This item has already changed. Refresh and try again.";
  if (m.includes("SHOP_INVALID"))
    return "This selection could not be validated. Please try again.";
  if (m.includes("SHOP_AUTH") || m.includes("SHOP_GUEST"))
    return "Your shopping session needs to be restored. Please retry.";
  return "The store could not complete this request. Please refresh and try again.";
}
