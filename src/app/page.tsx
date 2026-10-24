import type { Metadata } from "next";
import { HomePage } from "@/components/home/HomePage";

export const metadata: Metadata = {
  title: "4K Blu-ray & DVD Rentals by Mail",
  description:
    "Start a Choovie subscription to rent thousands of Blu-ray, 4K Ultra HD, and DVD movies. No late fees. Shipped fast to your door.",
};

export default function Home() {
  return <HomePage />;
}
