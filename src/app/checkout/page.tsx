import type { Metadata } from "next";
import { Crumb } from "@/components/commerce/Crumb";
import { EmptyCart } from "@/components/commerce/EmptyCart";
import styles from "@/components/commerce/commerce.module.css";

export const metadata: Metadata = { title: "Checkout" };

// Address and payment stay off this page until a real cart can place an order.
export default function Page() {
  return (
    <section className={`shell ${styles.page}`}>
      <Crumb current="Checkout" />
      <header className={styles.intro}>
        <h1>Checkout</h1>
        <p>Complete your disc subscription order and start receiving UHD Blu-rays direct to your mailbox.</p>
      </header>
      <EmptyCart checkout />
    </section>
  );
}
