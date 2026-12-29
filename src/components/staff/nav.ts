// The pages of the staff area, in groups. The side menu, the phone bar and the menu sheet all read this list.
import { DiscIcon, FeeIcon, HistoryIcon, JobsIcon, MailIcon, MembersIcon, PackageIcon, ScanIcon, StaffTeamIcon, TicketIcon, TodayIcon, type StaffIcon } from "./icons";
import type { OpenWork } from "@/lib/staff/work";

/** `admin`: only an admin sees it. `also`: pages that belong to this one but have another address. `work`: the open work that is counted beside it. */
export type StaffPage = { href: string; label: string; icon: StaffIcon; also?: string; admin?: boolean; work?: keyof OpenWork };

export const DAILY: StaffPage[] = [
  { href: "/staff", label: "Today", icon: TodayIcon },
  { href: "/staff/orders", label: "Orders", icon: PackageIcon, also: "/staff/boxes", work: "orders" },
  { href: "/staff/check-in", label: "Check in", icon: ScanIcon, work: "checkIn" },
  { href: "/staff/fees", label: "Fees", icon: FeeIcon, work: "fees" },
];

export const GROUPS: { name: string; pages: StaffPage[] }[] = [
  { name: "Daily work", pages: DAILY },
  { name: "Shop", pages: [{ href: "/staff/titles", label: "Titles and stock", icon: DiscIcon }, { href: "/staff/codes", label: "Discount codes", icon: TicketIcon }] },
  { name: "People", pages: [{ href: "/staff/members", label: "Members", icon: MembersIcon }, { href: "/staff/emails", label: "Emails", icon: MailIcon }, { href: "/staff/team", label: "Staff", icon: StaffTeamIcon, admin: true }] },
  { name: "System", pages: [{ href: "/staff/jobs", label: "Jobs", icon: JobsIcon }, { href: "/staff/log", label: "Activity", icon: HistoryIcon }] },
];

/** Today is only itself. Every other page also covers the pages below it. */
export function isOpen({ href, also }: StaffPage, path: string): boolean {
  const here = path.replace(/\/$/, "");
  const under = (start: string) => here === start || here.startsWith(`${start}/`);
  return href === "/staff" ? here === href : under(href) || (also !== undefined && under(also));
}

/** The side menu: as the person left it, or by the width of the window. */
export const SIDE_COOKIE = "staff_side";
export type Side = "auto" | "open" | "folded";
export const sideOf = (value: string | undefined): Side => (value === "open" || value === "folded" ? value : "auto");
