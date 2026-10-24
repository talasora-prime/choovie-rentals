import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import styles from "./commerce.module.css";

const moviesHref = "/product-type/movies";
const showsHref = "/product-type/tv-shows";

export function EmptyCart({
  summary = false,
  checkout = false,
}: {
  summary?: boolean;
  checkout?: boolean;
}) {
  return (
    <div className={checkout ? styles.layout : undefined}>
      <section className={styles.panel} aria-labelledby="empty-cart-heading">
        <span className={styles.icon} aria-hidden="true">
          <ShoppingBag size={24} />
        </span>
        <h2 id="empty-cart-heading">Your Rental Cart is Empty</h2>
        <p>
          {checkout
            ? "Checkout needs a disc in your cart. Browse the catalog, then return here when a rental is ready."
            : "Explore Movies and Shows to find your next watch."}
        </p>
        <div className={styles.actions}>
          <Link href={moviesHref} className="btn min-h-11">
            Explore Movies
          </Link>
          <Link href={showsHref} className={`${styles.textLink} choovie-link`}>
            Explore Shows
          </Link>
          {checkout ? (
            <Link href="/cart" className={`${styles.textLink} choovie-link`}>
              Back to cart
            </Link>
          ) : null}
        </div>
      </section>
      {summary ? <ZeroSummary /> : null}
    </div>
  );
}

function ZeroSummary() {
  return (
    <aside className={styles.summary} aria-label="Cart totals">
      <h2>Cart totals</h2>
      <p className={styles.note}>No discs are in the cart, so nothing is reserved or billed.</p>
      <p className={styles.total}>
        <span>Total</span>
        <strong>$0.00</strong>
      </p>
    </aside>
  );
}
