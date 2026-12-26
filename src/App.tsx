import { useState, useEffect, type FormEvent } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "@/features/storefront/Layout";
import { Home, CategoriesPage } from "@/features/storefront/Home";
import { Shop } from "@/features/storefront/Shop";
import { ProductPage } from "@/features/storefront/Product";
import { Information, NotFound } from "@/features/storefront/Information";
import { defaultSettings, settings } from "@/features/storefront/api";
import { useResource } from "@/features/storefront/resource";
import { supabase as db } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { ShoppingProvider } from "@/features/shopping/Provider";
import { CartPage, WishlistPage } from "@/features/shopping/Pages";
import { CheckoutPage } from "@/features/checkout/CheckoutPage";
import { AddressesPage } from "@/features/checkout/AddressesPage";
import { OrdersPage } from "@/features/checkout/OrdersPage";
import { clearTransfer, prepareTransfer } from "@/features/shopping/api";
const titles = {
  login: "Welcome back",
  register: "Create account",
  forgot: "Reset password",
  reset: "New password",
};
type Mode = keyof typeof titles;
function Form({ mode }: { mode: Mode }) {
  const [busy, setBusy] = useState(false);
  const [message, set] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db || busy) return;
    const f = new FormData(e.currentTarget),
      email = String(f.get("email") ?? "").trim(),
      password = String(f.get("password") ?? "");
    setBusy(true);
    set("");
    try {
      const api = db.auth;
      if (mode === "login" || mode === "register") {
        try {
          await prepareTransfer(email);
        } catch {
          set(
            "We could not preserve your guest shopping state. Retry before signing in.",
          );
          return;
        }
      }
      const result =
        mode === "register"
          ? await api.signUp({
              email,
              password,
              options: { emailRedirectTo: location.origin + "/login" },
            })
          : mode === "forgot"
            ? await api.resetPasswordForEmail(email, {
                redirectTo: location.origin + "/reset",
              })
            : mode === "reset"
              ? await api.updateUser({ password })
              : await api.signInWithPassword({ email, password });
      if (result.error) {
        set(
          result.error.status === 429
            ? "Too many attempts. Please wait."
            : mode === "login"
              ? "Check your email, password and email confirmation."
              : "Request failed. Check your details or request a new link.",
        );
        return;
      }
      if (mode === "reset") {
        location.replace("/account");
        return;
      }
      if (mode !== "login")
        set(
          "Check your inbox for a link if your email is eligible. Open it in this browser.",
        );
    } catch {
      set("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>{titles[mode]}</h1>
      <form onSubmit={submit}>
        {mode !== "reset" && (
          <label>
            Email address
            <input type="email" name="email" autoComplete="email" required />
          </label>
        )}
        {mode !== "forgot" && (
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              minLength={mode === "login" ? 1 : 10}
              placeholder={mode === "login" ? "" : "At least 10 characters"}
              required
            />
          </label>
        )}
        <button disabled={busy}>
          {busy
            ? "Please wait…"
            : {
                login: "Sign in",
                register: "Create account",
                forgot: "Send reset link",
                reset: "Save password",
              }[mode]}
        </button>
      </form>
      <p role="status">{message}</p>
      <nav>
        {mode === "login" ? (
          <>
            <Link to="/forgot">Forgot password?</Link>
            <Link to="/register">Create an account</Link>
          </>
        ) : (
          <Link to="/login">Back to sign in</Link>
        )}
      </nav>
    </>
  );
}
function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <section className="auth-shell">
      <div className="auth-panel">{children}</div>
    </section>
  );
}
export default function App() {
  const session = useSession();
  const [error, set] = useState("");
  const state = useResource("settings", settings);
  const config = state.data ?? defaultSettings;
  const member = session && !session.user.is_anonymous;
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);
  useEffect(() => {
    document.title = config.brand + " · Indian fashion";
  }, [config.brand]);
  function auth(children: React.ReactNode) {
    return (
      <AuthFrame>
        {!db
          ? "Store connection is not configured."
          : session === undefined
            ? "Restoring session…"
            : children}
      </AuthFrame>
    );
  }
  return (
    <ShoppingProvider session={session}>
      <Layout settings={config} session={session}>
        <Routes>
          <Route path="/" element={<Home settings={config} />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route
            path="/products/:slug"
            element={<ProductPage settings={config} />}
          />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/bag" element={<CartPage />} />
          <Route
            path="/checkout"
            element={<CheckoutPage session={session} />}
          />
          <Route
            path="/addresses"
            element={<AddressesPage session={session} />}
          />
          <Route
            path="/orders"
            element={<OrdersPage session={session} storeName={config.brand} />}
          />
          <Route
            path="/orders/:number"
            element={<OrdersPage session={session} storeName={config.brand} />}
          />
          <Route
            path="/information/:topic"
            element={<Information settings={config} />}
          />
          {(["login", "register", "forgot"] as const).map((mode) => (
            <Route
              key={mode}
              path={"/" + mode}
              element={auth(
                member ? (
                  <Navigate replace to="/account" />
                ) : (
                  <Form key={mode} mode={mode} />
                ),
              )}
            />
          ))}
          <Route
            path="/reset"
            element={auth(
              member ? (
                <Form mode="reset" />
              ) : (
                <>
                  <p>
                    This link is unavailable or expired. Open the email in the
                    browser that requested it.
                  </p>
                  <Link to="/forgot">Request another link</Link>
                </>
              ),
            )}
          />
          <Route
            path="/account"
            element={auth(
              member ? (
                <>
                  <h1>Your account</h1>
                  <p>{session.user.email}</p>
                  <Link to="/addresses">Delivery addresses</Link>
                  <Link to="/orders">My orders</Link>
                  <Link to="/reset">Change password</Link>
                  <button
                    className="primary-button"
                    onClick={async () => {
                      try {
                        if ((await db?.auth.signOut({ scope: "local" }))?.error)
                          set("Sign out failed. Retry.");
                        else clearTransfer();
                      } catch {
                        set("Sign out failed. Retry.");
                      }
                    }}
                  >
                    Sign out
                  </button>
                  <p role="alert">{error}</p>
                </>
              ) : (
                <Navigate replace to="/login" />
              ),
            )}
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
    </ShoppingProvider>
  );
}
