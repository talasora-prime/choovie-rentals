"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { bad, badFields, done, type FormState } from "@/components/account/form-state";
import { listAddresses, parseAddress, saveAddress } from "@/lib/account/addresses";
import { askForSingleOrder, reportDamagedDisc } from "@/lib/account/box-requests";
import { changeEmail, changePassword, saveName, type DetailsResult } from "@/lib/account/details";
import { getSessionMember } from "@/lib/account/member";
import { cancelPlan, keepPlan, pausePlan, payUnpaidMonth, resumePlan, type PlanResult } from "@/lib/account/subscription";
import { emailError } from "@/lib/auth/identifiers";
import { logIn } from "@/lib/auth/login";
import { logOut, logOutEverywhere } from "@/lib/auth/logout";
import { safeNextPath } from "@/lib/auth/next-path";
import { completePasswordReset, requestPasswordReset, RESET_REQUEST_MESSAGE } from "@/lib/auth/reset";
import { registerMember } from "@/lib/auth/users";
import { confirmEmail, CONFIRM_LINK_DEAD, sendConfirmLink } from "@/lib/auth/confirm-email";
import { staffLogin } from "@/lib/staff/access";
import { passSecondStep } from "@/lib/staff/two-step";
import { makeDefaultCard, removeCard } from "@/lib/payments/cards";

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** Every change below is for the member of this session. The browser never says who that is. */
async function forMember(work: (memberId: string) => Promise<FormState>): Promise<FormState> {
  const member = await getSessionMember();
  if (!member) return bad("You are logged out. Log in again in another tab, then try once more.");
  const state = await work(member.id);
  if (state.status === "done") revalidatePath("/my-account", "layout");
  return state;
}

const refused = (result: { error: string; field?: string }): FormState => (result.field ? badFields({ [result.field]: result.error }) : bad(result.error));

/* Logging in and out */

export async function loginAction(_before: FormState, form: FormData): Promise<FormState> {
  const identifier = text(form, "identifier").trim();
  const password = text(form, "password");
  const fields = {
    ...(identifier ? {} : { identifier: "Enter your email address or username." }),
    ...(password ? {} : { password: "Enter your password." }),
  };
  if (Object.keys(fields).length > 0) return badFields(fields);
  const result = await logIn({ identifier, password, remember: text(form, "remember") === "1" });
  if (!result.ok) return bad(result.error);
  const next = safeNextPath(text(form, "next"));
  redirect(result.staff && next === "/my-account" ? "/staff" : next);
}

/** The second step of a staff login. */
export async function staffCodeAction(_before: FormState, form: FormData): Promise<FormState> {
  const code = text(form, "code").trim();
  if (!code) return badFields({ code: "Enter the code." });
  const found = await staffLogin();
  if (!found) return bad("You are logged out. Log in again.");
  if (found.codeNeeded) {
    const result = await passSecondStep(found.login, code);
    if (!result.ok) return badFields({ code: result.message });
  }
  redirect(safeNextPath(text(form, "next"), "/staff"));
}

export async function confirmEmailAction(_before: FormState, form: FormData): Promise<FormState> {
  if (!(await confirmEmail(text(form, "token")))) return bad(CONFIRM_LINK_DEAD);
  revalidatePath("/my-account", "layout");
  return done("Your email address is confirmed.");
}

export async function sendConfirmLinkAction(): Promise<FormState> {
  return forMember(async (memberId) => ((await sendConfirmLink(memberId)) ? done("We sent a new link.") : bad("We sent a link just now. Look for it, also in the spam folder. You can ask again later.")));
}

export async function registerAction(_before: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").trim();
  const password = text(form, "password");
  // Both problems at once, so nobody fixes one only to meet the other.
  const emailProblem = emailError(email);
  if (emailProblem && password.length < 8) return badFields({ email: emailProblem, password: password ? "Use at least 8 characters." : "Choose a password with at least 8 characters." });
  const result = await registerMember({ email, password, displayName: text(form, "displayName") }, await headers());
  if (!result.ok) return refused(result);
  const login = await logIn({ identifier: email, password, remember: false });
  if (!login.ok) return bad("Your account is ready. Log in to go on.");
  redirect(safeNextPath(text(form, "next")));
}

export async function lostPasswordAction(_before: FormState, form: FormData): Promise<FormState> {
  const identifier = text(form, "identifier").trim();
  if (!identifier) return badFields({ identifier: "Enter your email address or username." });
  // The answer is the same for every name, and it does not wait for the email.
  after(requestPasswordReset(identifier, await headers()));
  return done(RESET_REQUEST_MESSAGE);
}

export async function newPasswordAction(_before: FormState, form: FormData): Promise<FormState> {
  const result = await completePasswordReset(text(form, "token"), text(form, "password"), await headers());
  return result.ok ? done("Your new password is saved. Log in with it.") : refused(result);
}

