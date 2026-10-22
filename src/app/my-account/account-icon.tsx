export function AccountIcon({ name, className = "size-4" }: { name: string; className?: string }) {
  return <img src={`/account/${name}.svg`} alt="" className={className} />;
}
