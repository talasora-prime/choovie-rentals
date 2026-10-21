// jsdom has no IntersectionObserver; the legal TOC scroll-spy needs one we can drive from tests.
export class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];

  root = null;
  rootMargin = "";
  thresholds: number[] = [];
  observed = new Set<Element>();

  constructor(private readonly callback: IntersectionObserverCallback) {
    MockIntersectionObserver.instances.push(this);
  }

  observe(el: Element) {
    this.observed.add(el);
  }

  unobserve(el: Element) {
    this.observed.delete(el);
  }

  disconnect() {
    this.observed.clear();
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  /** Simulate the browser reporting these entries to the observer callback. */
  trigger(
    entries: Array<{
      target: Element;
      isIntersecting?: boolean;
      boundingClientRect?: { top: number };
      [key: string]: unknown;
    }>,
  ) {
    this.callback(entries as unknown as IntersectionObserverEntry[], this as unknown as IntersectionObserver);
  }
}
