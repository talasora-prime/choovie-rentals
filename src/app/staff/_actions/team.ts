"use server";

import { refreshPage, staffLogin } from "@/lib/staff/access";
import { text, type FormAnswer } from "@/lib/staff/form";
import { staffAction } from "@/lib/staff/guard";
import { addStaff, changeRole, newStaffLink, removeStaff, resetTwoStep } from "@/lib/staff/team";
import { confirmTwoStep, startTwoStep, stopTwoStep } from "@/lib/staff/two-step";

function shown(answer: FormAnswer): FormAnswer {
  refreshPage();
  return answer;
}

export async function addStaffAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction("admin");
  if (ended) return ended;
  return shown(await addStaff(staff, { email: text(form, "email"), name: text(form, "name"), role: text(form, "role") }));
}

/** Everything that changes one person: the button says which. */
export async function changeStaffAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction("admin");
  if (ended) return ended;
  const memberId = text(form, "memberId");
  switch (text(form, "what")) {
    case "role": return shown(await changeRole(staff, { memberId, role: text(form, "role") }));
    case "remove": return shown(await removeStaff(staff, memberId));
    case "link": return shown(await newStaffLink(staff, memberId));
    case "two-step": return shown(await resetTwoStep(staff, memberId));
    default: return { ok: false, message: "Load the page again." };
  }
}

export async function startTwoStepAction(): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const result = await startTwoStep(staff.id);
  refreshPage();
  return result.ok ? { ok: true, message: "Scan the picture with your phone." } : result;
}

/** The page is not sent again: the spare codes in the answer must stay until the person has them. */
export async function confirmTwoStepAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { ended } = await staffAction();
  if (ended) return ended;
  const result = await confirmTwoStep((await staffLogin())!.login, text(form, "code"));
  if (!result.ok) return result;
  return { ok: true, message: "Two-step login is on. Keep these spare codes on paper. Each one works once, for the day your phone is gone. They are shown only now:", copy: result.spareCodes!.join("\n"), link: { href: "/staff", label: "I have them, go to Today" } };
}

export async function stopTwoStepAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const result = await stopTwoStep(staff.id, text(form, "code"));
  return shown(result.ok ? { ok: true, message: "Two-step login is off." } : result);
}
