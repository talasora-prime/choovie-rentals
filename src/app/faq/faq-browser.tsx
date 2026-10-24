"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { questions, topics, type FaqItem } from "./content";
import styles from "./faq.module.css";

const SUPPORT_EMAIL = "customersupport@choovierentals.com";

function matches(item: FaqItem, topic: string, query: string) {
  if (topic !== "all" && item.topic !== topic) return false;
  if (!query) return true;
  const haystack = `${item.question} ${item.paragraphs.join(" ")}`.toLowerCase();
  return haystack.includes(query);
}

function mailify(text: string) {
  if (!text.includes(SUPPORT_EMAIL)) return text;
  const [before, after] = text.split(SUPPORT_EMAIL);
  return (
    <>
      {before}
      <a className={styles.mail} href={`mailto:${SUPPORT_EMAIL}`}>
        {SUPPORT_EMAIL}
      </a>
      {after}
    </>
  );
}

export function FaqBrowser() {
  const [topic, setTopic] = useState("all");
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () => questions.filter((item) => matches(item, topic, needle)),
    [topic, needle],
  );
  const groups = topics.filter((entry) => entry.id !== "all" && visible.some((item) => item.topic === entry.id));

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const from = String(data.get("email") ?? "").trim();
    const question = String(data.get("question") ?? "").trim();
    const body = [`Name: ${name}`, `Email: ${from}`, "", question].join("\n");
    const subject = encodeURIComponent("Choovie question");
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${encodeURIComponent(body)}`;
  }

  return (
    <>
      <div className={styles.search}>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search questions"
          aria-label="Search questions"
        />
      </div>

      <div className={styles.topics} role="group" aria-label="FAQ topics">
        {topics.map((entry) => {
          const selected = entry.id === topic;
          return (
            <button
              key={entry.id}
              type="button"
              className={selected ? styles.topicOn : styles.topic}
              aria-pressed={selected}
              onClick={() => setTopic(entry.id)}
            >
              {entry.label}
            </button>
          );
        })}
      </div>

      {groups.length === 0 ? (
        <p className={styles.empty} role="status">
          No questions match that search.
        </p>
      ) : (
        <div className={styles.groups}>
          {groups.map((group) => (
            <section key={group.id} className={styles.group} aria-labelledby={`faq-${group.id}`}>
              <h2 id={`faq-${group.id}`} className={styles.chip}>
                {group.label}
              </h2>
              <div className={styles.list}>
                {visible
                  .filter((item) => item.topic === group.id)
                  .map((item) => (
                    <details key={item.id} className={styles.item} name="choovie-faq">
                      <summary className={styles.summary}>
                        <span className={styles.question}>{item.question}</span>
                        <span className={styles.icon} aria-hidden="true" />
                      </summary>
                      <div className={styles.answer}>
                        {item.paragraphs.map((paragraph) => (
                          <p key={paragraph}>{mailify(paragraph)}</p>
                        ))}
                        {item.images ? (
                          <div className={styles.figures}>
                            {item.images.map((image) => (
                              <figure key={image.src} className={styles.figure}>
                                <img src={image.src} alt={image.alt} />
                              </figure>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </details>
                  ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <form className={styles.ask} onSubmit={ask}>
        <div>
          <h2 className={styles.askTitle}>Ask Choovie</h2>
          <p className={styles.empty}>Can’t find the answer? Send us your question.</p>
        </div>
        <div className={styles.fields}>
          <label className={styles.field}>
            <span>Name</span>
            <input name="name" autoComplete="name" placeholder="Your name" required />
          </label>
          <label className={styles.field}>
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" placeholder="Your email address" required />
          </label>
          <label className={`${styles.field} ${styles.questionField}`}>
            <span>Question</span>
            <textarea name="question" placeholder="How can we help?" required />
          </label>
        </div>
        <button type="submit" className={`btn ${styles.send}`}>
          Send
        </button>
      </form>
    </>
  );
}
