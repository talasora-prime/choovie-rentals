// Loaded before the server in the journey tests (node --import): the test tells it the time over the process channel and the clock runs on
// from there. The app is the real production build and knows nothing about it. Postgres keeps the real time.
const RealDate = Date;
let ahead = 0;
const now = () => RealDate.now() + ahead;

globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [now()], newTarget),
  apply: () => new RealDate(now()).toString(),
  get: (target, key) => (key === "now" ? now : Reflect.get(target, key)),
});

process.on("message", ({ setClock }) => {
  ahead = setClock - RealDate.now();
  process.send({ clockSet: setClock });
});
