"use server";

import { approveFee, retryFee, waiveFee } from "@/lib/rentals/fees";
import { refreshPage } from "@/lib/staff/access";
import { cents, text, wholeOrNull, type FormAnswer } from "@/lib/staff/form";
import { staffAction } from "@/lib/staff/guard";
import { refundPayment } from "@/lib/staff/refunds";
import { noteOnPayment } from "@/lib/staff/payment-notes";

function shown(result: { ok: boolean; message: string }): FormAnswer {
  refreshPage();
  return { ok: result.ok, message: result.message };
}

export async function approveFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await approveFee(staff, { feeId: text(form, "feeId"), amountCents: cents(text(form, "amount")) }));
}

export async function waiveFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await waiveFee(staff, { feeId: text(form, "feeId"), reason: text(form, "reason") }));
}

export async function retryFeeAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await retryFee(staff, text(form, "feeId")));
}

export async function paymentNoteAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await noteOnPayment(staff, { paymentId: text(form, "paymentId"), note: text(form, "note") }));
}

export async function refundAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await refundPayment(staff, { paymentId: text(form, "paymentId"), amountCents: cents(text(form, "amount")), seen: wholeOrNull(form, "seen") ?? Number.NaN, reason: text(form, "reason") }));
}
