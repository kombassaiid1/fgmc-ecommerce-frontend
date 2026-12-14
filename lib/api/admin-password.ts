import { apiRequest } from "@/lib/api/http-client";

// Called from the browser, not from a server action: the backend limits these by the caller's address.

/** E-mails a reset link. The answer is the same whether or not the address has an account. */
export async function requestAdminPasswordReset(email: string): Promise<{ message: string }> {
  return apiRequest({ path: "/auth/forgot-password", method: "POST", body: JSON.stringify({ email }) });
}

/** Sets the new password with the token carried by the e-mailed link. */
export async function resetAdminPassword(token: string, newPassword: string): Promise<{ message: string }> {
  return apiRequest({ path: "/auth/reset-password", method: "POST", body: JSON.stringify({ token, newPassword }) });
}
