import { useState } from "react";
import { Link } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { Crumbs, Empty, LoadError } from "@/features/storefront/components";
import { useResource } from "@/features/storefront/resource";
import { AddressForm, AddressText } from "./AddressForm";
import {
  changeAddress,
  checkoutError,
  getAddresses,
  type Address,
  type Delivery,
} from "./api";
export function AddressesPage({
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
  if (!session || session.user.is_anonymous)
    return (
      <div className="page-shell">
        <Empty
          title="Sign in to save addresses"
          action={
            <Link className="primary-button" to="/login">
              Sign in
            </Link>
          }
        >
          Guest delivery addresses can be entered at checkout.
        </Empty>
      </div>
    );
  return <Addresses key={session.user.id} />;
}
function Addresses() {
  const resource = useResource("addresses", getAddresses);
  const [edit, setEdit] = useState<Address | "new" | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [remove, setRemove] = useState<string | null>(null);
  async function update(
    action: "save" | "delete" | "default",
    id?: string,
    data?: Delivery,
    makeDefault = false,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await changeAddress(action, id, data, makeDefault);
      setEdit(null);
      setRemove(null);
      resource.retry();
    } catch (e) {
      setError(checkoutError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-shell checkout-page">
      <Crumbs
        items={[{ label: "Account", to: "/account" }, { label: "Addresses" }]}
      />
      <div className="shopping-heading">
        <div>
          <h1>Delivery addresses</h1>
          <p>Manage your saved delivery locations.</p>
        </div>
        <Link className="text-link" to="/checkout">
          Back to checkout
        </Link>
      </div>
      {error && (
        <p role="alert" className="checkout-error">
          {error}
        </p>
      )}
      {resource.loading ? (
        <div className="shopping-loading" role="status">
          Loading addresses…
        </div>
      ) : resource.error ? (
        <LoadError text={resource.error} retry={resource.retry} />
      ) : (
        <>
          <div className="address-grid">
            {resource.data?.map((a) => (
              <article className="checkout-panel" key={a.id}>
                {a.is_default && (
                  <span className="checkout-tag">Default address</span>
                )}
                <AddressText address={a} />
                {remove === a.id ? (
                  <div>
                    <p>Remove this saved address?</p>
                    <div className="checkout-actions">
                      <button
                        className="outline-button"
                        disabled={busy}
                        onClick={() => void update("delete", a.id)}
                      >
                        Confirm removal
                      </button>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => setRemove(null)}
                      >
                        Keep address
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="checkout-actions">
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => setEdit(a)}
                    >
                      Edit
                    </button>
                    {!a.is_default && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => void update("default", a.id)}
                      >
                        Make default
                      </button>
                    )}
                    <button
                      className="text-button remove-action"
                      disabled={busy}
                      onClick={() => setRemove(a.id)}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
          {resource.data?.length === 0 && <p>No saved addresses yet.</p>}
          {edit ? (
            <section className="checkout-panel address-editor">
              <h2>{edit === "new" ? "Add address" : "Edit address"}</h2>
              <AddressForm
                key={edit === "new" ? "new" : edit.id}
                initial={edit === "new" ? undefined : edit}
                busy={busy}
                submit="Save address"
                allowDefault
                onSave={(a, d) =>
                  void update(
                    "save",
                    edit === "new" ? undefined : edit.id,
                    a,
                    d,
                  )
                }
                onCancel={() => setEdit(null)}
              />
            </section>
          ) : (
            <button
              className="primary-button"
              disabled={busy}
              onClick={() => setEdit("new")}
            >
              Add address
            </button>
          )}
        </>
      )}
    </div>
  );
}
