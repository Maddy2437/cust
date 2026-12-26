import { useState, useEffect } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
export function useSession() {
  const [session, set] = useState<Session | null | undefined>(
    supabase ? undefined : null,
  );
  useEffect(() => {
    const sub = supabase?.auth.onAuthStateChange((_event, current) =>
      set(current),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  return session;
}
