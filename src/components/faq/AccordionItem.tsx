import type { ReactNode } from "react";

export function answerParagraphs(answer: string): string[] {
  return answer.split("\n\n");
}

function ToggleIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 shrink-0 text-gold">
      {open ? (
        <path d="M5 12h14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      ) : (
        <path d="M5 12h14M12 5v14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function AccordionItem({
  id,
  question,
  answer,
  open,
  onToggle,
  questionClassName,
  answerClassName = "text-base leading-7 text-muted",
  panelClassName,
  beside = false,
  extra,
}: {
  id: string;
  question: string;
  answer: string;
  open: boolean;
  onToggle: () => void;
  questionClassName: string;
  answerClassName?: string;
  panelClassName?: string;
  beside?: boolean;
  extra?: ReactNode;
}) {
  const panelId = `${id}-answer`;
  const paragraphs = answerParagraphs(answer);
  return (
    <div className={panelClassName}>
      <h3 className="m-0 text-base">
        <button
          type="button"
          className="flex w-full items-start gap-4 text-left"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className={`min-w-0 flex-1 ${questionClassName}`}>{question}</span>
          <ToggleIcon open={open} />
        </button>
      </h3>
      <div id={panelId} hidden={!open} className={beside ? "mt-4 flex flex-col gap-4 lg:flex-row lg:gap-12" : "mt-4 grid gap-4"}>
        <div className="grid min-w-0 flex-1 gap-4">
          {paragraphs.map((paragraph, index) => (
            <p
              key={`${id}-${index}`}
              className={`whitespace-pre-line ${answerClassName} ${beside ? (index === 0 ? "text-[#f5f3fa]" : "text-[#aaa7be]") : ""}`}
            >
              {paragraph}
            </p>
          ))}
        </div>
        {extra}
      </div>
    </div>
  );
}
