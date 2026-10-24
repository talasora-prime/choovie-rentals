import Link from "next/link";
import styles from "./commerce.module.css";

export function Crumb({ current }: { current: "Rental Cart" | "Checkout" }) {
  return (
    <nav className={styles.crumb} aria-label="Breadcrumb">
      <Link href="/" className="choovie-link">
        Home
      </Link>
      <span aria-hidden="true">/</span>
      {current === "Checkout" ? (
        <Link href="/cart" className="choovie-link">
          Rental Cart
        </Link>
      ) : (
        <span aria-current="page">Rental Cart</span>
      )}
      {current === "Checkout" ? (
        <>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Checkout</span>
        </>
      ) : null}
    </nav>
  );
}
