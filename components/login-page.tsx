"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Eye, EyeOff, Plus, Sparkles } from "lucide-react";
import { GoogleButton } from "./google-button";
import { LogoMark } from "./logo-mark";
import { TurnstileWidget, type TurnstileHandle } from "./turnstile-widget";
import { useSupabaseAuth } from "@/lib/auth";
import { markWelcomed } from "@/lib/app-entry";
import { parseAuthCallback, RESET_PASSWORD_PATH } from "@/lib/auth-links";
import { localTimezone } from "@/lib/date-utils";
import { supabase } from "@/lib/supabase";
import { CAPTCHA_FAILED_MESSAGE, isCaptchaError } from "@/lib/turnstile";
import { Button, Field, Notice, Segmented, TextInput } from "./ui";

type AuthMode = "signin" | "signup" | "reset";

export function LoginPage() {
  const router = useRouter();
  const auth = useSupabaseAuth();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Supabase requires a Turnstile token for email sign-in, sign-up and reset emails (not for Google or guest mode).
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);

  useEffect(() => {
    if (!auth.loading && auth.user) {
      markWelcomed();
      router.replace("/");
    }
  }, [auth.loading, auth.user, router]);

  // Opened from the Welcome screen's "Create an account" button: start on Sign up.
  // Also shows why someone landed here: their account was just deleted, or Google sign-in came back with an error.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const requested = query.get("mode");
    if (requested === "signup" || requested === "reset") setMode(requested);
    if (query.get("deleted") === "1") setMessage("Your account and all its data were deleted. You can create a new account with the same email any time.");
    const callback = parseAuthCallback(window.location.href);
    if (callback.kind === "error") {
      setError(callback.message);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
  }, []);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setMessage(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (!captchaToken) {
      setError("Wait for the security check below to finish, then try again.");
      return;
    }
    setSubmitting(true);

    const normalizedEmail = email.trim();
    const normalizedName = displayName.trim().slice(0, 80);

    if (mode === "reset") {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo: `${window.location.origin}${RESET_PASSWORD_PATH}`, captchaToken });
      setSubmitting(false);
      turnstileRef.current?.reset();
      if (isCaptchaError(resetError)) {
        setError(CAPTCHA_FAILED_MESSAGE);
        return;
      }
      // Same message whether or not an account exists, so this form can't be used to find out who has one.
      if (resetError && /rate|security purposes|seconds/i.test(resetError.message)) {
        setError("Too many reset emails were requested. Wait a minute, then try again.");
        return;
      }
      if (resetError && resetError.status !== undefined && resetError.status >= 500) {
        setError("Couldn't send the reset email right now. Please try again in a moment.");
        return;
      }
      setMessage(`If there's a DayBoard account for ${normalizedEmail}, a link to reset your password is on its way. Check your inbox and spam folder.`);
      return;
    }

    if (mode === "signup" && !normalizedName) {
      setSubmitting(false);
      setError("Enter a display name.");
      return;
    }

    const result =
      mode === "signup"
        ? await supabase.auth.signUp({ email: normalizedEmail, password, options: { data: { display_name: normalizedName, timezone: localTimezone() }, captchaToken } })
        : await supabase.auth.signInWithPassword({ email: normalizedEmail, password, options: { captchaToken } });

    setSubmitting(false);
    turnstileRef.current?.reset();
    if (result.error) {
      setError(isCaptchaError(result.error) ? CAPTCHA_FAILED_MESSAGE : result.error.message);
      return;
    }
    if (mode === "signup" && !result.data.session) {
      setMessage("Account created. Check your email to confirm it, then sign in.");
      setMode("signin");
      return;
    }
    router.replace("/");
  }

  return (
    <main className="safe-top min-h-dvh bg-bg text-ink">
      <div className="mx-auto grid min-h-dvh max-w-6xl lg:grid-cols-[0.95fr_1.05fr]">
        <section className="hero-gradient m-4 hidden flex-col rounded-[28px] p-10 text-white lg:flex">
          <div className="flex items-center gap-3 text-2xl font-bold tracking-[-0.02em]">
            <LogoMark size={44} invert />
            DayBoard
          </div>
          <div className="mt-auto">
            <p className="max-w-md text-4xl font-bold leading-tight tracking-[-0.02em]">Know what to do next, and add anything in one step.</p>
            <ul className="mt-8 grid gap-4 text-lg text-white/90">
              <li className="flex items-center gap-3">
                <CalendarDays className="h-5 w-5 shrink-0" /> Classes, tasks, exams and habits in one place
              </li>
              <li className="flex items-center gap-3">
                <Plus className="h-5 w-5 shrink-0" /> Type it in your own words and DayBoard files it
              </li>
              <li className="flex items-center gap-3">
                <Sparkles className="h-5 w-5 shrink-0" /> An assistant that plans your study time
              </li>
            </ul>
          </div>
        </section>

        <section className="flex items-center justify-center px-5 py-10">
          <div className="w-full max-w-md">
            <Link href="/" onClick={markWelcomed} className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink">
              <ArrowLeft className="h-4 w-4" />
              Continue without an account
            </Link>
            <h1 className="text-3xl font-bold tracking-[-0.02em]">{mode === "signin" ? "Welcome back" : mode === "signup" ? "Create your account" : "Reset your password"}</h1>
            <p className="mb-6 mt-2 text-ink-2">
              {mode === "signin" ? "Sign in to see your DayBoard on every device." : mode === "signup" ? "Your account keeps your data in sync across your phone, laptop and wall display." : "Enter the email you use for DayBoard and we'll send you a link to choose a new password."}
            </p>

            {mode === "reset" ? null : (
              <Segmented
                label="Sign in or sign up"
                className="mb-5 w-full [&>button]:flex-1"
                value={mode}
                onChange={switchMode}
                options={[
                  { value: "signin", label: "Sign in" },
                  { value: "signup", label: "Sign up" }
                ]}
              />
            )}

            <form onSubmit={submit} className="grid gap-4 rounded-card border border-line bg-surface p-5 shadow-card">
              {mode === "reset" ? null : (
                <>
                  <GoogleButton
                    label={mode === "signup" ? "Sign up with Google" : "Continue with Google"}
                    disabled={submitting}
                    onError={(next) => {
                      setMessage(null);
                      setError(next);
                    }}
                  />
                  <div className="flex items-center gap-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-3" aria-hidden="true">
                    <span className="h-px flex-1 bg-line" />
                    or
                    <span className="h-px flex-1 bg-line" />
                  </div>
                </>
              )}
              {mode === "signup" ? (
                <Field label="Display name">
                  <TextInput value={displayName} onChange={(event) => setDisplayName(event.target.value)} required maxLength={80} placeholder="Your name" autoComplete="name" />
                </Field>
              ) : null}
              <Field label="Email">
                <TextInput value={email} onChange={(event) => setEmail(event.target.value)} type="email" required placeholder="you@example.com" autoComplete="email" />
              </Field>
              {mode === "reset" ? null : (
                <Field label="Password">
                  <div className="relative">
                    <TextInput value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? "text" : "password"} required minLength={6} placeholder="At least 6 characters" autoComplete={mode === "signin" ? "current-password" : "new-password"} className="pr-11" />
                    <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-lg text-ink-2 hover:bg-track" aria-label={showPassword ? "Hide password" : "Show password"}>
                      {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                </Field>
              )}
              {mode === "signin" ? (
                <button type="button" onClick={() => switchMode("reset")} className="-mt-2 justify-self-end text-[13px] font-semibold text-ink-2 underline-offset-2 hover:text-ink hover:underline">
                  Forgot password?
                </button>
              ) : null}
              <TurnstileWidget ref={turnstileRef} onToken={setCaptchaToken} />
              {error ? <Notice tone="rose">{error}</Notice> : null}
              {message ? <Notice tone="green">{message}</Notice> : null}
              <Button type="submit" variant="primary" size="lg" disabled={submitting}>
                {submitting ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
              </Button>
              {mode === "reset" ? (
                <button type="button" onClick={() => switchMode("signin")} className="justify-self-center text-sm font-semibold text-ink-2 hover:text-ink">
                  Back to sign in
                </button>
              ) : null}
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
