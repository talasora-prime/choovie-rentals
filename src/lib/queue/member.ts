/**
 * Test stand-in for the Auth.js member. Undefined uses the real session.
 * Production code never sets this.
 */
let testMember: string | null | undefined;

export function setQueueMemberForTests(memberId: string | null | undefined): void {
  testMember = memberId;
}

/** The signed-in member id. Client-supplied ids are not read here. */
export async function resolveQueueMemberId(): Promise<string | null> {
  if (testMember !== undefined) return testMember;
  const { getSessionMember } = await import("@/lib/account/member");
  const member = await getSessionMember();
  return member?.id ?? null;
}
