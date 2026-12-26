"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signOut } from "@/auth";
import { parseAddress, saveAddress } from "@/lib/account/addresses";
import { changeEmail, changePassword, saveName } from "@/lib/account/details";
import type { FormState } from "@/lib/account/form-state";
import { getSessionMember } from "@/lib/account/member";
import { cancelPlan, changePlan, pausePlan } from "@/lib/account/subscription";
import { emailError, identifierError, normalizeEmail, requiredPassword } from "@/lib/auth/identifiers";
import { logIn } from "@/lib/auth/login";
import { safeNextPath } from "@/lib/auth/next-path";
import { completePasswordReset, requestPasswordReset, RESET_REQUEST_MESSAGE } from "@/lib/auth/reset";
import { registerMember } from "@/lib/auth/users";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function loginAction(_state: FormState, formData: FormData): Promise<FormState> {
  const identifier = field(formData, "identifier").trim();
  const password = field(formData, "password");
  const identifierProblem = identifierError(identifier);
  if (identifierProblem) return { status: "error", message: "", fields: { identifier: identifierProblem } };
  const passwordProblem = requiredPassword(password);
  if (passwordProblem) return { status: "error", message: "", fields: { password: passwordProblem } };
  const result = await logIn({ identifier, password, remember: field(formData, "remember") === "1" });
  if (!result.ok) return { status: "error", message: result.error };
  redirect(safeNextPath(field(formData, "next")));
}

export async function registerAction(_state: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email");
  const password = field(formData, "password");
  const registered = await registerMember({ email, password, displayName: field(formData, "displayName") }, await headers());
  if (!registered.ok) {
    return registered.field === "email" || registered.field === "password"
      ? { status: "error", message: "", fields: { [registered.field]: registered.error } }
      : { status: "error", message: registered.error };
  }
  const result = await logIn({ identifier: email, password, remember: false });
  if (!result.ok) return { status: "error", message: result.error };
  redirect(safeNextPath(field(formData, "next")));
}

export async function requestResetAction(_state: FormState, formData: FormData): Promise<FormState> {
  const identifier = field(formData, "identifier").trim();
  const identifierProblem = identifierError(identifier);
  if (identifierProblem) return { status: "error", message: "", fields: { identifier: identifierProblem } };
  after(requestPasswordReset(identifier, await headers()));
  return { status: "success", message: RESET_REQUEST_MESSAGE };
}

export async function completeResetAction(_state: FormState, formData: FormData): Promise<FormState> {
  const result = await completePasswordReset(field(formData, "token"), field(formData, "password"));
  if (!result.ok) return { status: "error", message: result.error };
  return { status: "success", message: "Your password is updated. Sign in with the new password." };
}

export async function logoutAction() {
  await signOut({ redirectTo: "/my-account" });
}

export async function saveAddressAction(_state: FormState, formData: FormData): Promise<FormState> {
  const member = await getSessionMember();
  if (!member) return { status: "error", message: "Log in to continue." };
  const fullName = [field(formData, "firstName"), field(formData, "lastName")].map((part) => part.trim()).filter(Boolean).join(" ") || field(formData, "fullName");
  const parsed = parseAddress({
    kind: field(formData, "kind"),
    fullName,
    line1: field(formData, "line1"),
    line2: field(formData, "line2"),
    city: field(formData, "city"),
    region: field(formData, "region"),
    postalCode: field(formData, "postalCode"),
    country: field(formData, "country"),
    phone: field(formData, "phone"),
  });
  if (!parsed.ok) return { status: "error", message: parsed.error };
  let saved: Awaited<ReturnType<typeof saveAddress>> | undefined;
  try {
    saved = await saveAddress(member.id, parsed.value);
  } catch {
    return { status: "error", message: "The address could not be saved. Try again." };
  }
  if (!saved?.id || (saved.kind !== "billing" && saved.kind !== "shipping")) {
    return { status: "error", message: "The address could not be saved. Try again." };
  }
  revalidatePath("/my-account/addresses");
  revalidatePath("/my-account");
  revalidatePath(`/my-account/addresses/${saved.kind}`);
  redirect(`/my-account/addresses?saved=${saved.kind}`);
}

export async function saveDetailsAction(_state: FormState, formData: FormData): Promise<FormState> {
  const member = await getSessionMember();
  if (!member) return { status: "error", message: "Log in to continue." };
  const email = field(formData, "email");
  const currentPassword = field(formData, "currentPassword");
  const newPassword = field(formData, "newPassword");
  const emailProblem = emailError(email);
  if (emailProblem) return { status: "error", message: "", fields: { email: emailProblem } };
  if (newPassword !== field(formData, "confirmPassword")) {
    return { status: "error", message: "", fields: { confirmPassword: "Enter the same new password in both fields." } };
  }
  const steps = [
    () => saveName(member.id, field(formData, "displayName")),
    ...(normalizeEmail(email) !== member.email ? [() => changeEmail(member.id, { email, currentPassword })] : []),
    ...(newPassword ? [() => changePassword(member.id, { currentPassword, newPassword })] : []),
  ];
  for (const step of steps) {
    const result = await step();
    if (!result.ok) return { status: "error", message: result.error };
  }
  redirect("/my-account/account-details?saved=1");
}

async function planAction(change: (memberId: string) => ReturnType<typeof changePlan>): Promise<FormState> {
  const member = await getSessionMember();
  if (!member) return { status: "error", message: "Log in to continue." };
  const result = await change(member.id);
  return result.ok ? { status: "success", message: result.message } : { status: "error", message: result.error };
}

export async function changePlanAction(_state: FormState, formData: FormData): Promise<FormState> {
  return planAction((id) => changePlan(id, field(formData, "plan")));
}
export async function pausePlanAction(_state: FormState, _formData: FormData): Promise<FormState> {
  return planAction(pausePlan);
}
export async function cancelPlanAction(_state: FormState, _formData: FormData): Promise<FormState> {
  return planAction(cancelPlan);
}
