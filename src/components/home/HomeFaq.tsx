"use client";

import { useId, useState } from "react";
import { FAQ_ACCOUNT_CONTROLS, FAQ_ACCOUNT_DATES } from "@/components/marketing/figma-assets";
import styles from "./home.module.css";

const QUESTIONS = [
  {
    id: "manage",
    question: "How can I cancel, upgrade, downgrade or pause/suspend my subscription?",
    paragraphs: [
      "You have complete authority over your account. To manage it, you can visit the “My Account” section located in the top right corner of our website. There you will be in charge of every area of your subscription.",
      "If you decide to upgrade or downgrade your subscription, you will be charged the full amount of the new subscription plan. We recommend fully utilizing your current plan before making changes to maximize your value.",
    ],
    account: true,
  },
  {
    id: "penny",
    question: "Why am I being charged $0.01 at checkout?",
    paragraphs: [
      "The $0.01 fee is a placeholder for processing. No payment will be taken. Disc rentals are $0.00 per line, and your card is not charged that placeholder.",
    ],
  },
  {
    id: "packaging",
    question: "How will my discs be packaged?",
    paragraphs: [
      "Your entire order ships in a 6x6x2 cardboard box. That same box is your return box. Place the return label over the delivery label and reseal it with the included tape strip.",
    ],
  },
] as const;

function Chevron() {
  return (
    <svg className={styles.chevron} width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function HomeFaq() {
  const baseId = useId();
  const [open, setOpen] = useState<string>("manage");

  return (
    <div className={styles.faq}>
      {QUESTIONS.map((item) => {
        const expanded = open === item.id;
        const panelId = `${baseId}-${item.id}`;
        const hasAnswer = item.paragraphs.length > 0;
        return (
          <div key={item.id} className={expanded ? `${styles.item} ${styles.itemOpen}` : styles.item}>
            <button
              type="button"
              className={styles.question}
              aria-expanded={expanded}
              aria-controls={hasAnswer ? panelId : undefined}
              onClick={() => setOpen(expanded ? "" : item.id)}
            >
              <span>{item.question}</span>
              <Chevron />
            </button>
            {expanded && hasAnswer ? (
              <div id={panelId} className={styles.answer}>
                <div>
                  {item.paragraphs.map((paragraph, index) => (
                    <p key={paragraph} className={index === 0 ? styles.answerLead : styles.answerNote}>
                      {paragraph}
                    </p>
                  ))}
                </div>
                {"account" in item && item.account ? (
                  <figure className={styles.accountShot}>
                    <img
                      className={`${styles.inset} ${styles.controls}`}
                      src={FAQ_ACCOUNT_CONTROLS}
                      alt="Account subscription controls for changing, pausing, or canceling a plan"
                    />
                    <img
                      className={`${styles.inset} ${styles.dates}`}
                      src={FAQ_ACCOUNT_DATES}
                      alt="Account subscription dates"
                    />
                  </figure>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