export async function logoutAction(): Promise<void> {
  await logOut();
  redirect("/my-account");
}

export async function logoutEverywhereAction(): Promise<FormState> {
  const state = await forMember(async (memberId) => {
    await logOutEverywhere(memberId);
    return done("");
  });
  if (state.status !== "done") return state;
  redirect("/my-account");
}

/* Boxes */

export async function reportDamageAction(_before: FormState, form: FormData): Promise<FormState> {
  const lineId = text(form, "lineId");
  if (!lineId) return badFields({ lineId: "Choose the disc that is damaged." });
  return forMember(async (memberId) => {
    const result = await reportDamagedDisc(memberId, lineId, text(form, "note"));
    return result.ok ? done("Damage reported.") : bad(result.error);
  });
}

export async function shipSingleAction(_before: FormState, form: FormData): Promise<FormState> {
  return forMember(async (memberId) => {
    const result = await askForSingleOrder(memberId, text(form, "boxId"));
    return result.ok ? done("You asked us to ship order 1. We'll email you.") : bad(result.error);
  });
}

/* Plan */

const planAnswer = (result: PlanResult): FormState => (result.ok ? done(result.message) : { ...bad(result.error), clientSecret: result.clientSecret });

export async function pausePlanAction(): Promise<FormState> {
  return forMember(async (memberId) => planAnswer(await pausePlan(memberId)));
}
/** The field "cents" holds what the dialog said it costs. */
export async function resumePlanAction(_before: FormState, form: FormData): Promise<FormState> {
  return forMember(async (memberId) => planAnswer(await resumePlan(memberId, Number(text(form, "cents")))));
}
export async function cancelPlanAction(): Promise<FormState> {
  return forMember(async (memberId) => planAnswer(await cancelPlan(memberId)));
}
export async function keepPlanAction(): Promise<FormState> {
  return forMember(async (memberId) => planAnswer(await keepPlan(memberId)));
}

export async function payMonthAction(): Promise<FormState> {
  return forMember(async (memberId) => planAnswer(await payUnpaidMonth(memberId)));
}

/* Addresses */

export async function saveAddressAction(_before: FormState, form: FormData): Promise<FormState> {
  const parsed = parseAddress(Object.fromEntries(form));
  if (!parsed.ok) return parsed.errors.kind ? bad(parsed.errors.kind) : badFields(parsed.errors);
  const state = await forMember(async (memberId) => {
    await saveAddress(memberId, parsed.value);
    return done("Address saved.");
  });
  if (state.status !== "done") return state;
  redirect("/my-account/addresses?saved=1");
}

/** "Use my shipping address" for billing, and the other way round. */
export async function copyAddressAction(_before: FormState, form: FormData): Promise<FormState> {
  const kind = text(form, "kind") === "billing" ? "billing" : "shipping";
  return forMember(async (memberId) => {
    const from = (await listAddresses(memberId)).find((address) => address.kind !== kind);
    const parsed = parseAddress({ ...from, kind });
    if (!parsed.ok) return bad("We couldn't copy that address. Add it by hand.");
    await saveAddress(memberId, parsed.value);
    return done("Address saved.");
  });
}

/* Cards */

export async function defaultCardAction(_before: FormState, form: FormData): Promise<FormState> {
  return forMember(async (memberId) => {
    const result = await makeDefaultCard(memberId, text(form, "id"));
    return result.ok ? done("This card is used for your payments now.") : bad(result.error);
  });
}

export async function removeCardAction(_before: FormState, form: FormData): Promise<FormState> {
  return forMember(async (memberId) => {
    const result = await removeCard(memberId, text(form, "id"));
    return result.ok ? done("Card removed.") : bad(result.error);
  });
}

/* Details */

const detailsAnswer = (result: DetailsResult, saved: string): FormState => (result.ok ? done(saved) : refused(result));

export async function saveNameAction(_before: FormState, form: FormData): Promise<FormState> {
  return forMember(async (memberId) => detailsAnswer(await saveName(memberId, text(form, "displayName")), "Name saved."));
}
export async function changeEmailAction(_before: FormState, form: FormData): Promise<FormState> {
  return forMember(async (memberId) => detailsAnswer(await changeEmail(memberId, { email: text(form, "email"), currentPassword: text(form, "currentPassword") }), "Email saved."));
}
export async function changePasswordAction(_before: FormState, form: FormData): Promise<FormState> {
  if (!text(form, "currentPassword")) return badFields({ currentPassword: "Enter your current password." });
  const state = await forMember(async (memberId) => detailsAnswer(await changePassword(memberId, { currentPassword: text(form, "currentPassword"), newPassword: text(form, "newPassword") }), ""));
  if (state.status !== "done") return state;
  // This session has a new cookie. A page drawn in the same request still reads the old one and looks logged out.
  redirect("/my-account/account-details");
}
