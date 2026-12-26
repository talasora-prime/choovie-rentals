// Moves the clock of a dev server, to look at late returns: see account-states.ts. Never part of the site.
const wanted = process.env.MOVED_CLOCK && Date.parse(`${process.env.MOVED_CLOCK}T18:00:00Z`);
if (wanted && process.env.NODE_ENV !== "production") {
  const Real = Date;
  const shift = wanted - Real.now();
  const moved = { now: () => Real.now() + shift };
  globalThis.Date = new Proxy(Real, {
    construct: (target, args, self) => Reflect.construct(target, args.length === 0 ? [moved.now()] : args, self),
    get: (target, key) => moved[key] ?? target[key],
  });
}
