import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { dollars, plans } from "@/lib/plans";

export const metadata: Metadata = { title: "Subscribe" };

// Subscribe plans card. Get This Plan starts a Stripe Billing checkout in test mode (demo payments).
export default function Subscribe() {
  return (
    <section className="shell py-12 sm:py-14">
      <h1 className="text-3xl font-bold">Choose your plan</h1>
      <p className="mt-2 text-muted">Shipping is included both ways. A month ships in batches.</p>
      <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((p) => (
          <article key={p.slug} className={`relative grid min-w-0 gap-4 rounded-lg border bg-panel p-6 ${p.popular ? "mt-3 border-gold md:mt-0" : "border-line"}`}>
            {p.popular && <span className="absolute -top-3 left-6 rounded-[var(--radius-btn)] bg-gold px-2 py-0.5 text-xs font-bold text-black">Popular</span>}
            <h2 className="text-lg font-semibold">{p.name}</h2>
            <p className="text-3xl font-bold">
              {dollars(p.priceCents)}
              <span className="text-sm font-normal text-muted">/month</span>
            </p>
            <ul className="grid gap-2 text-sm text-muted">
              {[`${p.discsPerMonth} discs a month`, `${p.atATime} at a time`, `${p.ordersPerMonth} orders a month`].map((line) => (
                <li key={line} className="flex items-center gap-2">
                  <Check size={16} className="text-gold" aria-hidden="true" /> {line}
                </li>
              ))}
            </ul>
            <Link href={`/my-account?plan=${p.slug}`} className="btn justify-center">
              Get This Plan
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
