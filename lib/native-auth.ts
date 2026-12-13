"use client";

import { createClient, type SupportedStorage } from "@supabase/supabase-js";
import { NATIVE_AUTH_CALLBACK, parseAuthCallback } from "./auth-links";
import { supabase } from "./supabase";

/**
 * Google sign-in inside the Android (and any future Capacitor iOS) app.
 *
 * Google refuses to sign people in inside an app's embedded web view, so the app opens Google in the system
 * browser (a Custom Tab), and Supabase sends the person back through the deep link dev.dayboard.app://auth/callback.
 * That link carries a one-time code, not tokens (PKCE): the code is useless to anything except this app, which kept
 * the matching secret. The app swaps it for a session and hands the session to the normal DayBoard client.
 */

export const NATIVE_AUTH_EVENT = "dayboard:native-auth";
export type NativeAuthEventDetail = { error: string | null };

const HELPER_STORAGE_KEY = "dayboard-native-oauth";

/** Shown in app builds made before Google sign-in existed (they lack the Browser/App plugins). */
export const UPDATE_APP_MESSAGE = "To sign in with Google, update DayBoard from Google Play. You can also sign in with your email and password.";

/**
 * Storage for the helper client: the PKCE secret is kept in localStorage (so it survives Android restarting the app
 * while the browser is open), but the session is only held in memory. It is passed straight to the main client and
 * never stored twice, so the helper can never refresh it behind the main client's back.
 */
const memory = new Map<string, string>();
const helperStorage: SupportedStorage = {
  getItem: (key) => (key.endsWith("code-verifier") ? safeLocal(() => localStorage.getItem(key)) ?? null : memory.get(key) ?? null),
  setItem: (key, value) => {
    if (key.endsWith("code-verifier")) safeLocal(() => localStorage.setItem(key, value));
    else memory.set(key, value);
  },
  removeItem: (key) => {
    if (key.endsWith("code-verifier")) safeLocal(() => localStorage.removeItem(key));
    else memory.delete(key);
  }
};

function safeLocal<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch {
    return undefined;
  }
}

/** Forgets everything the helper kept: the session in memory and every PKCE secret (each code works only once anyway). */
function clearHelperStorage() {
  memory.clear();
  safeLocal(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith(HELPER_STORAGE_KEY)) localStorage.removeItem(key);
  });
}

let helper: ReturnType<typeof createClient> | null = null;
function helperClient() {
  helper ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL as string, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string, {
    auth: { flowType: "pkce", storageKey: HELPER_STORAGE_KEY, storage: helperStorage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false }
  });
  return helper;
}

type Plugins = { Browser: typeof import("@capacitor/browser").Browser; App: typeof import("@capacitor/app").App };
// Wrapped in an object: a Capacitor plugin is a proxy that answers to `then`, so it can't be returned bare from an async function.
let pluginsPromise: Promise<{ plugins: Plugins } | null> | null = null;

/** The Browser and App plugins, or null on the website and in app builds that don't include them yet. */
function nativePlugins(): Promise<{ plugins: Plugins } | null> {
  pluginsPromise ??= (async () => {
    if (typeof window === "undefined") return null;
    const { Capacitor } = await import("@capacitor/core");
    if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("Browser") || !Capacitor.isPluginAvailable("App")) return null;
    const [{ Browser }, { App }] = await Promise.all([import("@capacitor/browser"), import("@capacitor/app")]);
    return { plugins: { Browser, App } };
  })().catch(() => null);
  return pluginsPromise;
}

function announce(detail: NativeAuthEventDetail) {
  window.dispatchEvent(new CustomEvent<NativeAuthEventDetail>(NATIVE_AUTH_EVENT, { detail }));
}

const handled = new Set<string>();

/** Finishes sign-in from the deep link. Exported for tests. */
export async function completeNativeSignIn(url: string): Promise<NativeAuthEventDetail | null> {
  if (!url.startsWith(NATIVE_AUTH_CALLBACK) || handled.has(url)) return null;
  handled.add(url);

  const callback = parseAuthCallback(url);
  let result: NativeAuthEventDetail;
  if (callback.kind === "code") {
    const { data, error } = await helperClient().auth.exchangeCodeForSession(callback.code);
    clearHelperStorage();
    if (error || !data.session) {
      result = { error: "Google sign-in didn't finish. Please try again." };
    } else {
      const { error: setError } = await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
      result = { error: setError ? "Google sign-in didn't finish. Please try again." : null };
    }
  } else if (callback.kind === "tokens") {
    const { error } = await supabase.auth.setSession({ access_token: callback.accessToken, refresh_token: callback.refreshToken });
    result = { error: error ? "Google sign-in didn't finish. Please try again." : null };
  } else if (callback.kind === "error") {
    result = { error: callback.message };
  } else {
    result = { error: "Google sign-in didn't finish. Please try again." };
  }
  announce(result);
  return result;
}

let listening = false;

/** Listens for the deep link back from Google. Safe to call many times; does nothing on the website. */
export async function installNativeAuthListener() {
  if (listening) return;
  const native = await nativePlugins();
  if (!native || listening) return;
  listening = true;
  const { App, Browser } = native.plugins;
  await App.addListener("appUrlOpen", ({ url }) => {
    if (!url?.startsWith(NATIVE_AUTH_CALLBACK)) return;
    void Browser.close().catch(() => undefined);
    void completeNativeSignIn(url);
  });
  // If Android closed the app while Google was open, it restarts with the link instead of delivering it.
  const launch = await App.getLaunchUrl().catch(() => undefined);
  if (launch?.url?.startsWith(NATIVE_AUTH_CALLBACK)) void completeNativeSignIn(launch.url);
}

/** True inside the app (Android/iOS shell), whether or not this build can do Google sign-in. */
export function insideNativeApp() {
  if (typeof window === "undefined") return false;
  const scope = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  return Boolean(scope.Capacitor?.isNativePlatform?.());
}

/** Opens Google sign-in in the system browser. Resolves once the browser is open; the result arrives as NATIVE_AUTH_EVENT. */
export async function startNativeGoogleSignIn(): Promise<{ error: string | null }> {
  const native = await nativePlugins();
  if (!native) return { error: UPDATE_APP_MESSAGE };
  await installNativeAuthListener();

  const { data, error } = await helperClient().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: NATIVE_AUTH_CALLBACK, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } }
  });
  if (error || !data.url) return { error: "Couldn't start Google sign-in. Please try again." };
  await native.plugins.Browser.open({ url: data.url });
  return { error: null };
}
