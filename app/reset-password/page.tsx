import type { Metadata } from "next";
import { ResetPasswordPage } from "@/components/reset-password-page";

export const metadata: Metadata = {
  title: "Reset password",
  // A page reached only from an email link: keep it out of search results.
  robots: { index: false, follow: false }
};

export default function Page() {
  return <ResetPasswordPage />;
}
