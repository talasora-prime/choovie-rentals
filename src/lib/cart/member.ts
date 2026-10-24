/**
 * Test stand-in for the Auth.js member. Undefined uses the real session.
 * Production code never sets this. The Auth.js import stays inside the
 * function so cart tests do not load NextAuth.
 */
let testMember: string | null | undefined;

export function setCartMemberForTests(memberId: string | null | undefined): void {
  testMember = memberId;
}

/** Used by route tests. HTTP handlers do not fall back to this id. */
export const FIXTURE_MEMBER_ID = "member-fixture";

/** The signed-in member id. Client-supplied ids are not read here. */
export async function resolveCartMemberId(): Promise<string | null> {
  if (testMember !== undefined) return testMember;
  const { getSessionMember } = await import("@/lib/account/member");
  const member = await getSessionMember();
  return member?.id ?? null;
}
