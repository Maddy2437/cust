import { useState, type FormEvent } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { Scissors } from "lucide-react";
import { supabase as db } from "@/lib/supabase";
import { useSession } from "@/lib/session";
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
export default function App() {
  const session = useSession();
  const [error, set] = useState("");
  const member = session && !session.user.is_anonymous;
  return (
    <main>
      <article>
        <header>
          <Scissors size={18} /> Customer account
        </header>
        {!db ? (
          "Store connection is not configured."
        ) : session === undefined ? (
          "Restoring session…"
        ) : (
          <Routes>
            {(["login", "register", "forgot"] as const).map((mode) => (
              <Route
                key={mode}
                path={"/" + mode}
                element={
                  member ? (
                    <Navigate to="/account" replace />
                  ) : (
                    <Form key={mode} mode={mode} />
                  )
                }
              />
            ))}
            <Route
              path="/reset"
              element={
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
                )
              }
            />
            <Route
              path="/account"
              element={
                member ? (
                  <>
                    <h1>Your account</h1>
                    <p>{session.user.email}</p>
                    <Link to="/reset">Change password</Link>
                    <button
                      onClick={async () => {
                        if ((await db?.auth.signOut({ scope: "local" }))?.error)
                          set("Sign out failed. Retry.");
                      }}
                    >
                      Sign out
                    </button>
                    <p role="alert">{error}</p>
                  </>
                ) : (
                  <Navigate replace to="/login" />
                )
              }
            />
            <Route path="*" element={<Navigate replace to="/login" />} />
          </Routes>
        )}
      </article>
    </main>
  );
}
