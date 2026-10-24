"use client";

import { useState } from "react";
import { faqTopics, filterFaq, firstOpenFaqId } from "@/lib/faq";
import { AccordionItem } from "./AccordionItem";
import { ContactForm } from "./ContactForm";

export function FaqPage() {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("all");
  const [open, setOpen] = useState<Set<string>>(() => new Set([firstOpenFaqId]));
  const groups = filterFaq(query, topic);

  function toggle(id: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function showAll() {
    setQuery("");
    setTopic("all");
  }

  return (
    <div className="shell py-12 sm:pb-20 sm:pt-16">
      <div className="flex flex-col gap-10">
        <div className="flex flex-col gap-8 sm:gap-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid gap-4">
              <span className="h-[3px] w-[42px] bg-gold" aria-hidden="true" />
              <h1 className="text-[32px] font-bold leading-tight sm:text-[42px] sm:leading-[56px]">Frequently asked questions</h1>
            </div>
            <a href="#ask-choovie" className="btn h-12 w-fit justify-center px-4 sm:w-[184px]">
              Contact support
            </a>
          </div>
          <label className="flex h-12 w-full max-w-[480px] items-center gap-3 rounded-lg border border-line px-4">
            <span className="sr-only">Search questions</span>
            <SearchIcon />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search questions"
              className="w-full bg-transparent text-sm font-medium text-white outline-none placeholder:text-muted"
            />
          </label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="FAQ topics">
            {faqTopics.map((item) => {
              const selected = topic === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setTopic(item.id)}
                  className={`h-10 rounded-full border px-4 text-sm font-medium ${
                    selected ? "border-gold bg-gold text-black" : "border-line bg-navy text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {groups.length === 0 ? (
          <div className="grid gap-4 rounded-2xl border border-line px-6 py-6">
            <p className="text-base text-muted">No questions match your search.</p>
            <button type="button" className="btn w-fit" onClick={showAll}>
              Show all questions
            </button>
          </div>
        ) : (
          <div className="grid gap-10">
            {groups.map((group) => (
              <section key={group.id} className="grid gap-4" aria-labelledby={`faq-group-${group.id}`}>
                <h2 id={`faq-group-${group.id}`} className="w-fit rounded-full bg-navy px-4 py-2 font-sans text-base font-medium text-gold">
                  {group.label}
                </h2>
                <div className="grid gap-2">
                  {group.items.map((item) => (
                    <AccordionItem
                      key={item.id}
                      id={item.id}
                      question={item.question}
                      answer={item.answer}
                      open={open.has(item.id)}
                      onToggle={() => toggle(item.id)}
                      questionClassName="font-heading text-base font-semibold leading-6 text-white"
                      panelClassName="rounded-2xl border border-line px-6 py-4"
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
        <ContactForm />
      </div>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px] shrink-0 text-muted">
      <circle cx="11" cy="11" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M16 16.5 20 20.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
