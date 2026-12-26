"use server";

import { sendAgain } from "@/lib/mail/send";
import { runDaily } from "@/lib/rentals/jobs";
import { refreshPage } from "@/lib/staff/access";
import { isId } from "@/lib/staff/box-tx";
import { updateCode } from "@/lib/staff/codes";
import { endOfShopDay, startOfShopDay, text, wholeOrNull, type FormAnswer, type UndoAnswer } from "@/lib/staff/form";
import { staffAction } from "@/lib/staff/guard";
import { createCode, switchCode } from "@/lib/staff/people";

function shown(result: { ok: boolean; message: string }): NonNullable<FormAnswer> {
  refreshPage();
  return { ok: result.ok, message: result.message };
}

/** First and last day of a code, both included. Null when one of them is not a day. */
function codeDays(form: FormData): { startsAt: Date | null; endsAt: Date | null } | null {
  const [first, last] = [text(form, "startsOn"), text(form, "endsOn")];
  const [startsAt, endsAt] = [first ? startOfShopDay(first) : null, last ? endOfShopDay(last) : null];
  return (first && !startsAt) || (last && !endsAt) ? null : { startsAt, endsAt };
}
const NOT_A_DAY = { ok: false, message: "Enter the days as year-month-day." };

export async function createCodeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const days = codeDays(form);
  if (!days) return NOT_A_DAY;
  return shown(await createCode(staff, { code: text(form, "code"), description: text(form, "description"), percentOff: wholeOrNull(form, "percentOff") ?? 0, maxUses: wholeOrNull(form, "maxUses"), ...days }));
}

export async function updateCodeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const days = codeDays(form);
  if (!days) return NOT_A_DAY;
  const result = await updateCode(staff, { codeId: text(form, "codeId"), description: text(form, "description"), maxUses: wholeOrNull(form, "maxUses"), ...days, seen: text(form, "seen") });
  return result.ok ? shown(result) : { ok: false, message: result.message };
}

export async function switchCodeAction(_: UndoAnswer, form: FormData): Promise<UndoAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const codeId = text(form, "codeId");
  const active = text(form, "active") === "yes";
  const result = await switchCode(staff, { codeId, active });
  return { ...shown(result), ...(result.ok && !result.repeat ? { undo: { codeId, active: active ? "no" : "yes" } } : {}) };
}

export async function sendAgainAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const id = text(form, "emailId");
  const done = isId(id) && (await sendAgain(staff, id));
  return shown({ ok: done, message: done ? "Back in line. It goes out with the next run." : "Only a failed email can be sent again." });
}

/** For admins: it can renew plans and charge fees that are due. */
export async function runDailyAction(): Promise<FormAnswer> {
  const { staff: admin, ended } = await staffAction("admin");
  if (ended) return ended;
  const run = await runDaily(admin);
  if (!run.ran) return { ok: false, message: "The job is running right now. Look again in a minute." };
  return shown({ ok: run.result.errors === 0, message: run.result.errors ? `The run finished with ${run.result.errors} errors. The server log has the details.` : "The run finished. Its results are in the list." });
}
