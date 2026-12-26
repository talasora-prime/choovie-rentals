"use server";

import { approveFee, retryFee, waiveFee } from "@/lib/rentals/fees";
import { refreshPage, requireStaff } from "@/lib/staff/access";
import { cents, text, type FormAnswer } from "@/lib/staff/form";

function shown(result: { ok: boolean; message: string }): FormAnswer {
  refreshPage();
  return { ok: result.ok, message: result.message };
}

export async function approveFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await approveFee(staff, { feeId: text(form, "feeId"), amountCents: cents(text(form, "amount")) }));
}

export async function waiveFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await waiveFee(staff, { feeId: text(form, "feeId"), reason: text(form, "reason") }));
}

export async function retryFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await retryFee(staff, text(form, "feeId")));
}
