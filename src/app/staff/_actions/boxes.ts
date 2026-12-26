"use server";

import { acceptSingleOrder, chargeMissingDiscs, checkInDisc, correctTracking, finishWithoutReplacements, markDelivered, packScan, recordNewLabel, reportIssue, returnScanned, shipBox, unpackBox, type CheckInCondition } from "@/lib/rentals/fulfilment";
import { refreshPage, requireStaff } from "@/lib/staff/access";
import { text, type FormAnswer } from "@/lib/staff/form";

/** What the scan field shows for one code. */
export type ScanAnswer = { ok: boolean; message: string; repeat?: boolean; box?: number };

function shown(result: { ok: boolean; message: string }): FormAnswer {
  if (result.ok) refreshPage();
  return { ok: result.ok, message: result.message };
}

export async function packAction(boxId: string, code: string): Promise<ScanAnswer> {
  const staff = await requireStaff();
  const result = await packScan(staff, { boxId: String(boxId), code: String(code) });
  if (result.ok && !result.repeat) refreshPage();
  return { ok: result.ok, message: result.message, repeat: result.ok && result.repeat };
}

const CONDITIONS: readonly CheckInCondition[] = ["ok", "damaged", "damaged_reported", "lost"];

export async function checkInAction(code: string, condition: string): Promise<ScanAnswer> {
  const staff = await requireStaff();
  const known = CONDITIONS.find((one) => one === condition);
  if (!known) return { ok: false, message: "Choose the condition of the disc." };
  const result = await checkInDisc(staff, { code: String(code), condition: known });
  if (result.ok && !result.repeat) refreshPage();
  return { ok: result.ok, message: result.message, repeat: result.ok && result.repeat, box: result.ok ? result.boxNumber : undefined };
}

export async function markLostAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await checkInDisc(staff, { code: text(form, "code"), condition: "lost" }));
}

export async function acceptSingleAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await acceptSingleOrder(staff, { boxId: text(form, "boxId"), note: text(form, "note") }));
}

export async function finishPackingAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await finishWithoutReplacements(staff, text(form, "boxId")));
}

export async function unpackAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await unpackBox(staff, text(form, "boxId")));
}

export async function shipAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await shipBox(staff, { boxId: text(form, "boxId"), tracking: text(form, "tracking"), overruleReason: text(form, "reason") }));
}

export async function correctTrackingAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await correctTracking(staff, { boxId: text(form, "boxId"), tracking: text(form, "tracking") }));
}

export async function deliveredAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await markDelivered(staff, { boxId: text(form, "boxId"), day: text(form, "day") }));
}

export async function returnScannedAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await returnScanned(staff, { boxId: text(form, "boxId"), day: text(form, "day"), tracking: text(form, "tracking") }));
}

export async function newLabelAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await recordNewLabel(staff, { boxId: text(form, "boxId"), tracking: text(form, "tracking") }));
}

export async function reportIssueAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await reportIssue(staff, { boxId: text(form, "boxId"), lineId: text(form, "lineId"), note: text(form, "note") }));
}

export async function chargeMissingAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const staff = await requireStaff();
  return shown(await chargeMissingDiscs(staff, text(form, "boxId")));
}
