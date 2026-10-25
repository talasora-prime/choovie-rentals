import type { Metadata } from "next";
import { HomePage } from "@/components/home/HomePage";
import { findTitles, CatalogError } from "@/lib/search";

export const metadata: Metadata = {
  title: "4K Blu-ray & DVD Rentals by Mail",
  description: "Start a Choovie subscription to rent thousands of Blu-ray, 4K Ultra HD, and DVD movies. No late fees. Shipped fast to your door.",
};

export default async function Home() {
  try {
    const { items } = await findTitles("", undefined, 48, undefined, "movies");
    return <HomePage movies={items.filter((title) => title.comingSoon !== true)} />;
  } catch (error) {
    if (!(error instanceof CatalogError)) throw error;
    return <HomePage movies={[]} catalogUnavailable />;
  }
}
