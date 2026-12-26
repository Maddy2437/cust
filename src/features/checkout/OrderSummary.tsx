import type { Line } from "./api";
import { formatMoney } from "./api";
export function LineItems({ lines }: { lines: Line[] }) {
  return (
    <div className="checkout-lines">
      {lines.map((line) => (
        <div className="checkout-line" key={line.variant_id}>
          <div>
            <strong>{line.name}</strong>
            <p>
              {[line.size, line.color, line.sku].filter(Boolean).join(" · ")}
            </p>
            <p>
              {line.quantity} × {formatMoney(line.unit_price_paise)}
            </p>
            {line.added_price_paise &&
              line.added_price_paise !== line.unit_price_paise && (
                <p className="price-warning">
                  Price changed since adding to bag.
                </p>
              )}
          </div>
          <strong>{formatMoney(line.line_subtotal_paise)}</strong>
        </div>
      ))}
    </div>
  );
}
export function Totals({
  subtotal,
  shipping,
  tax,
  total,
  discount,
  paymentFee,
}: {
  subtotal: string;
  shipping: string | null;
  tax: string | null;
  total: string | null;
  discount?: string;
  paymentFee?: string | null;
}) {
  return (
    <dl className="checkout-totals">
      <div>
        <dt>Subtotal</dt>
        <dd>{formatMoney(subtotal)}</dd>
      </div>
      {discount && discount !== "0" && (
        <div>
          <dt>Discount</dt>
          <dd>−{formatMoney(discount)}</dd>
        </div>
      )}
      <div>
        <dt>Shipping</dt>
        <dd>{formatMoney(shipping)}</dd>
      </div>
      {paymentFee && paymentFee !== "0" && (
        <div>
          <dt>COD fee</dt>
          <dd>{formatMoney(paymentFee)}</dd>
        </div>
      )}
      <div>
        <dt>Taxes</dt>
        <dd>{formatMoney(tax)}</dd>
      </div>
      <div className="checkout-total">
        <dt>Total</dt>
        <dd>{total === null ? "Unavailable" : formatMoney(total)}</dd>
      </div>
    </dl>
  );
}
