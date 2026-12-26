import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { Crumbs, Empty, LoadError } from "@/features/storefront/components";
import { LineItems, Totals } from "./OrderSummary";
import { formatMoney } from "./api";
import { useResource } from "@/features/storefront/resource";
import { useShopping } from "@/features/shopping/context";
import { AddressForm, AddressText } from "./AddressForm";
import {
  checkoutError,
  createOrder,
  getAddresses,
  getQuote,
  getPaymentMethods,
  type PaymentMethod,
  lookupOrder,
  getAttempt,
  ensureAttempt,
  clearAttempt,
  type Quote,
  type Selection,
  type Delivery,
} from "./api";
export function CheckoutPage({
  session,
}: {
  session: Session | null | undefined;
}) {
  if (session === undefined)
    return (
      <div className="page-shell" role="status">
        Restoring session…
      </div>
    );
  if (!session)
    return (
      <div className="page-shell">
        <Empty
          title="Your shopping session is unavailable"
          action={
            <Link className="primary-button" to="/bag">
              Return to shopping bag
            </Link>
          }
        >
          Add items in your shopping session to continue.
        </Empty>
      </div>
    );
  return <Checkout key={session.user.id} session={session} />;
}
function Checkout({ session }: { session: Session }) {
  const guest = !!session.user.is_anonymous,
    uid = session.user.id,
    shopping = useShopping(),
    navigate = useNavigate();
  const addresses = useResource(guest ? "guest" : "member:" + uid, () =>
    guest ? Promise.resolve([]) : getAddresses(),
  );
  const methods = useResource("payment-methods:" + uid, getPaymentMethods);
  const [chosen, setChosen] = useState<PaymentMethod | null>(null);
  const method =
    chosen ??
    (methods.data?.online_enabled
      ? "online"
      : methods.data?.cod_enabled
        ? "cod"
        : "online");
  const [selected, setSelected] = useState<string | null>(null),
    [guestAddress, setGuestAddress] = useState<Delivery | undefined>(),
    [review, setReview] = useState<{
      selection: Selection;
      quote: Quote;
    } | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [recovering, setRecovering] = useState(true),
    [recoveryFailed, setRecoveryFailed] = useState(false),
    [revision, retry] = useState(0);
  const active = useRef(true),
    posting = useRef(false);
  const address =
    addresses.data?.find((a) => a.id === selected) ??
    addresses.data?.find((a) => a.is_default) ??
    addresses.data?.[0];
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    async function recover() {
      setRecovering(true);
      setRecoveryFailed(false);
      try {
        const key = getAttempt(uid);
        if (key) {
          const existing = await lookupOrder(key);
          if (!live) return;
          if (existing) {
            clearAttempt(uid, key);
            void shopping.refresh();
            navigate("/orders/" + encodeURIComponent(existing.order_number), {
              replace: true,
              state: { created: true },
            });
            return;
          }
        }
      } catch (e) {
        if (live) {
          setRecoveryFailed(true);
          setError(checkoutError(e));
        }
      } finally {
        if (live) setRecovering(false);
      }
    }
    void Promise.resolve().then(recover);
    return () => {
      live = false;
    };
    // Only start recovery on identity mount or explicit retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, revision]);
  async function requestReview(selection: Selection) {
    if (posting.current) return;
    posting.current = true;
    setBusy(true);
    setError("");
    setReview(null);
    try {
      const q = await getQuote(selection, method);
      if (active.current) setReview({ selection, quote: q });
    } catch (e) {
      if (active.current) setError(checkoutError(e));
    } finally {
      posting.current = false;
      if (active.current) setBusy(false);
    }
  }
  async function submit() {
    if (posting.current || !review?.quote.ready || !review.quote.digest) return;
    posting.current = true;
    setBusy(true);
    setError("");
    try {
      // Persist before calling the transactional endpoint; if local storage
      // is disabled fail closed rather than risk a nonrecoverable attempt.
      const key = ensureAttempt(uid),
        receipt = await createOrder(
          key,
          review.quote.digest,
          review.selection,
          review.quote.payment_method,
        );
      clearAttempt(uid, key);
      if (active.current) {
        void shopping.refresh();
        navigate("/orders/" + encodeURIComponent(receipt.order_number), {
          replace: true,
          state: { created: true },
        });
      }
    } catch (e) {
      if (active.current) {
        setError(checkoutError(e));
        setReview(null);
        setRecoveryFailed(true);
      }
    } finally {
      posting.current = false;
      if (active.current) setBusy(false);
    }
  }
  const cart = shopping.state.cart;
  return (
    <div className="page-shell checkout-page">
      <Crumbs
        items={[{ label: "Shopping bag", to: "/bag" }, { label: "Checkout" }]}
      />
      <div className="shopping-heading">
        <div>
          <h1>Checkout</h1>
          <p>Review delivery and the final order before submitting.</p>
        </div>
        <Link className="text-link" to="/bag">
          Return to bag
        </Link>
      </div>
      <ol className="checkout-steps">
        <li className={!review ? "current" : "done"}>1. Delivery</li>
        <li className={review ? "current" : ""}>2. Review</li>
        <li>3. Order placed</li>
      </ol>
      {error && (
        <p role="alert" className="checkout-error">
          {error}
        </p>
      )}
      {recovering || shopping.loading ? (
        <div role="status" className="shopping-loading">
          Checking your shopping session and order status…
        </div>
      ) : recoveryFailed ? (
        <LoadError
          text="Check whether your previous submission completed before starting again."
          retry={() => {
            setError("");
            retry((x) => x + 1);
            void shopping.refresh();
          }}
        />
      ) : shopping.error ? (
        <LoadError
          text={shopping.error}
          retry={() => void shopping.refresh()}
        />
      ) : cart.length === 0 ? (
        <Empty
          title="Your bag is empty"
          action={
            <Link className="primary-button" to="/shop">
              Browse products
            </Link>
          }
        />
      ) : (
        <div className="bag-grid checkout-grid">
          <section className="checkout-panel">
            <h2>Payment method</h2>
            {methods.loading ? (
              <p role="status">Loading payment methods…</p>
            ) : methods.error ? (
              <LoadError
                text="Payment methods could not be loaded."
                retry={methods.retry}
              />
            ) : review ? (
              <p>
                <strong>
                  {review.quote.payment_method === "cod"
                    ? "Cash on delivery"
                    : "Online payment"}
                </strong>
                {review.quote.payment_mode === "test" ? " · Test mode" : ""}
              </p>
            ) : (
              <fieldset className="payment-methods" disabled={busy}>
                <label className="address-choice">
                  <input
                    type="radio"
                    name="payment-method"
                    value="online"
                    checked={method === "online"}
                    disabled={!methods.data?.online_enabled}
                    onChange={() => setChosen("online")}
                  />
                  <div>
                    <strong>Online payment</strong>
                    <p>
                      {methods.data?.online_enabled
                        ? "Secure payment via Razorpay"
                        : "Currently unavailable"}
                    </p>
                  </div>
                </label>
                <label className="address-choice">
                  <input
                    type="radio"
                    name="payment-method"
                    value="cod"
                    checked={method === "cod"}
                    disabled={!methods.data?.cod_enabled}
                    onChange={() => setChosen("cod")}
                  />
                  <div>
                    <strong>Cash on delivery</strong>
                    <p>
                      {methods.data?.cod_enabled
                        ? "Pay when your order arrives. Eligibility and charges calculated at review."
                        : "Currently unavailable"}
                    </p>
                  </div>
                </label>
                {!methods.data?.online_enabled &&
                  !methods.data?.cod_enabled && (
                    <p className="checkout-muted">
                      No payment method is available yet. You can review
                      delivery; orders cannot be placed.
                    </p>
                  )}
              </fieldset>
            )}
            <h2 className="checkout-review-title">Delivery address</h2>
            {review ? (
              <>
                <AddressText address={review.quote.address} />
                <button
                  disabled={busy}
                  className="text-button"
                  onClick={() => setReview(null)}
                >
                  Change delivery address
                </button>
                <h2 className="checkout-review-title">Review items</h2>
                <LineItems lines={review.quote.lines} />
              </>
            ) : guest ? (
              <>
                <p className="checkout-muted">
                  You are checking out as a guest. Your delivery details are
                  saved only with your order, and your order is available in
                  this browser's shopping session.
                </p>
                <AddressForm
                  initial={guestAddress}
                  busy={busy || methods.loading || !!methods.error}
                  submit="Review order"
                  onSave={(a) => {
                    setGuestAddress(a);
                    void requestReview({ p_guest_address: a });
                  }}
                />
              </>
            ) : addresses.loading ? (
              <div role="status">Loading addresses…</div>
            ) : addresses.error ? (
              <LoadError text={addresses.error} retry={addresses.retry} />
            ) : (
              <>
                {(addresses.data ?? []).map((a) => (
                  <label key={a.id} className="address-choice">
                    <input
                      type="radio"
                      name="delivery-address"
                      checked={address?.id === a.id}
                      disabled={busy}
                      onChange={() => setSelected(a.id)}
                    />
                    <div>
                      {a.is_default && (
                        <span className="checkout-tag">Default address</span>
                      )}
                      <AddressText address={a} />
                    </div>
                  </label>
                ))}
                {!address && (
                  <p>
                    Add a saved delivery address before reviewing your order.
                  </p>
                )}
                <div className="checkout-actions">
                  <Link className="outline-button" to="/addresses">
                    {address ? "Manage addresses" : "Add address"}
                  </Link>
                  <button
                    className="primary-button"
                    disabled={
                      !address || busy || methods.loading || !!methods.error
                    }
                    onClick={() =>
                      address &&
                      void requestReview({ p_address_id: address.id })
                    }
                  >
                    {busy ? "Reviewing…" : "Review order"}
                  </button>
                </div>
              </>
            )}
          </section>
          <aside className="checkout-panel checkout-summary">
            <h2>Order summary</h2>
            {review ? (
              <>
                <Totals
                  subtotal={review.quote.subtotal_paise}
                  shipping={review.quote.shipping_paise}
                  tax={review.quote.tax_paise}
                  total={review.quote.total_paise}
                  paymentFee={review.quote.payment_fee_paise}
                />
                {review.quote.ready ? (
                  <>
                    <p className="checkout-muted">
                      {review.quote.payment_method === "cod" ? (
                        "Your order will be confirmed and stock allocated. Payment is due on delivery."
                      ) : (
                        <>
                          Submitting creates an order awaiting payment and
                          reserves stock for {review.quote.reservation_minutes}{" "}
                          minutes. Continue securely to payment from the order
                          page.
                        </>
                      )}
                    </p>
                    <button
                      className="primary-button"
                      disabled={busy}
                      onClick={() => void submit()}
                    >
                      {busy ? "Creating order…" : "Place order"}
                    </button>
                  </>
                ) : (
                  <p role="status" className="checkout-error">
                    Shipping, tax or payment configuration is not available.
                    Final payable amount cannot be calculated and order
                    placement is unavailable.
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="checkout-lines">
                  {cart.map((l) => (
                    <div className="checkout-line" key={l.variantId}>
                      <div>
                        <strong>{l.name ?? "Unavailable item"}</strong>
                        <p>
                          {[l.size, l.color].filter(Boolean).join(" · ")} · Qty{" "}
                          {l.quantity}
                        </p>
                        {l.pricePaise && (
                          <p>{formatMoney(l.pricePaise)} each</p>
                        )}
                      </div>
                      <strong>
                        {l.pricePaise
                          ? formatMoney(
                              String(BigInt(l.pricePaise) * BigInt(l.quantity)),
                            )
                          : "Unavailable"}
                      </strong>
                    </div>
                  ))}
                </div>
                <p className="checkout-muted">
                  Review delivery to calculate the authoritative subtotal,
                  shipping, taxes and total. Your bag prices are estimates.
                </p>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
