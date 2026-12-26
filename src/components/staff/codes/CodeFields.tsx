import { TextField } from "@/components/ui/Field";
import { shopDay } from "@/lib/clock";
import type { CodeRow } from "@/lib/staff/people";

/** endsAt is the moment the last day is over. */
export const lastDay = (code: Pick<CodeRow, "endsAt">) => (code.endsAt ? shopDay(new Date(code.endsAt.getTime() - 1)) : null);

/** The fields that may still change after a code was made. */
export function LimitFields({ code }: { code?: CodeRow }) {
  return (
    <>
      <TextField label="First day" hint="Empty: it works at once." name="startsOn" type="date" defaultValue={code?.startsAt ? shopDay(code.startsAt) : ""} />
      <TextField label="Last day" hint="It works until the end of this day in Milwaukee. Empty: no end." name="endsOn" type="date" defaultValue={code ? (lastDay(code) ?? "") : ""} />
      <TextField label="Most uses" hint="Over all members. Each member can use a code once. Empty: no limit." name="maxUses" inputMode="numeric" maxLength={7} defaultValue={code?.maxUses ?? ""} />
      <TextField label="Note for staff" hint="Members never see it." name="description" maxLength={200} defaultValue={code?.description ?? ""} />
    </>
  );
}

const STATE = { off: "Off", "not started": "Not started", ended: "Ended", "used up": "Used up" } as const;
export const stateLabel = (state: keyof typeof STATE | null) => (state ? STATE[state] : "Works now");
