import { appUrl } from "@/lib/email";
import { EMAIL_KINDS, type EmailKind } from "@/lib/rentals/types";
import { TEMPLATES, type Block } from "./templates";

export type RenderedEmail = { subject: string; text: string; html: string };

const isKind = (kind: string): kind is EmailKind => (EMAIL_KINDS as readonly string[]).includes(kind);

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const HIDDEN_LINK = "(the link is only in the email to the member)";

/**
 * Subject, plain text and HTML of one email. `secretUrl` is the link to reset the password or to confirm the address. Only the sender passes it, at the moment
 * the email leaves, so a preview in the staff area cannot show it.
 */
export function renderEmail(kind: string, data: Record<string, unknown>, secretUrl?: string): RenderedEmail {
  if (!isKind(kind)) throw new Error(`There is no template for "${kind}".`);
  const { subject, blocks } = TEMPLATES[kind](data);
  const origin = appUrl();
  const target = (block: { path?: string; url?: string }) => block.url ?? (block.path ? (origin ? `${origin}${block.path}` : null) : (secretUrl ?? null));
  const oneLine = subject.replace(/\s+/g, " ").trim();
  return {
    subject: oneLine,
    text: [...blocks.map((block) => plain(block, target)).filter(Boolean), "Choovie Rentals, Milwaukee, WI"].join("\n\n") + "\n",
    html: page(oneLine, blocks.map((block) => html(block, target)).join("\n")),
  };
}

type Target = (block: { path?: string; url?: string }) => string | null;
const isSecret = (block: { path?: string; url?: string }) => !block.path && !block.url;

function plain(block: Block, target: Target): string {
  if (typeof block === "string") return block;
  if ("list" in block) return block.list.map((item) => `- ${item}`).join("\n");
  if ("facts" in block) return block.facts.map(([label, value]) => `${label}: ${value}`).join("\n");
  const href = target(block) ?? (isSecret(block) ? HIDDEN_LINK : null);
  return href ? `${block.button}: ${href}` : "";
}

const row = (content: string) => `<tr><td style="padding:0 0 16px;font:16px/1.55 Arial,Helvetica,sans-serif;color:#1b1830">${content}</td></tr>`;

function html(block: Block, target: Target): string {
  if (typeof block === "string") return row(escape(block).replace(/\n/g, "<br>"));
  if ("list" in block) {
    return row(`<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${block.list
      .map((item) => `<tr><td style="padding:7px 0;border-bottom:1px solid #e4e1ee;font:16px/1.4 Arial,Helvetica,sans-serif;color:#1b1830">${escape(item)}</td></tr>`)
      .join("")}</table>`);
  }
  if ("facts" in block) {
    return row(`<table role="presentation" cellpadding="0" cellspacing="0">${block.facts
      .map(([label, value]) => `<tr><td style="padding:3px 18px 3px 0;font:15px/1.4 Arial,Helvetica,sans-serif;color:#5c5775">${escape(label)}</td><td style="padding:3px 0;font:bold 16px/1.4 Arial,Helvetica,sans-serif;color:#1b1830">${escape(value)}</td></tr>`)
      .join("")}</table>`);
  }
  const href = target(block);
  if (!href) return isSecret(block) ? row(`<em>${escape(`${block.button} ${HIDDEN_LINK}`)}</em>`) : "";
  return row(`<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:6px;background:#c9953a"><a href="${escape(href)}" style="display:inline-block;padding:12px 20px;font:bold 16px/1.2 Arial,Helvetica,sans-serif;color:#140d00;text-decoration:none">${escape(block.button)}</a></td></tr></table>`);
}

function page(title: string, rows: string): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:#f3f1f8">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f1f8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#ffffff;border-radius:8px">
<tr><td style="padding:20px 28px;background:#020017;border-radius:8px 8px 0 0;font:bold 20px/1.2 Arial,Helvetica,sans-serif;color:#ffffff">Choovie Rentals</td></tr>
<tr><td style="padding:28px 28px 12px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%">
${rows}
</table></td></tr>
<tr><td style="padding:14px 28px 22px;border-top:1px solid #e4e1ee;font:13px/1.5 Arial,Helvetica,sans-serif;color:#5c5775">Choovie Rentals, Milwaukee, WI</td></tr>
</table></td></tr></table>
</body>
</html>`;
}
