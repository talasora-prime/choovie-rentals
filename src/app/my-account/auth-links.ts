/** Keep plan and a validated return path on compact auth navigation. */
export function authHref(path: string, plan: string | null, nextPath = "/my-account"): string {
  const params = new URLSearchParams();
  if (plan) params.set("plan", plan);
  if (nextPath && nextPath !== "/my-account") params.set("next", nextPath);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
