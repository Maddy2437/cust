import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Heart,
  Minus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import {
  Crumbs,
  Empty,
  LoadError,
  SecureImage,
  useImages,
} from "@/features/storefront/components";
import { currency } from "@/features/storefront/filters";
import { useShopping } from "./context";
import type { CartLine } from "./api";
const format = (value: bigint | string) => currency(BigInt(value));
const valid = (item: CartLine) =>
  item.pricePaise !== null && item.limit > 0 && item.quantity <= item.limit;
function Continue() {
  return (
    <Link className="text-link" to="/shop">
      <ArrowLeft size={16} /> Continue shopping
    </Link>
  );
}
function MergeNotice() {
  const s = useShopping();
  if (!s.mergeError) return null;
  return (
    <div role="alert" className="shopping-warning">
      We couldn't merge your previous guest shopping state. Your current
      account's bag is still separate.{" "}
      <button className="text-button" onClick={() => void s.refresh()}>
        Retry merge
      </button>{" "}
      <button className="text-button" onClick={s.dismissMerge}>
        Dismiss pending transfer
      </button>
    </div>
  );
}
export function CartPage() {
  const s = useShopping(),
    items = s.state.cart;
  const photos = useImages(items.map((x) => x.imagePath ?? ""));
  const [confirmClear, setConfirmClear] = useState(false);
  const count = items.reduce((n, x) => n + x.quantity, 0);
  const subtotal = items
    .filter(valid)
    .reduce((sum, x) => sum + BigInt(x.pricePaise!) * BigInt(x.quantity), 0n);
  const hasInvalid = items.some((x) => !valid(x));
  return (
    <div className="page-shell shopping-page">
      <Crumbs items={[{ label: "Shopping bag" }]} />
      <div className="shopping-heading">
        <div>
          <h1>Your shopping bag</h1>
          <p>
            {s.loading
              ? "Checking your bag…"
              : count === 0
                ? "Your next favourite style awaits."
                : count +
                  " " +
                  (count === 1 ? "item" : "items") +
                  " in your bag"}
          </p>
        </div>
        <Continue />
      </div>
      <MergeNotice />
      {s.loading && !items.length ? (
        <div role="status" className="shopping-loading">
          <span className="skeleton line" />
          Loading shopping bag…
        </div>
      ) : s.error ? (
        <LoadError text={s.error} retry={() => void s.refresh()} />
      ) : !items.length ? (
        <Empty
          title="Your bag is empty"
          action={
            <Link className="primary-button" to="/shop">
              Explore the collection <ArrowRight size={17} />
            </Link>
          }
        >
          Find a style you love and choose your size and colour.
        </Empty>
      ) : (
        <div className="bag-grid">
          <section className="bag-items" aria-label="Bag items">
            <div className="bag-list-heading">
              <span>Product</span>
              <div>
                <button
                  className="text-button"
                  disabled={s.busy || s.loading}
                  onClick={() => void s.refresh()}
                >
                  <RefreshCw size={14} /> Refresh
                </button>
                <button
                  className="text-button"
                  disabled={s.busy || s.loading}
                  onClick={() => setConfirmClear(true)}
                >
                  Clear bag
                </button>
              </div>
            </div>
            {confirmClear && (
              <div className="shopping-warning" role="alert">
                Remove all items from your bag?{" "}
                <button
                  className="text-button"
                  disabled={s.busy}
                  onClick={async () => {
                    if (await s.change({ action: "clear" }))
                      setConfirmClear(false);
                  }}
                >
                  Clear all
                </button>
                <button
                  className="text-button"
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </button>
              </div>
            )}
            {items.map((x) => (
              <article className="bag-line" key={x.variantId}>
                <div className="bag-thumb">
                  <SecureImage
                    path={x.imagePath}
                    alt={x.name ?? "Unavailable item"}
                    url={x.imagePath ? photos.data?.[x.imagePath] : null}
                    refresh={photos.refresh}
                    loading={photos.loading}
                  />
                </div>
                <div className="bag-line-info">
                  {x.slug ? (
                    <Link className="bag-name" to={"/products/" + x.slug}>
                      {x.name}
                    </Link>
                  ) : (
                    <strong className="bag-name">Unavailable item</strong>
                  )}
                  {x.size && x.color && (
                    <p className="muted">
                      {x.size} · {x.color}
                    </p>
                  )}
                  <p className="bag-unit">
                    {x.pricePaise
                      ? format(x.pricePaise) + " / item"
                      : "Price unavailable"}
                  </p>
                  {x.pricePaise &&
                    x.addedPricePaise &&
                    x.pricePaise !== x.addedPricePaise && (
                      <p className="shopping-warning">
                        Price changed from {format(x.addedPricePaise)}. Current
                        price shown.
                      </p>
                    )}
                  {x.limit === 0 ? (
                    <p className="shopping-warning">
                      No longer available. Remove this item.
                    </p>
                  ) : x.quantity > x.limit ? (
                    <p className="shopping-warning">
                      Only {x.limit} available.{" "}
                      <button
                        className="text-button"
                        disabled={s.loading || s.busy}
                        onClick={() =>
                          void s.change({
                            action: "set",
                            productId: x.productId,
                            variantId: x.variantId,
                            quantity: x.limit,
                          })
                        }
                      >
                        Update quantity
                      </button>
                    </p>
                  ) : null}
                  <div className="bag-controls">
                    <div
                      className="quantity-stepper"
                      role="group"
                      aria-label={
                        "Quantity for " +
                        (x.name ?? "item") +
                        " " +
                        (x.size ?? "")
                      }
                    >
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        disabled={
                          s.busy ||
                          s.loading ||
                          x.quantity <= 1 ||
                          x.limit === 0 ||
                          x.quantity - 1 > x.limit
                        }
                        onClick={() =>
                          void s.change({
                            action: "set",
                            productId: x.productId,
                            variantId: x.variantId,
                            quantity: x.quantity - 1,
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <output>{x.quantity}</output>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        disabled={s.busy || s.loading || x.quantity >= x.limit}
                        onClick={() =>
                          void s.change({
                            action: "set",
                            productId: x.productId,
                            variantId: x.variantId,
                            quantity: x.quantity + 1,
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                    <button
                      className="text-button remove-action"
                      disabled={s.busy || s.loading}
                      onClick={() =>
                        void s.change({
                          action: "remove",
                          variantId: x.variantId,
                        })
                      }
                    >
                      <Trash2 size={15} /> Remove
                    </button>
                  </div>
                </div>
                <div className="bag-line-total">
                  {x.pricePaise && valid(x)
                    ? format(BigInt(x.pricePaise) * BigInt(x.quantity))
                    : "—"}
                </div>
              </article>
            ))}
          </section>
          <aside className="bag-summary">
            <h2>Order summary</h2>
            <div className="summary-row">
              <span>Subtotal {hasInvalid ? "(available items)" : ""}</span>
              <strong>{format(subtotal)}</strong>
            </div>
            <p className="muted">
              Shipping and final charges are calculated at checkout. Items in
              your bag are not reserved.
            </p>
            {hasInvalid && (
              <p className="shopping-warning">
                Resolve unavailable items or quantity changes before checkout.
              </p>
            )}
            {hasInvalid || s.loading || s.busy ? (
              <button className="primary-button" disabled>
                Proceed to checkout <ArrowRight size={17} />
              </button>
            ) : (
              <Link className="primary-button" to="/checkout">
                Proceed to checkout <ArrowRight size={17} />
              </Link>
            )}
            <Continue />
          </aside>
        </div>
      )}
    </div>
  );
}
export function WishlistPage() {
  const s = useShopping(),
    items = s.state.wishlist,
    photos = useImages(items.map((x) => x.imagePath ?? ""));
  return (
    <div className="page-shell shopping-page">
      <Crumbs items={[{ label: "Wishlist" }]} />
      <div className="shopping-heading">
        <div>
          <h1>Your wishlist</h1>
          <p>
            {s.loading
              ? "Loading your saved styles…"
              : items.length
                ? items.length +
                  " saved " +
                  (items.length === 1 ? "style" : "styles")
                : "Keep the styles you love in one place."}
          </p>
        </div>
        <Continue />
      </div>
      <MergeNotice />
      {s.loading && !items.length ? (
        <div className="shopping-loading" role="status">
          Loading wishlist…
        </div>
      ) : s.error ? (
        <LoadError text={s.error} retry={() => void s.refresh()} />
      ) : !items.length ? (
        <Empty
          title="Your wishlist is empty"
          action={
            <Link className="primary-button" to="/shop">
              Discover styles <ArrowRight size={17} />
            </Link>
          }
        >
          Tap the heart on any product to save it for later.
        </Empty>
      ) : (
        <div className="wishlist-grid">
          {items.map((x) => (
            <article className="wishlist-card" key={x.productId}>
              <div className="wishlist-photo image-ratio">
                <SecureImage
                  path={x.imagePath}
                  alt={x.name ?? "Unavailable style"}
                  url={x.imagePath ? photos.data?.[x.imagePath] : null}
                  refresh={photos.refresh}
                  loading={photos.loading}
                />
                <button
                  className="card-heart saved"
                  aria-label="Remove from wishlist"
                  disabled={s.busy || s.loading}
                  onClick={() =>
                    void s.change({
                      action: "wish_remove",
                      productId: x.productId,
                    })
                  }
                >
                  <Heart size={18} fill="currentColor" />
                </button>
              </div>
              <div className="wishlist-copy">
                {x.slug ? (
                  <Link className="bag-name" to={"/products/" + x.slug}>
                    {x.name}
                  </Link>
                ) : (
                  <strong>Unavailable style</strong>
                )}
                <p>
                  {x.pricePaise ? format(x.pricePaise) : "Price unavailable"}
                </p>
                <span
                  className={
                    "availability " + (x.available ? "in-stock" : "sold-out")
                  }
                >
                  <span />
                  {x.available
                    ? "In stock"
                    : x.slug
                      ? "Sold out"
                      : "No longer available"}
                </span>
                {x.available && x.slug ? (
                  <Link
                    className="outline-button"
                    to={"/products/" + x.slug + "?from=wishlist"}
                  >
                    <ShoppingBag size={17} /> Move to bag
                  </Link>
                ) : (
                  <button className="outline-button" disabled>
                    Unavailable
                  </button>
                )}
                <button
                  className="text-button remove-action"
                  disabled={s.busy || s.loading}
                  onClick={() =>
                    void s.change({
                      action: "wish_remove",
                      productId: x.productId,
                    })
                  }
                >
                  <Trash2 size={14} /> Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
export function CheckoutPlaceholder() {
  return (
    <div className="page-shell entry-page">
      <Crumbs
        items={[{ label: "Shopping bag", to: "/bag" }, { label: "Checkout" }]}
      />
      <Empty
        title="Checkout is coming next"
        action={
          <Link className="primary-button" to="/bag">
            Back to shopping bag <ArrowLeft size={17} />
          </Link>
        }
      >
        No order, payment or stock reservation has been created. Your bag is
        saved for later.
      </Empty>
    </div>
  );
}
