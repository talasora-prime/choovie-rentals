/** Original vector wordmark. Matches the trimmed Figma mark; callers size it with className. */
export function Logo({ className = "" }: { className?: string }) {
  return <img src="/choovie-logo.svg" alt="Choovie" width={708} height={136} className={className} />;
}
