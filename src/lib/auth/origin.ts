import { appUrl } from "@/lib/email";

/**
 * True when a state-changing request comes from our own pages. Browsers always send Origin with POST, PATCH and DELETE,
 * so a request without it is refused too. Stripe's webhook has its own signature and does not use this.
 */
export function fromOurSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const host = request.headers.get("host") ?? new URL(request.url).host;
  return new URL(origin).host === host || origin === appUrl();
}
