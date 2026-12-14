import type { Metadata } from "next";

import { ResetPasswordForm } from "./reset-password-form";

// The address carries a one-time token: it must not be indexed, nor sent on as a referrer.
export const metadata: Metadata = { title: "Nouveau mot de passe", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function AdminResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ResetPasswordForm token={typeof token === "string" ? token : ""} />;
}
