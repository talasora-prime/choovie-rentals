import Link from "next/link";
import { ChevronRight } from "lucide-react";

export function QueuePage({ children }: { children: React.ReactNode }) {
  return (
    <div data-queue-page className="mx-auto grid w-full min-w-0 max-w-[1600px] gap-8 px-4 pb-10 pt-8 sm:px-6 lg:px-12 lg:pt-10">
      <header className="grid gap-3">
        <nav aria-label="Breadcrumb" className="text-xs text-muted">
          <ol className="flex items-center gap-2">
            <li>
              <Link href="/" className="hover:text-gold">Home</Link>
            </li>
            <li aria-hidden="true"><ChevronRight size={12} /></li>
            <li aria-current="page" className="text-white">Movie Queue</li>
          </ol>
        </nav>
        <h1 className="text-3xl lg:text-4xl">Movie Queue</h1>
        <p className="text-muted">Choose what to watch next, then set your priority order.</p>
      </header>
      {children}
    </div>
  );
}
