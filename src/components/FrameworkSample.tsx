import type { FrameworkSample } from "../lib/framework-sample";

export function FrameworkSampleView({ sample }: { sample: FrameworkSample }) {
  return (
    <section className="shell py-16">
      <p className="text-sm font-semibold text-gold">Choovie Rentals</p>
      <h1 className="mt-3 text-3xl font-bold sm:text-4xl">Framework</h1>
      <p className="mt-4 max-w-2xl text-muted">
        This page reads the plans table through the Postgres connection. An empty table stays empty, and a connection
        problem is reported here instead of being replaced with the in-memory catalog.
      </p>

      <div className="mt-8 max-w-2xl rounded-[var(--radius-btn)] border border-line bg-panel p-6" role="status">
        {sample.status === "unavailable" ? (
          <>
            <h2 className="text-lg font-semibold">Database unavailable</h2>
            <p className="mt-2 text-sm text-muted">{sample.reason}</p>
          </>
        ) : null}

        {sample.status === "empty" ? (
          <>
            <h2 className="mt-0 text-lg font-semibold">Connected to {sample.database}</h2>
            <p className="mt-2 text-sm text-muted">The plans table has no rows.</p>
          </>
        ) : null}

        {sample.status === "ready" ? (
          <>
            <h2 className="text-lg font-semibold">Connected to {sample.database}</h2>
            <p className="mt-2 text-sm text-muted">Rows read from Postgres.</p>
            <ul className="mt-4 grid gap-2">
              {sample.plans.map((plan) => (
                <li key={plan.slug} className="break-words text-sm">
                  <span className="font-semibold">{plan.name}</span>
                  <span className="text-muted"> · {plan.slug}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>

      <div className="mt-8">
        <a href="/" className="btn">
          Back to homepage
        </a>
      </div>
    </section>
  );
}
