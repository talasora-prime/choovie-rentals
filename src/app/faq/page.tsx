import type { Metadata } from "next";
import { FaqBrowser } from "./faq-browser";
import styles from "./faq.module.css";

export const metadata: Metadata = { title: "FAQ" };

export default function Page() {
  return (
    <div className={`shell ${styles.page}`}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <div className={styles.heading}>
            <div className={styles.accent} aria-hidden="true" />
            <h1 className={styles.title}>Frequently asked questions</h1>
          </div>
          <a className={`btn ${styles.support}`} href="#ask-choovie">
            Contact support
          </a>
        </div>
      </header>
      <div id="ask-choovie">
        <FaqBrowser />
      </div>
    </div>
  );
}
