export function QueuePage({ children }: { children: React.ReactNode }) {
  return (
    <div data-queue-page className="mx-auto grid w-full min-w-0 max-w-[1600px] gap-8 px-6 pb-10 pt-8 lg:px-12 lg:pt-10">
      <header className="grid gap-3">
        <h1 className="text-4xl">Movie Queue</h1>
        <p className="text-muted">Choose what to watch next, then set your priority order.</p>
      </header>
      {children}
    </div>
  );
}
