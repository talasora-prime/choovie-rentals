import { dollars, type Plan } from "@/lib/plans";

/** What happens after logging in, when somebody came here to do something. */
export function WhyHere({ plan, next, signUp = false }: { plan: Plan | null; next: string; signUp?: boolean }) {
  const start = signUp ? "Create an account" : "Log in";
  if (plan) return <p>You chose <strong>{plan.name}</strong>, {dollars(plan.priceCents)} a month. {start} to go on.</p>;
  if (next.startsWith("/checkout") || next.startsWith("/cart")) return <p>{start} to place your order.</p>;
  if (next.startsWith("/movie-que")) return <p>{start} to use your Movie Queue.</p>;
  // From a public page only "Add to queue" leads here, and the disc is remembered (addAfterLogin).
  if (next === "/" || next.startsWith("/product") || next.startsWith("/search")) return <p>{start} to add your pick to your Movie Queue.</p>;
  return null;
}
