import type { ReactNode } from "react";

/** A message inside the page. `bad` announces itself at once. */
export function Notice({ tone = "info", title, children, action }: { tone?: "info" | "good" | "warn" | "bad"; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={`ui-notice ui-notice-${tone}`} role={tone === "bad" ? "alert" : undefined}>
      <div>
        {title ? <p className="ui-notice-title">{title}</p> : null}
        {children ? <div className="ui-notice-text">{children}</div> : null}
      </div>
      {action}
    </div>
  );
}

/** Nothing here yet: say why, and offer the one next step. */
export function EmptyState({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="ui-empty">
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

export function PosterSkeletons({ count = 12 }: { count?: number }) {
  return (
    <div className="ui-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="ui-skeleton-card"><span /><i /><i /></div>
      ))}
    </div>
  );
}
