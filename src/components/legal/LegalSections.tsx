import { DocPage } from "./DocPage";
import { LinkedText } from "./LinkedText";

export type LegalText = {
  updated: string;
  intro: string[];
  sections: {
    id: string;
    title: string;
    /** One entry per line. "Label: text" gets a bold label, "(a) ..." is set as a list. */
    body: string[];
    /** Phrases in this section that link somewhere. */
    links?: Record<string, string>;
  }[];
  closing: string[];
};

const LABEL = /^([A-Z][\w’' -]{2,40}): (.+)$/;

function Line({ text, links }: { text: string; links?: Record<string, string> }) {
  const [, label, rest] = LABEL.exec(text) ?? [];
  if (!label) return <p><LinkedText links={links}>{text}</LinkedText></p>;
  return <p><strong>{label}:</strong> <LinkedText links={links}>{rest!}</LinkedText></p>;
}

/** Terms and privacy: the text exactly as given, only laid out to read well. */
export function LegalPage({ title, text }: { title: string; text: LegalText }) {
  return (
    <DocPage
      title={title}
      numbered
      toc={text.sections.map(({ id, title: label }) => ({ id, label }))}
      intro={
        <>
          <p className="text-muted">{text.updated}</p>
          {text.intro.map((line) => <p key={line}><LinkedText>{line}</LinkedText></p>)}
        </>
      }
    >
      {text.sections.map((section, index) => {
        const letters = section.body.filter((line) => line.startsWith("("));
        const firstLetter = section.body.findIndex((line) => line.startsWith("("));
        return (
          <section key={section.id} id={section.id} className="doc-section" aria-labelledby={`${section.id}-title`}>
            <h2 id={`${section.id}-title`} className="ui-h3">{index + 1}. {section.title}</h2>
            {section.body.map((line, at) => {
              if (at === firstLetter) return <ul key={line} className="doc-letters">{letters.map((item) => <li key={item}>{item}</li>)}</ul>;
              return line.startsWith("(") ? null : <Line key={line} text={line} links={section.links} />;
            })}
          </section>
        );
      })}
      <div className="doc-end">
        {text.closing.map((line) => <p key={line} className="whitespace-pre-line"><LinkedText>{line}</LinkedText></p>)}
      </div>
    </DocPage>
  );
}
