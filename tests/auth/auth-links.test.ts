import { describe, expect, it } from "vitest";
import { authErrorMessage, isRecoveryLink, NATIVE_AUTH_CALLBACK, parseAuthCallback, readAuthParams, recoveryFlagIsFresh, RECOVERY_WINDOW_MS } from "@/lib/auth-links";

describe("reading auth links", () => {
  it("merges query and hash, with the hash winning", () => {
    const params = readAuthParams("https://dayboard.dev/login?mode=signup&type=a#type=b&x=1");
    expect(params.get("mode")).toBe("signup");
    expect(params.get("type")).toBe("b");
    expect(params.get("x")).toBe("1");
  });

  it("reads tokens from a Supabase implicit redirect", () => {
    expect(parseAuthCallback("https://dayboard.dev/reset-password#access_token=AT&expires_in=3600&refresh_token=RT&token_type=bearer&type=recovery")).toEqual({
      kind: "tokens",
      accessToken: "AT",
      refreshToken: "RT",
      type: "recovery"
    });
  });

  it("reads the PKCE code from the app's deep link", () => {
    expect(parseAuthCallback(`${NATIVE_AUTH_CALLBACK}?code=abc-123`)).toEqual({ kind: "code", code: "abc-123" });
  });

  it("reads token-hash links", () => {
    expect(parseAuthCallback("https://dayboard.dev/reset-password?token_hash=th&type=recovery")).toEqual({ kind: "token_hash", tokenHash: "th", type: "recovery" });
  });

  it("turns an expired email link into plain language", () => {
    const result = parseAuthCallback("https://dayboard.dev/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
    expect(result).toEqual({ kind: "error", code: "otp_expired", message: "This link has expired or has already been used. Request a new one." });
  });

  it("reports a cancelled Google sign-in", () => {
    expect(authErrorMessage("access_denied", "")).toBe("Sign-in was cancelled.");
    expect(parseAuthCallback(`${NATIVE_AUTH_CALLBACK}?error=access_denied&error_description=User+cancelled+the+login`)).toMatchObject({ kind: "error", message: "Sign-in was cancelled." });
  });

  it("returns none for ordinary pages", () => {
    expect(parseAuthCallback("https://dayboard.dev/login?mode=signin")).toEqual({ kind: "none" });
  });

  it("recognises only real recovery links", () => {
    expect(isRecoveryLink("https://dayboard.dev/#access_token=a&refresh_token=b&type=recovery")).toBe(true);
    expect(isRecoveryLink("https://dayboard.dev/reset-password?token_hash=t&type=recovery")).toBe(true);
    expect(isRecoveryLink("https://dayboard.dev/#access_token=a&refresh_token=b&type=signup")).toBe(false);
    expect(isRecoveryLink("https://dayboard.dev/reset-password?type=recovery")).toBe(false);
  });

  it("only trusts a recent recovery flag", () => {
    const now = 1_800_000_000_000;
    expect(recoveryFlagIsFresh(String(now - 1000), now)).toBe(true);
    expect(recoveryFlagIsFresh(String(now - RECOVERY_WINDOW_MS - 1), now)).toBe(false);
    expect(recoveryFlagIsFresh(null, now)).toBe(false);
    expect(recoveryFlagIsFresh("garbage", now)).toBe(false);
    expect(recoveryFlagIsFresh(String(now + 60_000), now)).toBe(false);
  });
});
