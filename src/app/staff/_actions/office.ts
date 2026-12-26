"use server";

import { approveFee, retryFee, waiveFee } from "@/lib/rentals/fees";
import { runDaily } from "@/lib/rentals/jobs";
import { sendAgain } from "@/lib/mail/send";
import { refreshPage, staffInAction } from "@/lib/staff/access";
import { isId } from "@/lib/staff/box-tx";
import { cents, endOfShopDay, startOfShopDay, text, wholeOrNull, type FormAnswer } from "@/lib/staff/form";
import { createCode, switchCode } from "@/lib/staff/people";

function shown(result: { ok: boolean; message: string }): FormAnswer {
  refreshPage();
  return { ok: result.ok, message: result.message };
}

export async function approveFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  return shown(await approveFee(staff, { feeId: text(form, "feeId"), amountCents: cents(text(form, "amount")) }));
}

export async function waiveFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  return shown(await waiveFee(staff, { feeId: text(form, "feeId"), reason: text(form, "reason") }));
}

export async function retryFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  return shown(await retryFee(staff, text(form, "feeId")));
}

export async function createCodeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  const [first, last] = [text(form, "startsOn"), text(form, "endsOn")];
  const [startsAt, endsAt] = [first ? startOfShopDay(first) : null, last ? endOfShopDay(last) : null];
  if ((first && !startsAt) || (last && !endsAt)) return { ok: false, message: "Enter the days as year-month-day." };
  return shown(await createCode(staff, { code: text(form, "code"), description: text(form, "description"), percentOff: wholeOrNull(form, "percentOff") ?? 0, maxUses: wholeOrNull(form, "maxUses"), startsAt, endsAt }));
}

export async function switchCodeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  return shown(await switchCode(staff, { codeId: text(form, "codeId"), active: text(form, "active") === "yes" }));
}

export async function sendAgainAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  const id = text(form, "emailId");
  const done = isId(id) && (await sendAgain(staff, id));
  return shown({ ok: done, message: done ? "Back in line. It goes out with the next run." : "Only a failed email can be sent again." });
}

export async function runDailyAction(): Promise<FormAnswer> {
  const { staff: admin, ended } = await staffInAction("admin");
  if (ended) return ended;
  const run = await runDaily(admin);
  if (!run.ran) return { ok: false, message: "The job is running right now. Look again in a minute." };
  return shown({ ok: run.result.errors === 0, message: run.result.errors ? `The run finished with ${run.result.errors} errors. The server log has the details.` : "The run finished. Its results are in the list." });
}
