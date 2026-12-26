import { ProblemPage } from "@/components/errors/ProblemPage";

export default function TitleNotFound() {
  return (
    <ProblemPage title="We don't have that disc">
      <p>The link may be old, or we no longer carry this title. Search for it by name: it may be here under another address.</p>
    </ProblemPage>
  );
}
