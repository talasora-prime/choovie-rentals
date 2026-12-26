"use server";

import { acceptSingleOrder, chargeMissingDiscs, checkInDisc, correctTracking, declineSingleOrder, finishWithoutReplacements, markDelivered, markManyDelivered, packScan, recordNewLabel, reportIssue, returnScanned, shipBox, unpackBox, type CheckInCondition } from "@/lib/rentals/fulfilment";
import { cancelBeforeShipping } from "@/lib/rentals/cancel";
import { copyMissing, shipWithoutDisc } from "@/lib/rentals/left-out";
import { refreshPage } from "@/lib/staff/access";
import { text, type AnswerLink, type FormAnswer } from "@/lib/staff/form";
import { staffAction } from "@/lib/staff/guard";

/** What the scan field shows for one code. */
export type ScanAnswer = { ok: boolean; message: string; repeat?: boolean; box?: number; link?: AnswerLink };

function shown(result: { ok: boolean; message: string }): FormAnswer {
  if (result.ok) refreshPage();
  return { ok: result.ok, message: result.message };
}

export async function packAction(boxId: string, code: string): Promise<ScanAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const result = await packScan(staff, { boxId: String(boxId), code: String(code) });
  if (result.ok && !result.repeat) refreshPage();
  return { ok: result.ok, message: result.message, repeat: result.ok && result.repeat };
}

const CONDITIONS: readonly CheckInCondition[] = ["ok", "damaged", "damaged_reported", "lost"];

export async function checkInAction(code: string, condition: string): Promise<ScanAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const known = CONDITIONS.find((one) => one === condition);
  if (!known) return { ok: false, message: "Choose the condition of the disc." };
  const result = await checkInDisc(staff, { code: String(code), condition: known });
  if (result.ok && !result.repeat) refreshPage();
  return { ok: result.ok, message: result.message, repeat: result.ok && result.repeat, box: result.ok ? result.boxNumber : undefined };
}

export async function markLostAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await checkInDisc(staff, { code: text(form, "code"), condition: "lost" }));
}

export async function acceptSingleAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await acceptSingleOrder(staff, { boxId: text(form, "boxId"), note: text(form, "note") }));
}

export async function declineSingleAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await declineSingleOrder(staff, { boxId: text(form, "boxId"), reason: text(form, "reason") }));
}

export async function copyMissingAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await copyMissing(staff, { boxId: text(form, "boxId"), lineId: text(form, "lineId"), code: text(form, "code") }));
}

export async function shipWithoutAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await shipWithoutDisc(staff, { boxId: text(form, "boxId"), lineId: text(form, "lineId"), reason: text(form, "reason") }));
}

export async function finishPackingAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await finishWithoutReplacements(staff, text(form, "boxId")));
}

export async function unpackAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await unpackBox(staff, text(form, "boxId")));
}

export async function shipAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await shipBox(staff, { boxId: text(form, "boxId"), tracking: text(form, "tracking"), overruleReason: text(form, "reason") }));
}

export async function correctTrackingAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await correctTracking(staff, { boxId: text(form, "boxId"), tracking: text(form, "tracking") }));
}

export async function deliveredAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await markDelivered(staff, { boxId: text(form, "boxId"), day: text(form, "day") }));
}

/** The field "box" holds the id of every ticked box. */
export async function manyDeliveredAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const { ok, message, done } = await markManyDelivered(staff, { boxIds: form.getAll("box").map(String), day: text(form, "day") });
  if (done) refreshPage();
  return { ok, message };
}

export async function returnScannedAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await returnScanned(staff, { boxId: text(form, "boxId"), day: text(form, "day"), tracking: text(form, "tracking") }));
}

export async function newLabelAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await recordNewLabel(staff, { boxId: text(form, "boxId"), tracking: text(form, "tracking") }));
}

export async function reportIssueAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await reportIssue(staff, { boxId: text(form, "boxId"), lineId: text(form, "lineId"), note: text(form, "note") }));
}

export async function chargeMissingAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await chargeMissingDiscs(staff, text(form, "boxId")));
}

/** The field "order" holds an order id. Empty means the whole box. */
export async function cancelAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await cancelBeforeShipping(staff, { boxId: text(form, "boxId"), orderId: text(form, "order"), reason: text(form, "reason") }));
}
