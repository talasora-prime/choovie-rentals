/** Next calls this once, before the server takes its first request. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  (await import("./lib/no-transform")).sendHtmlUntouched();
  (await import("./lib/payments/start-up")).logPayments();
}
