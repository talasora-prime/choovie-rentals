import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/support";

/** Text where the support address, and each phrase in `links`, becomes a link. The words stay exactly as they are. */
export function LinkedText({ children, links = {} }: { children: string; links?: Record<string, string> }) {
  const targets: Record<string, string> = { [SUPPORT_EMAIL]: `mailto:${SUPPORT_EMAIL}`, ...links };
  const phrases = Object.keys(targets).map((phrase) => phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return children.split(new RegExp(`(${phrases.join("|")})`)).map((part, index) => {
    const href = targets[part];
    if (!href) return part;
    return href.startsWith("/") ? <Link prefetch={false} key={index} href={href}>{part}</Link> : <a key={index} href={href}>{part}</a>;
  });
}
