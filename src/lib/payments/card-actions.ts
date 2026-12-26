"use server";
// The three questions the card form in the browser asks. Next.js checks that they come from our own pages.
import { getSessionMember } from "@/lib/account/member";
import { stripeBrowserKey } from "@/lib/stripe";
import { saveCard, startCardSetup, type CardResult } from "./cards";
import { gatewayName } from "./index";

const SIGNED_OUT = { ok: false as const, error: "Log in to continue." };

/** Null when payments are not connected. */
export async function readStripeKeyAction(): Promise<string | null> {
  return gatewayName() === "stripe" ? stripeBrowserKey() : null;
}

export async function startCardSetupAction(): ReturnType<typeof startCardSetup> {
  const member = await getSessionMember();
  return member ? startCardSetup(member.id) : SIGNED_OUT;
}

export async function saveCardAction(setupIntentId: string): Promise<CardResult> {
  const member = await getSessionMember();
  return member ? saveCard(member.id, setupIntentId) : SIGNED_OUT;
}
