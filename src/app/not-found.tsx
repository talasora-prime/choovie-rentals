import type { Metadata } from "next";
import { ProblemPage } from "@/components/errors/ProblemPage";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <ProblemPage title="This page isn't here">
      <p>The address may have changed, or there is a typing mistake in it. Search for a title, or pick a place to go.</p>
    </ProblemPage>
  );
}
