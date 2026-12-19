"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { loadTurnstile, TURNSTILE_SITE_KEY, type TurnstileApi } from "@/lib/turnstile";

export interface TurnstileHandle {
  /** Tokens work once: call after every sign-in, sign-up or reset attempt to get a fresh one. */
  reset(): void;
}

/** Cloudflare Turnstile security check. Reports a token when it passes and null when it expires or fails. */
export function TurnstileWidget({ onToken, ref }: { onToken: (token: string | null) => void; ref?: Ref<TurnstileHandle> }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<{ api: TurnstileApi; id: string } | null>(null);
  const onTokenRef = useRef(onToken);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useImperativeHandle(ref, () => ({
    reset() {
      onTokenRef.current(null);
      const widget = widgetRef.current;
      if (widget) widget.api.reset(widget.id);
    }
  }), []);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        const id = api.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: document.documentElement.dataset.theme === "night" ? "dark" : "light",
          size: "flexible",
          callback: (token) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "timeout-callback": () => onTokenRef.current(null),
          "error-callback": () => {
            onTokenRef.current(null);
            // Let Turnstile show its own message and retry by itself.
            return false;
          }
        });
        if (id) widgetRef.current = { api, id };
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      const widget = widgetRef.current;
      widgetRef.current = null;
      if (widget) widget.api.remove(widget.id);
    };
  }, [attempt]);

  return (
    <div>
      <div ref={containerRef} className={failed ? undefined : "min-h-[65px]"} />
      {failed ? (
        <p className="text-sm text-ink-2">
          The security check couldn&apos;t load. Check your connection, then{" "}
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="font-semibold text-ink underline underline-offset-2">
            try again
          </button>
          .
        </p>
      ) : null}
    </div>
  );
}
