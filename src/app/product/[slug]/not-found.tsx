import { headers } from "next/headers";
import { ProblemPage } from "@/components/errors/ProblemPage";

export default async function TitleNotFound() {
  // The name in the address, from src/proxy.ts.
  const words = decodeURIComponent((await headers()).get("x-old-title") ?? "");
  return (
    <ProblemPage title="We don't have that disc" words={words}>
      <p>The link may be old, or we no longer carry this title. Search for it by name: it may be here under another address.</p>
    </ProblemPage>
  );
}
