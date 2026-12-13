import { createClient } from "@supabase/supabase-js";
import { isRecoveryLink, RECOVERY_FLAG_KEY, RESET_PASSWORD_PATH } from "./auth-links";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Missing Supabase environment variables.");
}

/**
 * A password reset link signs the person in, so it has to be noticed before the client reads (and removes) the
 * tokens from the address bar. Remember it for /reset-password, and if Supabase sent the link to another page
 * (e.g. the Site URL because /reset-password isn't on the redirect list yet), take the tokens there instead of
 * silently signing in on the home screen.
 */
function handlePasswordRecoveryLink(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (!isRecoveryLink(window.location.href)) return false;
    sessionStorage.setItem(RECOVERY_FLAG_KEY, String(Date.now()));
    if (window.location.pathname === RESET_PASSWORD_PATH) return false;
    window.location.replace(RESET_PASSWORD_PATH + window.location.search + window.location.hash);
    return true;
  } catch {
    return false;
  }
}

const movingToResetPage = handlePasswordRecoveryLink();

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // While moving a reset link to /reset-password, leave the tokens for that page to read.
    detectSessionInUrl: !movingToResetPage
  }
});
