import type { Metadata } from "next";
import { ComingSoonBrowse } from "@/components/catalog/CatalogBrowse";

export const metadata: Metadata = { title: "Coming Soon" };

export default function Page() {
  return <ComingSoonBrowse />;
}
