"use server";

import { AuthError } from "next-auth";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, signIn, signOut } from "@/auth";
import { parseAddress, saveAddress } from "@/lib/account/addresses";
import { updateAccountDetails } from "@/lib/account/details";
import type { FormState } from "@/lib/account/form-state";
import { getSessionMember } from "@/lib/account/member";
import { safeAccountPath, withPlan } from "@/lib/account/paths";
import { stripeBilling } from "@/lib/account/stripe-billing";
import { cancelMemberPlan, changeMemberPlan, pauseMemberPlan } from "@/lib/account/subscription";
import { emailError, identifierError, passwordError, requiredPassword, usernameError } from "@/lib/auth/identifiers";
import { clientIp } from "@/lib/auth/rate-limit";
import { completePasswordReset, requestPasswordReset, RESET_REQUEST_MESSAGE } from "@/lib/auth/reset";
import { LOGIN_FAILURE, REMEMBER_MAX_AGE_SECONDS } from "@/lib/auth/session-duration";
import { registerMember, saveSelectedPlan } from "@/lib/auth/users";
import { planBySlug } from "@/lib/plans";
import { stripeTestConfigured } from "@/lib/stripe";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function isRedirect(error: unknown): boolean {
  return typeof error === "object" && error !== null && "digest" in error && String((error as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT");
}

async function applyRememberCookie(remember: boolean) {
  const jar = await cookies();
  for (const name of ["authjs.session-token", "__Secure-authjs.session-token"] as const) {
    const current = jar.get(name);
    if (!current?.value) continue;
    jar.set(name, current.value, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: name.startsWith("__Secure-"),
      ...(remember ? { maxAge: REMEMBER_MAX_AGE_SECONDS } : {}),
    });
  }
}

async function signInMember(identifier: string, password: string, remember: boolean, destination: string): Promise<FormState | null> {
  try {
    const result = await signIn("credentials", {
      identifier,
      password,
      remember: remember ? "1" : "0",
      redirect: false,
      redirectTo: destination,
    });
    if (typeof result === "string" && result.includes("error=")) {
      return { status: "error", message: LOGIN_FAILURE };
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    if (error instanceof AuthError) return { status: "error", message: LOGIN_FAILURE };
    throw error;
  }
  await applyRememberCookie(remember);
  return null;
}

export async function loginAction(_state: FormState, formData: FormData): Promise<FormState> {
  const identifier = field(formData, "identifier").trim();
  const password = field(formData, "password");
  const remember = field(formData, "remember") === "1";
  const plan = planBySlug(field(formData, "plan"))?.slug ?? null;
  const destination = withPlan(safeAccountPath(field(formData, "next")), plan);
  const identifierProblem = identifierError(identifier);
  if (identifierProblem) return { status: "error", message: "", fields: { identifier: identifierProblem } };
  const passwordProblem = requiredPassword(password);
  if (passwordProblem) return { status: "error", message: "", fields: { password: passwordProblem } };
  const failure = await signInMember(identifier, password, remember, destination);
  if (failure) return failure;
  const session = await auth();
  if (session?.user?.id && plan) await saveSelectedPlan(session.user.id, plan);
  redirect(destination);
}

export async function registerAction(_state: FormState, formData: FormData): Promise<FormState> {
  const plan = planBySlug(field(formData, "plan"))?.slug ?? null;
  const password = field(formData, "password");
  const confirm = formData.get("confirm");
  if (typeof confirm === "string" && confirm.length > 0 && confirm !== password) {
    return { status: "error", message: "Enter the same password in both fields." };
  }
  const email = field(formData, "email");
  const emailProblem = emailError(email);
  if (emailProblem) return { status: "error", message: "", fields: { email: emailProblem } };
  const passwordProblem = requiredPassword(password);
  if (passwordProblem) return { status: "error", message: "", fields: { password: passwordProblem } };
  const username = field(formData, "username").trim();
  const registered = await registerMember({
    email,
    ...(username ? { username } : {}),
    password,
    displayName: field(formData, "displayName"),
    plan,
  });
  if (!registered.ok) {
    const duplicate = registered.error.includes("email or username");
    return {
      status: "error",
      message: duplicate ? "" : registered.error,
      ...(duplicate ? { fields: { email: registered.error } } : {}),
    };
  }
  const destination = withPlan(safeAccountPath(field(formData, "next")), plan);
  const failure = await signInMember(email.trim() || username, password, false, destination);
  if (failure) return failure;
  redirect(destination);
}

export async function requestResetAction(_state: FormState, formData: FormData): Promise<FormState> {
  const identifier = field(formData, "identifier").trim();
  const identifierProblem = identifierError(identifier);
  if (identifierProblem) return { status: "error", message: "", fields: { identifier: identifierProblem } };
  const { delivery } = await requestPasswordReset(identifier, { ip: clientIp(await headers()) });
  if (delivery) after(delivery);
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
  if (!member) return { status: "error", message: "Sign in to continue." };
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
  if (!member) return { status: "error", message: "Sign in to continue." };
  const newPassword = field(formData, "newPassword");
  const confirm = field(formData, "confirmPassword");
  if (newPassword || confirm) {
    if (newPassword !== confirm) {
      return { status: "error", message: "", fields: { confirmPassword: "Enter the same new password in both fields." } };
    }
    const problem = passwordError(newPassword);
    if (problem) return { status: "error", message: "", fields: { newPassword: problem } };
  }
  const emailProblem = emailError(field(formData, "email"));
  if (emailProblem) return { status: "error", message: "", fields: { email: emailProblem } };
  const usernameProblem = usernameError(field(formData, "username"));
  if (usernameProblem) return { status: "error", message: "", fields: { username: usernameProblem } };
  const result = await updateAccountDetails(member.id, {
    displayName: field(formData, "displayName"),
    username: field(formData, "username"),
    email: field(formData, "email"),
    currentPassword: field(formData, "currentPassword"),
    newPassword,
    confirmPassword: confirm,
  });
  if (!result.ok) {
    return result.field
      ? { status: "error", message: "", fields: { [result.field]: result.error } }
      : { status: "error", message: result.error };
  }
  revalidatePath("/my-account/account-details");
  revalidatePath("/my-account");
  redirect("/my-account/account-details?saved=1");
}

export async function changePlanAction(_state: FormState, formData: FormData): Promise<FormState> {
  const member = await getSessionMember();
  if (!member) return { status: "error", message: "Sign in to continue." };
  const result = await changeMemberPlan(member.id, { action: "change", plan: field(formData, "plan") }, stripeBilling());
  if (!result.ok) return { status: "error", message: result.error };
  return { status: "success", message: result.message };
}

export async function pausePlanAction(_state: FormState, _formData: FormData): Promise<FormState> {
  const member = await getSessionMember();
  if (!member) return { status: "error", message: "Sign in to continue." };
  const result = await pauseMemberPlan(member.id, { action: "pause" }, stripeBilling());
  if (!result.ok) return { status: "error", message: result.error };
  return { status: "success", message: result.message };
}

export async function cancelPlanAction(_state: FormState, _formData: FormData): Promise<FormState> {
  const member = await getSessionMember();
  if (!member) return { status: "error", message: "Sign in to continue." };
  const result = await cancelMemberPlan(member.id, { action: "cancel" }, stripeBilling());
  if (!result.ok) return { status: "error", message: result.error };
  return { status: "success", message: result.message };
}

export async function addPaymentMethodAction(_state: FormState, _formData: FormData): Promise<FormState> {
  const member = await getSessionMember();
  if (!member) return { status: "error", message: "Sign in to continue." };
  if (!stripeTestConfigured()) {
    return { status: "error", message: "Stripe test mode is not configured. The external call did not run." };
  }
  return { status: "error", message: "Saving a card needs Stripe.js on the checkout card. No card was sent." };
}
