import type { Metadata } from "next";
import { Crumb } from "@/components/commerce/Crumb";
import { EmptyCart } from "@/components/commerce/EmptyCart";
import styles from "@/components/commerce/commerce.module.css";

export const metadata: Metadata = { title: "Cart" };

// No cart store exists yet. The only truthful cart is empty: zero items, no checkout action.
export default function Page() {
  return (
    <section className={`shell ${styles.page}`}>
      <Crumb current="Rental Cart" />
      <header className={styles.intro}>
        <h1>Rental Cart</h1>
        <p>Review your selected membership plan and reserved disc shipments before confirming.</p>
      </header>
      <EmptyCart summary />
    </section>
  );
}
