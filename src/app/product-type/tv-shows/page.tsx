import type { Metadata } from "next";
import { ShowsBrowse } from "@/components/catalog/CatalogBrowse";

export const metadata: Metadata = { title: "Shows" };

export default function Page() {
  return <ShowsBrowse />;
}
