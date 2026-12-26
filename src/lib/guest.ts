import { supabase } from "./supabase";
// Invoke only at explicit shopping actions. Never silently replace a signed-in identity.
export async function guestSession(captchaToken?: string) {
  if (!supabase) throw Error("Store unavailable");
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data.session) return data.session;
  const result = await supabase.auth.signInAnonymously({
    options: { captchaToken },
  });
  if (result.error) throw result.error;
  return result.data.session;
}
