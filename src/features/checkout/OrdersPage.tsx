import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { Crumbs, Empty, LoadError } from "@/features/storefront/components";
import { useResource } from "@/features/storefront/resource";
import { AddressText } from "./AddressForm";
import { cancelOrder, checkoutError, getOrder, getOrders } from "./api";
import { PaymentButton } from "./PaymentButton";
import { LineItems, Totals } from "./OrderSummary";
import { formatMoney } from "./api";
const label = (s: string) =>
  s === "pending_payment"
    ? "Awaiting payment"
    : s.replaceAll("_", " ").replace(/^./, (x) => x.toUpperCase());
const date = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export function OrdersPage({
  session,
  storeName,
}: {
  session: Session | null | undefined;
  storeName: string;
}) {
  const { number } = useParams();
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
          title="Sign in or restore your guest session"
          action={
            <Link className="primary-button" to="/login">
              Sign in
            </Link>
          }
        >
          An order reference alone cannot open an order. Guest orders are
          accessible only from the original shopping session.
        </Empty>
      </div>
    );
  return number ? (
    <OrderDetail
      key={session.user.id + ":" + number}
      number={number}
      storeName={storeName}
    />
  ) : (
    <OrderHistory key={session.user.id} guest={!!session.user.is_anonymous} />
  );
}
function OrderHistory({ guest }: { guest: boolean }) {
  const [page, setPage] = useState(0),
    orders = useResource("orders:" + page, () => getOrders(page * 25));
  return (
    <div className="page-shell checkout-page">
      <Crumbs items={[{ label: "My orders" }]} />
      <div className="shopping-heading">
        <div>
          <h1>My orders</h1>
          <p>
            {guest
              ? "Orders in this guest shopping session. Keep this browser session to view them."
              : "View your order history and payment status."}
          </p>
        </div>
        <Link className="text-link" to="/shop">
          Continue shopping
        </Link>
      </div>
      {orders.loading ? (
        <div role="status" className="shopping-loading">
          Loading orders…
        </div>
      ) : orders.error ? (
        <LoadError text={orders.error} retry={orders.retry} />
      ) : orders.data?.length === 0 ? (
        <Empty
          title="No orders on this page"
          action={
            page > 0 ? (
              <button
                className="outline-button"
                onClick={() => setPage((p) => p - 1)}
              >
                Previous page
              </button>
            ) : (
              <Link className="primary-button" to="/shop">
                Browse products
              </Link>
            )
          }
        />
      ) : (
        <>
          <div className="orders-list">
            {orders.data?.map((o) => (
              <article
                className="checkout-panel order-card"
                key={o.order_number}
              >
                <div>
                  <span className="checkout-tag">{label(o.status)}</span>
                  <h2>{o.order_number}</h2>
                  <p>{date(o.created_at)}</p>
                </div>
                <div>
                  <strong>{formatMoney(o.total_paise)}</strong>
                  <p>Payment: {label(o.payment_status)}</p>
                </div>
                <Link
                  className="outline-button"
                  to={"/orders/" + encodeURIComponent(o.order_number)}
                >
                  View order
                </Link>
              </article>
            ))}
          </div>
          <div className="checkout-actions">
            <button
              className="outline-button"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <button
              className="outline-button"
              disabled={(orders.data?.length ?? 0) < 25}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
}
function OrderDetail({
  number,
  storeName,
}: {
  number: string;
  storeName: string;
}) {
  const resource = useResource("order:" + number, () => getOrder(number)),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false),
    [error, setError] = useState("");
  const created = useLocation().state?.created === true;
  async function cancel() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await cancelOrder(number);
      setConfirm(false);
      resource.retry();
    } catch (e) {
      setError(checkoutError(e));
    } finally {
      setBusy(false);
    }
  }
  const o = resource.data;
  return (
    <div className="page-shell checkout-page">
      <Crumbs
        items={[
          { label: "My orders", to: "/orders" },
          { label: "Order details" },
        ]}
      />
      <div className="shopping-heading">
        <div>
          <h1>
            {created && o?.status === "pending_payment"
              ? "Order placed"
              : "Order details"}
          </h1>
          <p>
            {created && o?.status === "pending_payment"
              ? "Your order is awaiting payment. No payment has been collected."
              : "Review your order and its current status."}
          </p>
        </div>
        <Link to="/orders" className="text-link">
          My orders
        </Link>
      </div>
      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}
      {resource.loading ? (
        <div role="status" className="shopping-loading">
          Loading order…
        </div>
      ) : resource.error ? (
        <LoadError text={resource.error} retry={resource.retry} />
      ) : !o ? (
        <Empty
          title="Order unavailable"
          action={
            <Link className="primary-button" to="/orders">
              My orders
            </Link>
          }
        >
          The order does not exist or is not owned by this session.
        </Empty>
      ) : (
        <>
          <div className="checkout-panel order-header">
            <span className="checkout-tag">{label(o.status)}</span>
            <h2>{o.order_number}</h2>
            <p>
              {date(o.created_at)} · Payment: {label(o.payment_status)}
            </p>
            {o.status === "pending_payment" && o.reservation_expires_at && (
              <p>
                Reservation expires {date(o.reservation_expires_at)}. Unpaid
                stock is released after expiry processing.
              </p>
            )}
            <button className="text-button" onClick={resource.retry}>
              Refresh status
            </button>
          </div>
          <div className="bag-grid checkout-grid">
            <section className="checkout-panel">
              <h2>Items ordered</h2>
              <LineItems lines={o.lines} />
              <h2 className="checkout-review-title">Delivery address</h2>
              <AddressText address={o.address} />
              <h2 className="checkout-review-title">Status history</h2>
              <ol className="order-timeline">
                {o.history.map((h, i) => (
                  <li key={h.created_at + ":" + i}>
                    <strong>{label(h.status)}</strong>
                    <p>{date(h.created_at)}</p>
                    {h.note && <p>{h.note}</p>}
                  </li>
                ))}
              </ol>
            </section>
            <aside className="checkout-panel checkout-summary">
              <h2>Order totals</h2>
              <Totals
                subtotal={o.subtotal_paise}
                shipping={o.shipping_paise}
                tax={o.tax_paise}
                discount={o.discount_paise}
                total={o.total_paise}
                paymentFee={o.payment_fee_paise}
              />
              {o.payment_method === "cod" && o.payment_status === "pending" && (
                <p className="checkout-muted">
                  Cash on delivery · Payment due when your order arrives.
                </p>
              )}
              {o.payment_status === "review_required" && (
                <p role="status" className="checkout-error">
                  Payment was received but your inventory reservation is no
                  longer valid. Your order is not confirmed. Manual resolution
                  is required; do not submit another payment.
                </p>
              )}
              {o.payment_method === "online" &&
                o.status === "pending_payment" &&
                (o.can_pay || o.payment_status === "processing") && (
                  <PaymentButton
                    number={o.order_number}
                    amount={o.total_paise}
                    mode={o.payment_mode}
                    expiresAt={o.reservation_expires_at}
                    storeName={storeName}
                    processing={o.payment_status === "processing"}
                    refresh={resource.retry}
                  />
                )}
              {o.can_cancel &&
                (confirm ? (
                  <>
                    <p>
                      Cancel this unpaid order and release its stock
                      reservation?
                    </p>
                    <div className="checkout-actions">
                      <button
                        disabled={busy}
                        className="outline-button"
                        onClick={() => void cancel()}
                      >
                        {busy ? "Cancelling…" : "Confirm cancellation"}
                      </button>
                      <button
                        disabled={busy}
                        className="text-button"
                        onClick={() => setConfirm(false)}
                      >
                        Keep order
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    className="outline-button"
                    onClick={() => setConfirm(true)}
                  >
                    Cancel unpaid order
                  </button>
                ))}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
