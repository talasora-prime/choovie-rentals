import Link from "next/link";
import type { AnswerLink } from "@/lib/staff/form";

/** The link behind an answer. A login opens in a new tab, so what was typed or scanned here stays. */
export const AnswerLinkText = ({ link }: { link: AnswerLink }) => (
  <Link className="st-link" href={link.href} {...(link.newTab ? { target: "_blank", prefetch: false } : {})}>{link.label}{link.newTab ? <span className="sr-only"> (opens a new tab)</span> : null}</Link>
);
