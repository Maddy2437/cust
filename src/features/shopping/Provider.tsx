import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { guestSession } from "@/lib/guest";
import { ShoppingContext } from "./context";
import {
  changeShopping,
  claimTransfer,
  clearTransfer,
  emptyShopping,
  getShopping,
  shoppingError,
  type Change,
  type ShoppingState,
} from "./api";
type View = {
  owner: string;
  state: ShoppingState;
  loading: boolean;
  error: string;
  mergeError: boolean;
};
const initial: View = {
  owner: "",
  state: emptyShopping,
  loading: true,
  error: "",
  mergeError: false,
};
export function ShoppingProvider({
  session,
  children,
}: {
  session: Session | null | undefined;
  children: ReactNode;
}) {
  const [view, setView] = useState<View>(initial);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ owner: "", text: "" });
  const lock = useRef(false);
  const generation = useRef(0);
  const owner = session?.user.id ?? "";
  const member = Boolean(session && !session.user.is_anonymous);
  const { pathname } = useLocation();
  const reload = useCallback(async (uid: string, merge: boolean) => {
    const seq = ++generation.current;
    if (!uid) {
      setView({
        owner: "",
        state: emptyShopping,
        loading: false,
        error: "",
        mergeError: false,
      });
      return;
    }
    let mergeError = false;
    setView((old) => ({
      ...old,
      owner: uid,
      state: old.owner === uid ? old.state : emptyShopping,
      loading: true,
      error: "",
    }));
    try {
      const active = await supabase?.auth.getSession();
      if (!active || active.error) throw Error("SHOP_AUTH_REQUIRED");
      if (active.data.session?.user.id !== uid)
        throw Error("SHOP_AUTH_REQUIRED");
      if (merge) {
        try {
          const message = await claimTransfer();
          if (message && seq === generation.current)
            setFeedback({ owner: uid, text: message });
        } catch {
          mergeError = true;
        }
      }
      const data = await getShopping();
      const current = await supabase?.auth.getSession();
      if (seq === generation.current && current?.data.session?.user.id === uid)
        setView({
          owner: uid,
          state: data,
          loading: false,
          error: "",
          mergeError,
        });
    } catch (e) {
      if (seq === generation.current)
        setView({
          owner: uid,
          state: emptyShopping,
          loading: false,
          error: shoppingError(e),
          mergeError,
        });
    }
  }, []);
  const refresh = useCallback(async () => {
    if (!lock.current && session !== undefined) await reload(owner, member);
  }, [owner, member, session, reload]);
  useEffect(() => {
    // Schedule outside the auth callback; Supabase processes session changes first.
    const timer = window.setTimeout(() => {
      if (session !== undefined && !lock.current) void reload(owner, member);
    }, 0);
    function onFocus() {
      if (!lock.current && session !== undefined) void reload(owner, member);
    }
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [owner, member, session, reload, pathname]);
  const change = useCallback(
    async (c: Change) => {
      if (lock.current || session === undefined) return false;
      lock.current = true;
      setBusy(true);
      let uid = owner;
      try {
        if (!supabase) throw Error("SHOP_AUTH_REQUIRED");
        const s = await guestSession(); // only on explicit shopping action, never browse
        if (!s) throw Error("SHOP_AUTH_REQUIRED");
        uid = s.user.id;
        // Do not perform a stale action against a different signed-in customer.
        if (owner && uid !== owner) throw Error("SHOP_AUTH_REQUIRED");
        await changeShopping(c);
        await reload(uid, !s.user.is_anonymous);
        setFeedback({
          owner: uid,
          text: {
            add: "Added to your bag.",
            set: "Quantity updated.",
            remove: "Item removed.",
            clear: "Shopping bag cleared.",
            wish_add: "Saved to your wishlist.",
            wish_remove: "Removed from your wishlist.",
            wish_move: "Moved to your shopping bag.",
          }[c.action],
        });
        return true;
      } catch (e) {
        if (uid) await reload(uid, member);
        setFeedback({ owner: uid, text: shoppingError(e) });
        return false;
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [owner, member, session, reload],
  );
  const visible = view.owner === owner ? view : initial;
  const dismissMerge = () => {
    clearTransfer();
    void refresh();
  };
  return (
    <ShoppingContext.Provider
      value={{
        state: visible.state,
        loading: session === undefined || visible.loading,
        busy,
        error: visible.error,
        notice: feedback.owner === owner ? feedback.text : "",
        mergeError: visible.mergeError,
        refresh,
        change,
        dismissMerge,
      }}
    >
      {children}
    </ShoppingContext.Provider>
  );
}
