"use client";

import Link from "next/link";
import { useState } from "react";
import { homeFaq } from "@/lib/faq";
import { AccordionItem } from "./AccordionItem";

export function HomeFaq() {
  const [open, setOpen] = useState<Set<string>>(() => new Set([homeFaq[0].id]));

  function toggle(id: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="shell py-12 sm:py-[72px]" aria-labelledby="home-faq-heading">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid max-w-3xl gap-3.5">
          <p className="text-[11px] font-semibold text-gold">HERE TO HELP</p>
          <h2 id="home-faq-heading" className="font-sans text-[28px] font-bold leading-tight text-white sm:text-[34px]">
            Frequently asked questions
          </h2>
          <p className="font-heading text-sm leading-[1.8] text-[#aaa7be]">
            Have a question? We are here to help. In case you didn’t manage to find what you are looking for, send us a question.
          </p>
          <Link href="/faq" className="btn-outline h-12 w-fit px-[22px] lg:hidden">
            See All FAQ
            <Arrow />
          </Link>
        </div>
        <Link href="/faq" className="btn-outline hidden h-12 shrink-0 px-[22px] lg:inline-flex">
          See All FAQ
          <Arrow />
        </Link>
      </div>
      <div className="mt-7 overflow-hidden rounded-[10px] border border-[#27233f] sm:mt-9">
        {homeFaq.map((item, index) => {
          const isOpen = open.has(item.id);
          return (
            <AccordionItem
              key={item.id}
              id={item.id}
              question={item.question}
              answer={item.answer}
              open={isOpen}
              onToggle={() => toggle(item.id)}
              questionClassName={
                isOpen
                  ? "font-heading text-[15px] font-semibold leading-6 text-gold"
                  : "font-heading text-sm font-normal leading-[1.6] text-[#f5f3fa]"
              }
              answerClassName="font-heading text-sm leading-[1.9]"
              panelClassName={`px-5 py-5 sm:px-7 sm:py-7 ${index > 0 ? "border-t border-[#27233f]" : ""} ${isOpen ? "bg-[#0c0a24]" : "bg-night"}`}
              beside
              extra={item.showAccount ? <AccountExample /> : null}
            />
          );
        })}
      </div>
    </section>
  );
}

function AccountExample() {
  return (
    <figure className="overflow-hidden rounded-md border border-[#27233f] sm:w-[414px] sm:shrink-0" aria-label="My Account subscription controls">
      <div className="relative h-[94px] overflow-hidden sm:h-[125px]">
        <img
          src="/faq/account-controls.png"
          alt=""
          className="pointer-events-none absolute max-w-none"
          style={{ width: "245.65%", height: "371.84%", left: "-20.43%", top: "-269.28%" }}
        />
      </div>
      <div className="relative h-10 overflow-hidden sm:h-[54px]">
        <img
          src="/faq/account-dates.png"
          alt=""
          className="pointer-events-none absolute max-w-none"
          style={{ width: "245.65%", height: "1060.37%", left: "-20.43%", top: "-106.67%" }}
        />
      </div>
    </figure>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4">
      <path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
