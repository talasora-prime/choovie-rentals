import { ButtonLink } from "@/components/ui/Button";
import { homeFaq } from "@/lib/faq";
import { FaqEntry } from "./FaqEntry";

/** The first questions, closed, for the home page. */
export function HomeFaq() {
  return (
    <section className="ui-wrap home-questions" aria-labelledby="home-faq-title">
      <h2 id="home-faq-title" className="ui-h2">Frequently asked questions</h2>
      <div>
        {homeFaq.map((item) => <FaqEntry key={item.id} item={item} anchor={false} />)}
        <ButtonLink href="/faq">See all FAQ</ButtonLink>
      </div>
    </section>
  );
}
