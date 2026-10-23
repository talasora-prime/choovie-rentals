import { normalizeEmail } from "@/lib/auth/identifiers";

/**
 * Username and display-name edits stay signed-in changes.
 * Email and password edits need the current password.
 */
export function sensitiveAccountChange(input: {
  email: string;
  storedEmail: string;
  newPassword: string;
  confirmPassword: string;
}): boolean {
  const emailChanged = normalizeEmail(input.email) !== normalizeEmail(input.storedEmail);
  return emailChanged || input.newPassword.length > 0 || input.confirmPassword.length > 0;
}
