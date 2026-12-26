import { useState, type FormEvent } from "react";
import type { Delivery } from "./api";
const fields = [
  ["recipient", "Full name", "name", 100, true],
  ["phone", "Mobile number", "tel-national", 10, true],
  ["line1", "Address line 1", "address-line1", 200, true],
  ["line2", "Address line 2 (optional)", "address-line2", 200, false],
  ["landmark", "Landmark (optional)", "off", 200, false],
  ["city", "City", "address-level2", 100, true],
  ["region", "State", "address-level1", 100, true],
  ["postal_code", "PIN code", "postal-code", 6, true],
] as const;
export function AddressText({ address: a }: { address: Delivery }) {
  return (
    <div className="delivery-text">
      <strong>{a.recipient}</strong>
      <p>{[a.line1, a.line2, a.landmark].filter(Boolean).join(", ")}</p>
      <p>
        {a.city}, {a.region} {a.postal_code},{" "}
        {a.country === "IN" ? "India" : a.country}
      </p>
      <p>{a.phone}</p>
    </div>
  );
}
export function AddressForm({
  initial,
  busy,
  submit,
  onSave,
  onCancel,
  allowDefault = false,
}: {
  initial?: Delivery;
  busy: boolean;
  submit: string;
  onSave: (address: Delivery, makeDefault: boolean) => void;
  onCancel?: () => void;
  allowDefault?: boolean;
}) {
  const [error, setError] = useState("");
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (key: string) => String(f.get(key) ?? "").trim();
    if (!/^[6-9][0-9]{9}$/.test(get("phone"))) {
      setError("Enter a valid ten-digit Indian mobile number.");
      return;
    }
    if (!/^[1-9][0-9]{5}$/.test(get("postal_code"))) {
      setError("Enter a valid six-digit Indian PIN code.");
      return;
    }
    if (
      fields.some(
        ([key, , , length, required]) =>
          (required && !get(key)) ||
          get(key).length > length ||
          Array.from(get(key)).some(
            (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
          ),
      )
    ) {
      setError("Check the required address fields.");
      return;
    }
    setError("");
    onSave(
      {
        recipient: get("recipient"),
        phone: get("phone"),
        line1: get("line1"),
        line2: get("line2") || null,
        landmark: get("landmark") || null,
        city: get("city"),
        region: get("region"),
        postal_code: get("postal_code"),
        country: "IN",
      },
      f.has("default"),
    );
  }
  return (
    <form className="delivery-form" onSubmit={save}>
      <div className="delivery-fields">
        {fields.map(([key, label, complete, length, required]) => (
          <label
            key={key}
            className={
              key.startsWith("line") || key === "landmark" ? "full-field" : ""
            }
          >
            {label}
            <input
              name={key}
              autoComplete={complete}
              maxLength={length}
              required={required}
              defaultValue={initial?.[key] ?? ""}
              inputMode={
                key === "phone" || key === "postal_code" ? "numeric" : "text"
              }
              pattern={
                key === "phone"
                  ? "[6-9][0-9]{9}"
                  : key === "postal_code"
                    ? "[1-9][0-9]{5}"
                    : undefined
              }
              disabled={busy}
            />
          </label>
        ))}
        <label>
          Country
          <input value="India" readOnly autoComplete="country-name" />
        </label>
      </div>
      {allowDefault && (
        <label className="default-checkbox">
          <input type="checkbox" name="default" disabled={busy} /> Set as
          default address
        </label>
      )}
      {error && (
        <p role="alert" className="checkout-error">
          {error}
        </p>
      )}
      <div className="checkout-actions">
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? "Please wait…" : submit}
        </button>
        {onCancel && (
          <button
            type="button"
            className="outline-button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
