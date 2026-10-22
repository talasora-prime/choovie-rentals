/** Wordmark shipped in /public/choovie-logo.svg. */
export function Logo({ className = "" }: { className?: string }) {
  return <img src="/choovie-logo.svg" alt="Choovie" width={708} height={136} className={className} />;
}
