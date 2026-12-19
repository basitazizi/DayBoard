import { describe, expect, it } from "vitest";
import { isCaptchaError, TURNSTILE_SCRIPT_URL, TURNSTILE_SITE_KEY } from "@/lib/turnstile";

describe("turnstile", () => {
  it("uses DayBoard's public site key when no env key is set", () => {
    expect(TURNSTILE_SITE_KEY).toBe(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "0x4AAAAAAGtFC4aXWLSg5ofx");
  });

  it("loads Cloudflare's script for explicit rendering", () => {
    expect(TURNSTILE_SCRIPT_URL).toBe("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
  });

  it("recognises Supabase's CAPTCHA rejections", () => {
    expect(isCaptchaError({ message: "captcha protection: request disallowed (invalid-input-response)" })).toBe(true);
    expect(isCaptchaError({ message: "x", code: "captcha_failed" })).toBe(true);
    expect(isCaptchaError({ message: "Invalid login credentials", code: "invalid_credentials" })).toBe(false);
    expect(isCaptchaError(null)).toBe(false);
  });
});
