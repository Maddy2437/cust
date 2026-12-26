import type { Database } from "@/types/database";
import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
if (key && !key.startsWith("sb_publishable_"))
  throw Error("Use a Supabase publishable key");
export const supabase =
  url && key
    ? createClient<Database>(url, key, {
        auth: { flowType: "pkce", storageKey: "store-cust-session" },
      })
    : null;
