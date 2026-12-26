import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Notice";

export default function StaffNotFound() {
  return <EmptyState title="Nothing here" action={<ButtonLink href="/staff">Back to today</ButtonLink>}>This number or address does not exist. It may have a typing mistake.</EmptyState>;
}
