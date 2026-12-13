/**
 * Reading the links Supabase sends people back with: Google sign-in, password reset emails, and the app's deep link.
 * Pure functions (no browser APIs) so they can be unit-tested.
 */

/** Where Google sends people back to inside the Android/iOS app. Must be listed in Supabase → Auth → URL Configuration. */
export const NATIVE_AUTH_CALLBACK = "dev.dayboard.app://auth/callback";

/** Set (in sessionStorage) when this tab opened a password reset link, so /reset-password knows the session came from one. */
export const RECOVERY_FLAG_KEY = "dayboard:password-recovery";

/** How long after opening a reset link the new-password form stays available in that tab. */
export const RECOVERY_WINDOW_MS = 60 * 60 * 1000;

export const RESET_PASSWORD_PATH = "/reset-password";

/** Query and hash parameters of a URL, combined. Hash values win (that's where Supabase puts tokens and errors). */
export function readAuthParams(url: string): URLSearchParams {
  const hashIndex = url.indexOf("#");
  const beforeHash = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const hash = hashIndex === -1 ? "" : url.slice(hashIndex + 1);
  const queryIndex = beforeHash.indexOf("?");
  const params = new URLSearchParams(queryIndex === -1 ? "" : beforeHash.slice(queryIndex + 1));
  new URLSearchParams(hash).forEach((value, key) => params.set(key, value));
  return params;
}

export type AuthCallback =
  | { kind: "tokens"; accessToken: string; refreshToken: string; type: string | null }
  | { kind: "code"; code: string }
  | { kind: "token_hash"; tokenHash: string; type: string }
  | { kind: "error"; code: string; message: string }
  | { kind: "none" };

export function parseAuthCallback(url: string): AuthCallback {
  const params = readAuthParams(url);
  const error = params.get("error_code") || params.get("error");
  if (error || params.get("error_description")) {
    return { kind: "error", code: error || "unknown", message: authErrorMessage(error || "", params.get("error_description") || "") };
  }
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (accessToken && refreshToken) return { kind: "tokens", accessToken, refreshToken, type: params.get("type") };
  const code = params.get("code");
  if (code) return { kind: "code", code };
  const tokenHash = params.get("token_hash");
  if (tokenHash && params.get("type")) return { kind: "token_hash", tokenHash, type: params.get("type") as string };
  return { kind: "none" };
}

/** True when the URL is a password reset link landing (Supabase adds type=recovery). */
export function isRecoveryLink(url: string) {
  const params = readAuthParams(url);
  return params.get("type") === "recovery" && Boolean(params.get("access_token") || params.get("token_hash"));
}

/** Plain-language versions of the errors Supabase and Google put in the URL. */
export function authErrorMessage(code: string, description: string) {
  if (code === "otp_expired" || /expired|invalid/i.test(description)) return "This link has expired or has already been used. Request a new one.";
  if (code === "access_denied" && !description) return "Sign-in was cancelled.";
  if (/cancel/i.test(description)) return "Sign-in was cancelled.";
  return description ? description.replace(/\+/g, " ") : "Something went wrong signing in. Please try again.";
}

/** True if a recovery flag written at `flaggedAt` (ms) is still fresh at `now`. */
export function recoveryFlagIsFresh(flaggedAt: string | null, now: number) {
  const at = Number(flaggedAt);
  return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at < RECOVERY_WINDOW_MS;
}
