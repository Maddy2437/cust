import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
type Callback = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
type Checkout = {
  open: () => void;
  close: () => void;
  on: (name: string, cb: () => void) => void;
};
type Options = {
  key: string;
  amount: number;
  currency: "INR";
  name: string;
  order_id: string;
  handler: (value: Callback) => void;
  modal: { ondismiss: () => void };
};
declare global {
  interface Window {
    Razorpay?: new (options: Options) => Checkout;
  }
}
let pendingScript: Promise<void> | null = null;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (pendingScript) return pendingScript;
  pendingScript = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.referrerPolicy = "no-referrer";
    const timer = window.setTimeout(() => {
      script.remove();
      reject(Error("Checkout could not be loaded."));
    }, 15000);
    script.onload = () => {
      window.clearTimeout(timer);
      if (window.Razorpay) resolve();
      else reject(Error("Checkout could not be loaded."));
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      script.remove();
      reject(Error("Checkout could not be loaded."));
    };
    document.head.appendChild(script);
  }).catch((e) => {
    pendingScript = null;
    throw e;
  });
  return pendingScript;
}
type Result =
  | { status: "processing" }
  | {
      status: "ready";
      key_id: string;
      gateway_order_id: string;
      amount_paise: string;
      currency: "INR";
      mode: "test" | "live";
    };
function result(x: unknown): x is Result {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  if (o.status === "processing") return true;
  return (
    o.status === "ready" &&
    typeof o.key_id === "string" &&
    typeof o.gateway_order_id === "string" &&
    /^order_[A-Za-z0-9]{1,64}$/.test(o.gateway_order_id) &&
    typeof o.amount_paise === "string" &&
    /^[1-9][0-9]{0,15}$/.test(o.amount_paise) &&
    o.currency === "INR" &&
    (o.mode === "test" || o.mode === "live") &&
    o.key_id.startsWith("rzp_" + o.mode + "_")
  );
}
export function PaymentButton({
  number,
  amount,
  mode,
  expiresAt,
  storeName,
  processing,
  refresh,
}: {
  number: string;
  amount: string;
  mode: "test" | "live" | null | undefined;
  expiresAt: string | null;
  storeName: string;
  processing: boolean;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const lock = useRef(false),
    active = useRef(true),
    checkout = useRef<Checkout | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      checkout.current?.close();
    };
  }, []);
  async function begin() {
    if (lock.current || !supabase) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    const release = (notice: string, update = true) => {
      lock.current = false;
      checkout.current = null;
      if (active.current) {
        setBusy(false);
        setMessage(notice);
        if (update) refresh();
      }
    };
    try {
      const r = await supabase.functions.invoke("razorpay-create", {
        body: { order_number: number },
      });
      if (r.error || !result(r.data)) throw Error("Payment unavailable");
      if (!active.current) return;
      const data = r.data;
      if (data.status === "processing") {
        release(
          "Payment status is being reconciled. Refresh your order to see the verified result.",
        );
        return;
      }
      if (
        data.amount_paise !== amount ||
        data.mode !== mode ||
        !Number.isSafeInteger(Number(data.amount_paise))
      )
        throw Error("Amount mismatch");
      await loadCheckout();
      if (!active.current) return;
      // The script can load slowly. Do not open a newly expired reservation.
      // The provider may still deliver a capture after a previously opened modal;
      // server-side expiry and reconciliation remain authoritative.
      if (!expiresAt || !(Date.parse(expiresAt) > Date.now())) {
        release("The reservation has expired. Refresh your order.");
        return;
      }
      if (!window.Razorpay) throw Error("Checkout unavailable");
      let callbackStarted = false;
      const instance = new window.Razorpay({
        key: data.key_id,
        amount: Number(data.amount_paise),
        currency: "INR",
        order_id: data.gateway_order_id,
        name: storeName,
        handler: (callback: Callback) => {
          if (callbackStarted) return;
          callbackStarted = true;
          if (active.current) setMessage("Verifying payment with the server…");
          void (async () => {
            try {
              const v = await supabase!.functions.invoke("razorpay-verify", {
                body: {
                  order_number: number,
                  razorpay_order_id: callback.razorpay_order_id,
                  razorpay_payment_id: callback.razorpay_payment_id,
                  razorpay_signature: callback.razorpay_signature,
                },
              });
              if (v.error || v.data?.status !== "verified")
                throw Error("Verification pending");
              release(
                "Payment response verified. Check the order status for confirmation.",
              );
            } catch {
              release(
                "Payment could not yet be verified. Do not pay again until you refresh your order.",
              );
            }
          })();
        },
        modal: {
          ondismiss: () => {
            if (!callbackStarted)
              release(
                "Payment window closed. Your order status has not been changed by the browser.",
              );
          },
        },
      });
      instance.on("payment.failed", () => {
        if (active.current)
          setMessage(
            "Payment failed or was declined. Retry within Checkout or close it and refresh the order.",
          );
      });
      checkout.current = instance;
      instance.open();
    } catch {
      release(
        "Payment is currently unavailable or its status is uncertain. Refresh your order before retrying.",
        false,
      );
    }
  }
  return (
    <div className="checkout-payment-action">
      {mode === "test" && (
        <p className="checkout-muted">
          <strong>Test mode:</strong> this is not a live payment.
        </p>
      )}
      <button
        className="primary-button"
        disabled={busy || !supabase}
        onClick={() => void begin()}
      >
        {busy
          ? "Please wait…"
          : processing
            ? "Check payment status"
            : "Pay securely"}
      </button>
      {message && (
        <p role="status" className="checkout-muted">
          {message}
        </p>
      )}
    </div>
  );
}
