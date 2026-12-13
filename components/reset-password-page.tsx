"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff } from "lucide-react";
import { LogoMark } from "./logo-mark";
import { markWelcomed } from "@/lib/app-entry";
import { parseAuthCallback, RECOVERY_FLAG_KEY, recoveryFlagIsFresh } from "@/lib/auth-links";
import { supabase } from "@/lib/supabase";
import { Button, Field, Notice, TextInput } from "./ui";

type Stage = "checking" | "ready" | "invalid" | "done";

const MIN_LENGTH = 8;

function markRecovery() {
  try {
    sessionStorage.setItem(RECOVERY_FLAG_KEY, String(Date.now()));
  } catch {
    // Storage blocked: the form still works for this page load.
  }
}

function clearRecovery() {
  try {
    sessionStorage.removeItem(RECOVERY_FLAG_KEY);
  } catch {
    // Nothing stored.
  }
}

function recoveryOpenedHere() {
  try {
    return recoveryFlagIsFresh(sessionStorage.getItem(RECOVERY_FLAG_KEY), Date.now());
  } catch {
    return false;
  }
}

/**
 * Where the "Reset your DayBoard password" email lands. The link signs the person in for this one purpose;
 * the form only appears when the page was opened from such a link (not just by being signed in), and the
 * new password is saved to their account, after which every other device is signed out.
 */
export function ResetPasswordPage() {
  const [stage, setStage] = useState<Stage>("checking");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" && active) {
        markRecovery();
        setStage("ready");
      }
    });

    (async () => {
      const callback = parseAuthCallback(window.location.href);
      if (callback.kind === "error") {
        window.history.replaceState(window.history.state, "", window.location.pathname);
        if (active) {
          setLinkError(callback.message);
          setStage("invalid");
        }
        return;
      }
      // Email templates that link with a token hash instead of Supabase's own confirmation link.
      if (callback.kind === "token_hash" && callback.type === "recovery") {
        const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: callback.tokenHash, type: "recovery" });
        window.history.replaceState(window.history.state, "", window.location.pathname);
        if (!active) return;
        if (verifyError) {
          setLinkError("This link has expired or has already been used. Request a new one.");
          setStage("invalid");
          return;
        }
        markRecovery();
        setStage("ready");
        return;
      }
      // Supabase's link: the client has already turned the tokens in the address into a session (see lib/supabase.ts).
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setStage((current) => (current === "ready" ? current : data.session && recoveryOpenedHere() ? "ready" : "invalid"));
    })();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (password.length < MIN_LENGTH) {
      setError(`Use at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }

    setSaving(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setSaving(false);
      const code = (updateError as { code?: string }).code;
      if (code === "same_password") setError("That's your current password. Choose a new one.");
      else if (code === "weak_password") setError(updateError.message || "That password is too easy to guess. Try a longer one.");
      else if (updateError.status === 401 || code === "session_not_found" || code === "bad_jwt") setError("This reset link has expired. Request a new one.");
      else setError(updateError.message || "Your password couldn't be changed. Please try again.");
      return;
    }

    // Anyone else who was signed in to this account (e.g. on a lost phone) is signed out now.
    await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
    clearRecovery();
    markWelcomed();
    setSaving(false);
    setPassword("");
    setConfirm("");
    setStage("done");
  }

  return (
    <main className="safe-top flex min-h-dvh items-center justify-center bg-bg px-5 py-10 text-ink">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center gap-2.5 text-lg font-bold tracking-[-0.02em]">
          <LogoMark size={32} />
          DayBoard
        </div>

        {stage === "checking" ? (
          <p className="text-ink-2" role="status">
            Checking your reset link…
          </p>
        ) : null}

        {stage === "invalid" ? (
          <>
            <h1 className="text-3xl font-bold tracking-[-0.02em]">This link doesn&apos;t work</h1>
            <p className="mb-6 mt-2 text-ink-2">{linkError ?? "Open the newest reset link from your email, or request a new one. Each link works once and expires after a while."}</p>
            <div className="grid gap-3 rounded-card border border-line bg-surface p-5 shadow-card">
              <Button variant="primary" size="lg" href="/login?mode=reset">
                Send a new reset link
              </Button>
              <Link href="/login" className="justify-self-center text-sm font-semibold text-ink-2 hover:text-ink">
                Back to sign in
              </Link>
            </div>
          </>
        ) : null}

        {stage === "ready" ? (
          <>
            <h1 className="text-3xl font-bold tracking-[-0.02em]">Choose a new password</h1>
            <p className="mb-6 mt-2 text-ink-2">After you save it, you&apos;ll stay signed in here and be signed out everywhere else.</p>
            <form onSubmit={submit} className="grid gap-4 rounded-card border border-line bg-surface p-5 shadow-card">
              {/* Lets password managers save the new password against the right account. */}
              <input type="text" name="username" autoComplete="username" hidden readOnly />
              <Field label="New password">
                <div className="relative">
                  <TextInput value={password} onChange={(event) => setPassword(event.target.value)} type={show ? "text" : "password"} required minLength={MIN_LENGTH} placeholder={`At least ${MIN_LENGTH} characters`} autoComplete="new-password" className="pr-11" />
                  <button type="button" onClick={() => setShow((value) => !value)} className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-lg text-ink-2 hover:bg-track" aria-label={show ? "Hide passwords" : "Show passwords"}>
                    {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                  </button>
                </div>
              </Field>
              <Field label="Confirm new password">
                <TextInput value={confirm} onChange={(event) => setConfirm(event.target.value)} type={show ? "text" : "password"} required minLength={MIN_LENGTH} placeholder="Type it again" autoComplete="new-password" />
              </Field>
              {error ? <Notice tone="rose">{error}</Notice> : null}
              <Button type="submit" variant="primary" size="lg" disabled={saving}>
                {saving ? "Saving…" : "Save new password"}
              </Button>
            </form>
          </>
        ) : null}

        {stage === "done" ? (
          <>
            <CheckCircle2 className="mb-4 h-10 w-10 text-green" aria-hidden="true" />
            <h1 className="text-3xl font-bold tracking-[-0.02em]">Password updated</h1>
            <p className="mb-6 mt-2 text-ink-2">Use your new password the next time you sign in. Other devices have been signed out.</p>
            <Button variant="primary" size="lg" href="/" full>
              Open DayBoard
            </Button>
          </>
        ) : null}
      </div>
    </main>
  );
}
