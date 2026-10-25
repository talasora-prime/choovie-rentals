import type { ReactNode } from "react";

export default function PageTransition({ children }: { children: ReactNode }) {
  return <div className="choovie-route-enter min-w-0">{children}</div>;
}
