import type { Metadata } from "next";
import { SubscribePlans } from "../subscribe/page";

export const metadata: Metadata = {
  title: "20% Off Your First Month",
  description: "Start a Choovie plan at the first-month price: $39.99, $50.39, or $96.79.",
};

export default function TwentyOff() {
  return <SubscribePlans price="first-month" />;
}
