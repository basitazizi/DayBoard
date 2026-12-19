// Cloudflare Turnstile: the CAPTCHA Supabase checks on email sign-in, sign-up and password-reset requests.
// The site key is public. The widget's mode (Managed) is set on the key in the Cloudflare dashboard.

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "0x4AAAAAAGtFC4aXWLSg5ofx";

// Explicit rendering: the login page decides when and where the widget appears.
export const TURNSTILE_SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export interface TurnstileRenderOptions {
  sitekey: string;
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: (code?: string) => boolean | void;
  "timeout-callback"?: () => void;
  theme?: "light" | "dark" | "auto";
  size?: "normal" | "flexible" | "compact";
  action?: string;
}

export interface TurnstileApi {
  render(container: HTMLElement, options: TurnstileRenderOptions): string | undefined;
  reset(widgetId?: string): void;
  remove(widgetId?: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

/** Loads Cloudflare's script once per page. Rejects if it can't load (offline, blocked); the next call tries again. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === "undefined") return Promise.reject(new Error("Turnstile needs a browser."));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile didn't start.")));
    script.onerror = () => {
      script.remove();
      reject(new Error("Turnstile couldn't load."));
    };
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** True when Supabase turned a request away because the CAPTCHA token was missing, used, expired or invalid. */
export function isCaptchaError(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  return /captcha/i.test(error.message ?? "") || /captcha/i.test(error.code ?? "");
}

export const CAPTCHA_FAILED_MESSAGE = "The security check didn't go through. Wait for it to finish below, then try again.";
