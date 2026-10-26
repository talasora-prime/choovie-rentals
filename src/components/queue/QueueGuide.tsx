const steps = [
  { n: "01", title: "Find a title", body: "Browse movies and shows you'd like to watch." },
  { n: "02", title: "Choose your order", body: "Move favorites to the top of your queue." },
  { n: "03", title: "Keep it yours", body: "Add, remove or reorder titles whenever you visit." },
];

export function QueueGuide() {
  return (
    <div className="hidden gap-4 border-line lg:grid lg:border-l lg:pl-6">
      <h2 className="text-lg">How your queue works</h2>
      <ol className="grid gap-3 text-sm">
        {steps.map((step) => (
          <li key={step.n} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
            <span className="font-semibold text-gold">{step.n}</span>
            <div>
              <p className="font-semibold">{step.title}</p>
              <p className="text-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
