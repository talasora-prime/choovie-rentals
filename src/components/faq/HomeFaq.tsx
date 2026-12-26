import { ButtonLink } from "@/components/ui/Button";
import { homeFaq } from "@/lib/faq";
import { FaqEntry } from "./FaqEntry";

/** The four questions a new visitor asks first, for the home page. */
export function HomeFaq() {
  return (
    <section className="ui-wrap py-16" aria-labelledby="home-faq-title">
      <h2 id="home-faq-title" className="ui-h2 mb-4">Frequently asked questions</h2>
      <div className="max-w-[74ch]">
        {homeFaq.map((item) => <FaqEntry key={item.id} item={item} anchor={false} />)}
      </div>
      <div className="mt-8"><ButtonLink href="/faq">See all FAQ</ButtonLink></div>
    </section>
  );
}
