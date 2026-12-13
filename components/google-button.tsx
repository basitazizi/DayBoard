"use client";

import { useEffect, useState } from "react";
import { insideNativeApp, NATIVE_AUTH_EVENT, startNativeGoogleSignIn, type NativeAuthEventDetail } from "@/lib/native-auth";
import { supabase } from "@/lib/supabase";

/** Google's "G" mark in its official colours (Google's sign-in branding guidelines ask for this exact logo). */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px] shrink-0" aria-hidden="true">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  );
}

/**
 * "Continue with Google". On the website it goes to Google and back to /login, where the session is picked up.
 * In the app it opens Google in the system browser (Google blocks sign-in inside apps' web views) and the app
 * finishes signing in when Google sends the person back.
 */
export function GoogleButton({ label = "Continue with Google", disabled, onError }: { label?: string; disabled?: boolean; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);

  // In the app: the browser closes and the result comes back as an event (success also signs in, which /login follows).
  useEffect(() => {
    const onResult = (event: Event) => {
      const { error } = (event as CustomEvent<NativeAuthEventDetail>).detail ?? { error: null };
      setBusy(false);
      if (error) onError(error);
    };
    window.addEventListener(NATIVE_AUTH_EVENT, onResult);
    return () => window.removeEventListener(NATIVE_AUTH_EVENT, onResult);
  }, [onError]);

  // Coming back from the browser without finishing (e.g. the person closed it): let them try again.
  useEffect(() => {
    if (!busy) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") window.setTimeout(() => setBusy(false), 1500);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [busy]);

  async function start() {
    setBusy(true);
    if (insideNativeApp()) {
      const { error } = await startNativeGoogleSignIn();
      if (error) {
        setBusy(false);
        onError(error);
      }
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/login`, queryParams: { prompt: "select_account" } }
    });
    if (error) {
      setBusy(false);
      onError("Couldn't start Google sign-in. Please try again.");
    }
  }

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={disabled || busy}
      className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-[14px] border border-line bg-surface px-5 text-[15px] font-semibold text-ink transition-colors hover:bg-surface-2 disabled:opacity-45"
    >
      <GoogleMark />
      {busy ? "Opening Google…" : label}
    </button>
  );
}
