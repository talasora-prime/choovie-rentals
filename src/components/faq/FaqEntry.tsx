import Link from "next/link";
import { LinkedText } from "@/components/legal/LinkedText";
import type { FaqItem } from "@/lib/faq";
import "@/components/legal/doc.css";

/** One question. A native details element: it opens with a tap, with the keyboard and without JavaScript. */
export function FaqEntry({ item, open, anchor = true }: { item: FaqItem; open?: boolean; anchor?: boolean }) {
  const [first, ...rest] = item.answer;
  return (
    <details id={anchor ? item.id : undefined} className="faq-item" open={open}>
      <summary>{item.question}</summary>
      <div className="faq-answer">
        <p><LinkedText>{first!}</LinkedText></p>
        {item.steps ? (
          <dl className="faq-steps">
            {item.steps.map((step) => (
              <div key={step.label}><dt>{step.label}</dt><dd>{step.text}</dd></div>
            ))}
          </dl>
        ) : null}
        {rest.map((text) => <p key={text}><LinkedText>{text}</LinkedText></p>)}
        {anchor || item.links ? (
          <p className="faq-links">
            {item.links?.map((link) => <Link prefetch={false} key={link.href} href={link.href}>{link.label}</Link>)}
            {anchor ? <a className="faq-anchor" href={`#${item.id}`}>Link to this answer</a> : null}
          </p>
        ) : null}
      </div>
    </details>
  );
}
