export type PasswordResetEmail = { subject: string; text: string; html: string };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** `resetUrl` must be an absolute link built from APP_URL. */
export function passwordResetEmail(resetUrl: string, expiresInMinutes = 60): PasswordResetEmail {
  const subject = "Reset your Choovie Rentals password";
  const text = [
    "Hi,",
    "",
    "We received a request to reset the password for your Choovie Rentals account.",
    "Open this link to choose a new password:",
    "",
    resetUrl,
    "",
    `The link expires in ${expiresInMinutes} minutes and works once.`,
    "If you did not ask for this, you can ignore this email. Your password will not change.",
    "",
    "Choovie Rentals",
  ].join("\n");
  const href = escapeHtml(resetUrl);
  const html = `<!doctype html>
<html>
  <body style="font-family: Arial, Helvetica, sans-serif; color: #1a1a1a; line-height: 1.5;">
    <p>Hi,</p>
    <p>We received a request to reset the password for your Choovie Rentals account.</p>
    <p><a href="${href}" style="display: inline-block; padding: 10px 18px; background: #c8102e; color: #ffffff; text-decoration: none; border-radius: 4px;">Choose a new password</a></p>
    <p>Or copy this link into your browser:<br><a href="${href}">${href}</a></p>
    <p>The link expires in ${expiresInMinutes} minutes and works once.</p>
    <p>If you did not ask for this, you can ignore this email. Your password will not change.</p>
    <p>Choovie Rentals</p>
  </body>
</html>`;
  return { subject, text, html };
}
