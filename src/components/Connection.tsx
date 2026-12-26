import { Database } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
export function Connection() {
  const [status, set] = useState(
    supabase ? "Ready to check" : "Supabase configuration missing",
  );
  async function check() {
    if (!supabase) return;
    set("Checking…");
    try {
      const { error } = await supabase
        .from("categories")
        .select("id", { head: true })
        .limit(1);
      set(error ? "Catalog check failed" : "Catalog endpoint reachable");
    } catch {
      set("Connection failed");
    }
  }
  return (
    <section className="flex flex-wrap items-center gap-4 border-t border-current/20 py-6 text-sm">
      <Database size={18} aria-hidden />
      <span role="status">{status}</span>
      {supabase && (
        <button
          disabled={status === "Checking…"}
          className="cursor-pointer rounded bg-accent px-4 py-3 text-white disabled:opacity-60"
          onClick={check}
        >
          Check connection
        </button>
      )}
    </section>
  );
}
